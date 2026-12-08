#!/usr/bin/env python
# %% [markdown]
# # MediMirror: HAM10000 training pipeline
#
# End to end: audit -> lesion-level split -> two-phase EfficientNet-B0 training ->
# temperature scaling -> policy thresholds -> sealed test (run once) -> Grad-CAM
# sanity check -> ONNX export + parity -> meta.json, golden images, model card.
#
# Run on Kaggle (GPU T4, Internet on, dataset "kmader/skin-cancer-mnist-ham10000"):
#     !pip install -q timm onnx onnxruntime
#     !python train_ham10000.py --out /kaggle/working/out
# Local smoke test (CPU, synthetic data, ~2 min):
#     python train_ham10000.py --smoke --out out_smoke

# %%
from __future__ import annotations

import argparse
import copy
import hashlib
import io
import json
import math
import os
import random
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageDraw, ImageFilter
from sklearn.metrics import confusion_matrix, roc_auc_score
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
from torchvision import transforms as T

import timm

# Class order is a contract with the web app and the API. Never reorder.
CLASSES = ["mel", "nv", "bcc", "akiec", "bkl", "df", "vasc"]
LABELS = {
    "mel": "Melanoma",
    "nv": "Melanocytic Nevi",
    "bcc": "Basal Cell Ca.",
    "akiec": "Actinic Keratosis",
    "bkl": "Benign Keratosis",
    "df": "Dermatofibroma",
    "vasc": "Vascular Lesion",
}
URGENT = ["mel", "bcc"]
MONITOR = ["akiec", "vasc"]
LOW_CONCERN = ["nv", "bkl", "df"]
IDX = {c: i for i, c in enumerate(CLASSES)}
MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


# %%
@dataclass
class Config:
    out: str = "out"
    data_dir: str = ""
    smoke: bool = False
    seed: int = 42
    arch: str = "efficientnet_b0"
    img_size: int = 224
    batch_size: int = 64
    workers: int = -1
    head_epochs: int = 2
    epochs: int = 30
    patience: int = 8
    lr_head: float = 1e-3
    lr: float = 3e-4
    weight_decay: float = 1e-2
    label_smoothing: float = 0.1
    sampler_power: float = 0.5  # weight = count^-power; 1.0 = fully balanced, 0 = natural
    epoch_samples: int = 0  # images drawn per epoch by the weighted sampler; 0 = size of the train set (CPU runs use fewer)
    threads: int = 0  # torch CPU threads; 0 = default
    init: str = ""  # warm start: path to a state_dict from an earlier run (same arch)
    select: str = "bacc"  # checkpoint selection on val: "bacc", "acc" or "mix" (mean of both)
    split: tuple = (0.71, 0.145, 0.145)
    sens_target: float = 0.92  # val target for mel+bcc flagged; margin over the 0.90 gate
    abstain_frac: float = 0.10
    bootstrap: int = 500
    n_golden: int = 10
    version: str = ""
    extra_data: str = ""  # optional ml/data/pad_ufes (phone photos, prepare_pad_ufes.py), split by patient
    extra: dict = field(default_factory=dict)


def seed_everything(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# %% [markdown]
# ## 1. Data: find, audit, split by lesion

# %%
def find_data_dir(hint: str) -> Path:
    candidates = [Path(hint)] if hint else []
    candidates += [Path("/kaggle/input"), Path("data"), Path("../data")]
    for root in candidates:
        if root.is_file() and root.name == "HAM10000_metadata.csv":
            return root.parent
        if root.is_dir():
            hits = list(root.rglob("HAM10000_metadata.csv"))
            if hits:
                return hits[0].parent
    raise FileNotFoundError(
        "HAM10000_metadata.csv not found. Attach the Kaggle dataset "
        "'kmader/skin-cancer-mnist-ham10000' or pass --data-dir."
    )


def load_metadata(data_dir: Path) -> pd.DataFrame:
    meta = pd.read_csv(data_dir / "HAM10000_metadata.csv")
    # Images may sit next to the csv or anywhere under the dataset root.
    search_root = data_dir if any(data_dir.glob("*.jpg")) else data_dir.parent
    paths = {p.stem: str(p) for p in search_root.rglob("*.jpg")}
    if not paths:
        paths = {p.stem: str(p) for p in data_dir.rglob("*.jpg")}
    meta["path"] = meta["image_id"].map(paths)
    missing = int(meta["path"].isna().sum())
    if missing:
        log(f"WARNING: {missing} images listed in metadata were not found; dropping them")
        meta = meta.dropna(subset=["path"])
    meta = meta[meta["dx"].isin(CLASSES)].reset_index(drop=True)
    meta["label"] = meta["dx"].map(IDX)
    return meta


def load_pad_ufes(root: Path) -> pd.DataFrame:
    """PAD-UFES-20 phone photos (see prepare_pad_ufes.py). Grouped by *patient*: one person's photos never sit in
    two splits, so the phone-photo test measures people the model has never seen."""
    df = pd.read_csv(root / "metadata.csv")
    out = pd.DataFrame({
        "image_id": "pad_" + df["image"].str.replace("images/", "", regex=False).str.replace(".jpg", "", regex=False),
        "lesion_id": "padpat_" + df["patient_id"].astype(str),
        "dx": df["dx"],
        "path": [str(root / p) for p in df["image"]],
        "dx_type": "phone",
    })
    out = out[out["dx"].isin(CLASSES)].reset_index(drop=True)
    out["label"] = out["dx"].map(IDX)
    return out


def audit(meta: pd.DataFrame) -> dict:
    lesions = meta.groupby("lesion_id")["dx"].agg(lambda s: s.iloc[0])
    inconsistent = int((meta.groupby("lesion_id")["dx"].nunique() > 1).sum())
    report = {
        "images": int(len(meta)),
        "lesions": int(meta["lesion_id"].nunique()),
        "images_per_class": meta["dx"].value_counts().reindex(CLASSES).fillna(0).astype(int).to_dict(),
        "lesions_per_class": lesions.value_counts().reindex(CLASSES).fillna(0).astype(int).to_dict(),
        "lesions_with_multiple_images": int((meta["lesion_id"].value_counts() > 1).sum()),
        "lesions_with_inconsistent_dx": inconsistent,
        "dx_type": meta["dx_type"].value_counts().to_dict() if "dx_type" in meta else {},
    }
    return report


def split_by_lesion(meta: pd.DataFrame, fracs: tuple, seed: int) -> pd.DataFrame:
    """Stratified by diagnosis, grouped by lesion_id: no lesion appears in two splits."""
    rng = np.random.RandomState(seed)
    lesion_dx = meta.groupby("lesion_id")["dx"].agg(lambda s: s.iloc[0])
    assign = {}
    for dx in CLASSES:
        ids = sorted(lesion_dx[lesion_dx == dx].index.tolist())
        rng.shuffle(ids)
        n = len(ids)
        n_val = max(1, int(round(n * fracs[1]))) if n >= 3 else 0
        n_test = max(1, int(round(n * fracs[2]))) if n >= 3 else 0
        for i, lid in enumerate(ids):
            assign[lid] = "val" if i < n_val else ("test" if i < n_val + n_test else "train")
    meta = meta.copy()
    meta["split"] = meta["lesion_id"].map(assign)
    leaks = meta.groupby("lesion_id")["split"].nunique().max()
    assert leaks == 1, "lesion leaked across splits"
    return meta


# %% [markdown]
# ## 2. Datasets and phone-like augmentation

# %%
class PhoneJPEG:
    """Re-encode as JPEG at a random quality, like a phone camera or WhatsApp."""

    def __init__(self, p: float = 0.5, q: tuple = (35, 90)):
        self.p, self.q = p, q

    def __call__(self, img: Image.Image) -> Image.Image:
        if random.random() > self.p:
            return img
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=random.randint(*self.q))
        buf.seek(0)
        return Image.open(buf).convert("RGB")


class LowRes:
    """Downscale then upscale, like a distant or zoomed phone shot."""

    def __init__(self, p: float = 0.3, scale: tuple = (0.35, 0.8)):
        self.p, self.scale = p, scale

    def __call__(self, img: Image.Image) -> Image.Image:
        if random.random() > self.p:
            return img
        w, h = img.size
        s = random.uniform(*self.scale)
        small = img.resize((max(8, int(w * s)), max(8, int(h * s))), Image.BILINEAR)
        return small.resize((w, h), Image.BILINEAR)


class CenterSquare:
    """Picklable (Windows DataLoader workers) centre square crop."""

    def __call__(self, im):
        return T.functional.center_crop(im, min(im.size))


def eval_pil(size: int) -> T.Compose:
    """Square centre crop, then bilinear resize. The app does the same: square crop -> 224."""
    return T.Compose([
        CenterSquare(),
        T.Resize((size, size), interpolation=T.InterpolationMode.BILINEAR, antialias=True),
    ])


def to_tensor_norm() -> T.Compose:
    return T.Compose([T.ToTensor(), T.Normalize(MEAN, STD)])


def train_tf(size: int) -> T.Compose:
    return T.Compose([
        T.RandomResizedCrop(size, scale=(0.5, 1.0), ratio=(0.8, 1.25), antialias=True),
        T.RandomHorizontalFlip(),
        T.RandomVerticalFlip(),
        T.RandomApply([T.RandomRotation(25, fill=0)], p=0.5),
        T.ColorJitter(brightness=0.3, contrast=0.3, saturation=0.25, hue=0.04),
        T.RandomApply([T.GaussianBlur(5, sigma=(0.1, 1.8))], p=0.3),
        LowRes(p=0.3),
        PhoneJPEG(p=0.5),
        T.ToTensor(),
        T.Normalize(MEAN, STD),
    ])


class LesionDataset(Dataset):
    def __init__(self, df: pd.DataFrame, tf):
        self.paths = df["path"].tolist()
        self.labels = df["label"].astype(int).tolist()
        self.tf = tf

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, i):
        img = Image.open(self.paths[i]).convert("RGB")
        return self.tf(img), self.labels[i]


def make_sampler(labels: list, power: float, n: int = 0) -> WeightedRandomSampler:
    counts = np.bincount(labels, minlength=len(CLASSES)).astype(float)
    w_class = np.where(counts > 0, counts ** -power, 0.0)
    weights = w_class[np.array(labels)]
    return WeightedRandomSampler(torch.as_tensor(weights, dtype=torch.double), n or len(labels), replacement=True)


# %% [markdown]
# ## 3. Model with a built-in Grad-CAM output
#
# For EfficientNet the head is global-average-pool -> linear, so the Grad-CAM weight of
# feature map k for class c is exactly W[c, k] / (H*W). The CAM can therefore be computed
# in the forward pass and exported to ONNX, giving the browser a *true* Grad-CAM.

# %%
class CamWrapper(nn.Module):
    def __init__(self, model: nn.Module):
        super().__init__()
        self.model = model

    def forward(self, x):
        feats = self.model.forward_features(x)  # [B, K, h, w]
        logits = self.model.forward_head(feats)  # [B, C]
        w = self.model.get_classifier().weight  # [C, K]
        cam = torch.einsum("ck,bkhw->bchw", w, feats)  # [B, C, h, w], unnormalised
        return logits, cam


def build_model(cfg: Config, pretrained: bool = True) -> nn.Module:
    kw = dict(num_classes=len(CLASSES), drop_rate=0.3, drop_path_rate=0.1)
    if pretrained:
        try:
            return timm.create_model(cfg.arch, pretrained=True, **kw)
        except Exception as e:  # no internet
            if not cfg.smoke:
                raise RuntimeError("Could not download ImageNet weights. Turn Internet on in Kaggle.") from e
            log(f"WARNING: pretrained weights unavailable ({e}); smoke test continues from random init")
    return timm.create_model(cfg.arch, pretrained=False, **kw)


def check_cam_is_gradcam(model: nn.Module, x: torch.Tensor) -> float:
    """Compare the closed-form CAM against autograd Grad-CAM. Returns max abs diff (normalised maps)."""
    model.eval()
    wrapper = CamWrapper(model)
    with torch.no_grad():
        logits, cam = wrapper(x[:1])
    c = int(logits.argmax(1))
    feats = model.forward_features(x[:1]).detach().requires_grad_(True)
    score = model.forward_head(feats)[0, c]
    (grad,) = torch.autograd.grad(score, feats)
    alpha = grad.mean(dim=(2, 3), keepdim=True)
    gc = F.relu((alpha * feats).sum(1))[0]
    ours = F.relu(cam[0, c])
    norm = lambda m: (m / m.max()) if m.max() > 0 else m
    return float((norm(gc) - norm(ours)).abs().max())


# %% [markdown]
# ## 4. Training

# %%
def run_epoch(model, loader, device, optimizer=None, scheduler=None, scaler=None, criterion=None, bn_eval=False):
    train = optimizer is not None
    model.train(train)
    if train and bn_eval:  # frozen backbone: keep ImageNet BatchNorm statistics
        for m in model.modules():
            if isinstance(m, nn.modules.batchnorm._BatchNorm):
                m.eval()
    total, n = 0.0, 0
    all_logits, all_labels = [], []
    use_amp = device.type == "cuda"
    for x, y in loader:
        x, y = x.to(device, non_blocking=True), y.to(device, non_blocking=True)
        with torch.set_grad_enabled(train), torch.autocast(device.type, enabled=use_amp, dtype=torch.float16):
            logits = model(x)
            loss = criterion(logits, y)
        if train:
            optimizer.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            scaler.step(optimizer)
            scaler.update()
            if scheduler is not None:
                scheduler.step()
        total += loss.item() * len(y)
        n += len(y)
        if not train:
            all_logits.append(logits.float().cpu())
            all_labels.append(y.cpu())
    if train:
        return total / n, None, None
    return total / n, torch.cat(all_logits).numpy(), torch.cat(all_labels).numpy()


def balanced_accuracy(labels: np.ndarray, preds: np.ndarray) -> float:
    recalls = [np.mean(preds[labels == c] == c) for c in range(len(CLASSES)) if np.any(labels == c)]
    return float(np.mean(recalls))


def train(cfg: Config, meta: pd.DataFrame, device: torch.device, out: Path) -> nn.Module:
    tr, va = meta[meta.split == "train"], meta[meta.split == "val"]
    workers = cfg.workers if cfg.workers >= 0 else min(6, max(0, (os.cpu_count() or 2) // 3))
    dl_kw = dict(num_workers=workers, pin_memory=device.type == "cuda", persistent_workers=workers > 0)
    train_dl = DataLoader(
        LesionDataset(tr, train_tf(cfg.img_size)), batch_size=cfg.batch_size,
        sampler=make_sampler(tr["label"].tolist(), cfg.sampler_power, cfg.epoch_samples), drop_last=True, **dl_kw,
    )
    val_tf = T.Compose([eval_pil(cfg.img_size), to_tensor_norm()])
    val_dl = DataLoader(LesionDataset(va, val_tf), batch_size=cfg.batch_size * 2, shuffle=False, **dl_kw)

    model = build_model(cfg).to(device)
    if cfg.init:
        model.load_state_dict(torch.load(cfg.init, map_location=device))
        log(f"warm start from {cfg.init}")
    criterion = nn.CrossEntropyLoss(label_smoothing=cfg.label_smoothing)
    eval_criterion = nn.CrossEntropyLoss()
    scaler = torch.amp.GradScaler(device.type, enabled=device.type == "cuda")
    history, best_bacc, best_epoch, bad = [], -1.0, -1, 0
    ckpt = out / "best.pt"

    def evaluate_and_maybe_save(epoch_tag, train_loss, phase):
        nonlocal best_bacc, best_epoch, bad
        val_loss, logits, labels = run_epoch(model, val_dl, device, criterion=eval_criterion)
        bacc = balanced_accuracy(labels, logits.argmax(1))
        acc = float(np.mean(logits.argmax(1) == labels))
        score = {"bacc": bacc, "acc": acc, "mix": (acc + bacc) / 2}[cfg.select]
        improved = score > best_bacc
        if improved:
            best_bacc, best_epoch, bad = score, epoch_tag, 0
            torch.save(model.state_dict(), ckpt)
        else:
            bad += 1
        history.append(dict(phase=phase, epoch=epoch_tag, train_loss=train_loss, val_loss=val_loss,
                            val_bacc=bacc, val_acc=acc))
        log(f"{phase} epoch {epoch_tag}: train_loss {train_loss:.4f}  val_loss {val_loss:.4f}  "
            f"val_bacc {bacc:.4f}  val_acc {acc:.4f}{'  *' if improved else ''}")

    # Phase A: train only the classifier on a frozen pretrained backbone.
    for p in model.parameters():
        p.requires_grad = False
    for p in model.get_classifier().parameters():
        p.requires_grad = True
    opt = torch.optim.AdamW(model.get_classifier().parameters(), lr=cfg.lr_head, weight_decay=cfg.weight_decay)
    for ep in range(cfg.head_epochs):
        loss, _, _ = run_epoch(model, train_dl, device, opt, None, scaler, criterion, bn_eval=True)
        evaluate_and_maybe_save(f"A{ep + 1}", loss, "head")

    # Phase B: fine-tune everything with warmup + cosine decay.
    for p in model.parameters():
        p.requires_grad = True
    opt = torch.optim.AdamW(model.parameters(), lr=cfg.lr, weight_decay=cfg.weight_decay)
    steps = cfg.epochs * len(train_dl)
    warm = len(train_dl)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: (s + 1) / warm if s < warm else 0.5 * (1 + math.cos(math.pi * (s - warm) / max(1, steps - warm)))
    )
    bad = 0
    for ep in range(cfg.epochs):
        loss, _, _ = run_epoch(model, train_dl, device, opt, sched, scaler, criterion)
        evaluate_and_maybe_save(ep + 1, loss, "finetune")
        if bad >= cfg.patience:
            log(f"Early stop: no val balanced-accuracy gain for {cfg.patience} epochs")
            break

    pd.DataFrame(history).to_csv(out / "history.csv", index=False)
    log(f"Best checkpoint: epoch {best_epoch}, val {cfg.select} {best_bacc:.4f}")
    model.load_state_dict(torch.load(ckpt, map_location=device))
    model.eval()
    return model


# %% [markdown]
# ## 5. Calibration, policy, metrics

# %%
def softmax(z: np.ndarray, t: float = 1.0) -> np.ndarray:
    z = z / t
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(1, keepdims=True)


def fit_temperature(logits: np.ndarray, labels: np.ndarray) -> float:
    z, y = torch.tensor(logits, dtype=torch.float64), torch.tensor(labels)
    log_t = torch.zeros(1, dtype=torch.float64, requires_grad=True)
    opt = torch.optim.LBFGS([log_t], lr=0.1, max_iter=200)

    def closure():
        opt.zero_grad()
        loss = F.cross_entropy(z / log_t.exp(), y)
        loss.backward()
        return loss

    opt.step(closure)
    return log_t.exp().item()


def ece(probs: np.ndarray, labels: np.ndarray, bins: int = 15) -> float:
    conf, pred = probs.max(1), probs.argmax(1)
    edges = np.linspace(0, 1, bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            total += m.mean() * abs(np.mean(pred[m] == labels[m]) - conf[m].mean())
    return float(total)


def urgent_score(probs: np.ndarray) -> np.ndarray:
    return probs[:, [IDX[c] for c in URGENT]].sum(1)


def fit_thresholds(probs: np.ndarray, labels: np.ndarray, sens_target: float, abstain_frac: float):
    us = urgent_score(probs)
    pos = np.isin(labels, [IDX[c] for c in URGENT])
    s = np.sort(us[pos])
    k = int(math.floor((1 - sens_target) * len(s)))
    theta_urgent = float(s[min(k, len(s) - 1)])
    non_urgent = us < theta_urgent
    top = probs[non_urgent].max(1)
    theta_conf = float(np.quantile(top, abstain_frac)) if len(top) else 0.5
    return theta_urgent, theta_conf


def policy(probs: np.ndarray, theta_urgent: float, theta_conf: float, theta_mel: float | None = None) -> np.ndarray:
    """Same rules as packages/core policy. Quality gate happens before the model.
    theta_mel (optional, fitted afterwards by ml/fit_mel_threshold.py): P(melanoma) alone can also flag."""
    out = np.empty(len(probs), dtype=object)
    us = urgent_score(probs)
    mel = probs[:, CLASSES.index("mel")]
    top_p, top_c = probs.max(1), probs.argmax(1)
    for i in range(len(probs)):
        if us[i] >= theta_urgent or (theta_mel is not None and mel[i] >= theta_mel):
            out[i] = "see_a_doctor_soon"
        elif top_p[i] < theta_conf:
            out[i] = "cant_tell"
        elif CLASSES[top_c[i]] in MONITOR:
            out[i] = "monitor"
        else:
            out[i] = "low_concern"
    return out


OUTCOMES = ["see_a_doctor_soon", "monitor", "low_concern", "cant_tell"]


def policy_table(outcomes: np.ndarray, labels: np.ndarray) -> dict:
    table = {}
    for c in CLASSES:
        m = labels == IDX[c]
        n = int(m.sum())
        table[c] = {"n": n, **{o: (float(np.mean(outcomes[m] == o)) if n else None) for o in OUTCOMES}}
    return table


def class_metrics(probs: np.ndarray, labels: np.ndarray) -> dict:
    pred = probs.argmax(1)
    res = {}
    for c in CLASSES:
        i = IDX[c]
        pos, neg = labels == i, labels != i
        res[c] = {
            "sensitivity": float(np.mean(pred[pos] == i)) if pos.any() else float("nan"),
            "specificity": float(np.mean(pred[neg] != i)) if neg.any() else float("nan"),
            "auroc": float(roc_auc_score(pos, probs[:, i])) if pos.any() and neg.any() else float("nan"),
        }
    return res


def summary_metrics(probs, labels, theta_urgent, theta_conf) -> dict:
    outcomes = policy(probs, theta_urgent, theta_conf)
    urg = np.isin(labels, [IDX[c] for c in URGENT])
    mel = labels == IDX["mel"]
    return {
        "per_class": class_metrics(probs, labels),
        "balanced_accuracy": balanced_accuracy(labels, probs.argmax(1)),
        # Top-1 accuracy over all images, and over the images where the app gives an answer (not "can't tell").
        "accuracy": float(np.mean(probs.argmax(1) == labels)),
        "accuracy_answered": float(np.mean((probs.argmax(1) == labels)[outcomes != "cant_tell"])) if (outcomes != "cant_tell").any() else float("nan"),
        "ece": ece(probs, labels),
        "urgent_caught": float(np.mean(outcomes[urg] == "see_a_doctor_soon")) if urg.any() else float("nan"),
        "melanoma_told_low_concern": float(np.mean(outcomes[mel] == "low_concern")) if mel.any() else float("nan"),
        "abstain_rate": float(np.mean(outcomes == "cant_tell")),
        "policy_table": policy_table(outcomes, labels),
        "confusion_matrix": confusion_matrix(labels, probs.argmax(1), labels=list(range(len(CLASSES)))).tolist(),
    }


def bootstrap_ci(probs, labels, groups, theta_urgent, theta_conf, reps: int, seed: int) -> dict:
    """95% CIs by resampling lesions (images of one lesion are not independent)."""
    rng = np.random.RandomState(seed)
    uniq = np.unique(groups)
    by_group = {g: np.where(groups == g)[0] for g in uniq}
    samples = {f"{c}_{m}": [] for c in CLASSES for m in ("sensitivity", "specificity", "auroc")}
    samples.update({"balanced_accuracy": [], "urgent_caught": [], "melanoma_told_low_concern": []})
    for _ in range(reps):
        idx = np.concatenate([by_group[g] for g in rng.choice(uniq, len(uniq), replace=True)])
        p, y = probs[idx], labels[idx]
        cm = class_metrics(p, y)
        for c in CLASSES:
            for m in ("sensitivity", "specificity", "auroc"):
                samples[f"{c}_{m}"].append(cm[c][m])
        o = policy(p, theta_urgent, theta_conf)
        urg, mel = np.isin(y, [IDX[c] for c in URGENT]), y == IDX["mel"]
        samples["balanced_accuracy"].append(balanced_accuracy(y, p.argmax(1)))
        samples["urgent_caught"].append(np.mean(o[urg] == "see_a_doctor_soon") if urg.any() else np.nan)
        samples["melanoma_told_low_concern"].append(np.mean(o[mel] == "low_concern") if mel.any() else np.nan)
    return {k: [float(np.nanpercentile(v, 2.5)), float(np.nanpercentile(v, 97.5))] for k, v in samples.items()}


@torch.no_grad()
def predict_logits(model, df, cfg, device) -> np.ndarray:
    tf = T.Compose([eval_pil(cfg.img_size), to_tensor_norm()])
    dl = DataLoader(LesionDataset(df, tf), batch_size=cfg.batch_size * 2, shuffle=False, num_workers=0)
    model.eval()
    return np.concatenate([model(x.to(device)).float().cpu().numpy() for x, _ in dl])


# %% [markdown]
# ## 6. Grad-CAM sanity check (model-parameter randomisation, Adebayo et al. 2018)

# %%
@torch.no_grad()
def cams_for(model, x: torch.Tensor) -> np.ndarray:
    logits, cam = CamWrapper(model).eval()(x)
    c = logits.argmax(1)
    maps = F.relu(cam[torch.arange(len(x)), c])
    return maps.flatten(1).cpu().numpy()


def spearman(a: np.ndarray, b: np.ndarray) -> float:
    ra, rb = pd.Series(a).rank().values, pd.Series(b).rank().values
    if ra.std() == 0 or rb.std() == 0:
        return 0.0
    return float(np.corrcoef(ra, rb)[0, 1])


def gradcam_sanity(model, df, cfg, device, out: Path) -> dict:
    sample = df.groupby("dx").head(4).head(24)
    tf_pil, tf_t = eval_pil(cfg.img_size), to_tensor_norm()
    pils = [tf_pil(Image.open(p).convert("RGB")) for p in sample["path"]]
    x = torch.stack([tf_t(im) for im in pils]).to(device)
    trained = cams_for(model, x)
    rand_model = copy.deepcopy(model)
    for m in rand_model.modules():
        if hasattr(m, "reset_parameters"):
            m.reset_parameters()
    randomised = cams_for(rand_model, x)
    corrs = [abs(spearman(a, b)) for a, b in zip(trained, randomised)]
    mean_corr = float(np.mean(corrs))
    gc_diff = check_cam_is_gradcam(model, x)
    passed = bool(mean_corr < 0.5 and gc_diff < 1e-3)

    cam_dir = out / "gradcam"
    cam_dir.mkdir(exist_ok=True)
    h = int(round(math.sqrt(trained.shape[1])))
    for i, (im, m) in enumerate(zip(pils[:8], trained[:8])):
        m = m.reshape(h, h)
        m = m / m.max() if m.max() > 0 else m
        heat = Image.fromarray(np.uint8(m * 255)).resize(im.size, Image.BILINEAR)
        red = Image.new("RGB", im.size, (220, 40, 40))
        Image.composite(red, im, heat.point(lambda v: int(v * 0.55))).save(cam_dir / f"{i}_{sample.iloc[i]['dx']}.png")
    return {"randomisation_mean_abs_spearman": mean_corr, "closed_form_vs_autograd_max_diff": gc_diff,
            "passed": passed, "rule": "mean |spearman| < 0.5 against a randomised model, and CAM == Grad-CAM"}


# %% [markdown]
# ## 7. ONNX export, parity, golden images

# %%
def export_onnx(model, cfg, out: Path) -> Path:
    wrapper = CamWrapper(copy.deepcopy(model).cpu().eval()).eval()
    dummy = torch.randn(1, 3, cfg.img_size, cfg.img_size)
    path = out / "medimirror.onnx"
    kwargs = dict(input_names=["input"], output_names=["logits", "cam"], opset_version=17,
                  dynamic_axes={"input": {0: "batch"}, "logits": {0: "batch"}, "cam": {0: "batch"}})
    try:
        torch.onnx.export(wrapper, dummy, str(path), dynamo=False, **kwargs)
    except TypeError:
        torch.onnx.export(wrapper, dummy, str(path), **kwargs)
    return path


def onnx_parity(model, onnx_path: Path, df, cfg) -> float:
    import onnxruntime as ort
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    tf = T.Compose([eval_pil(cfg.img_size), to_tensor_norm()])
    x = torch.stack([tf(Image.open(p).convert("RGB")) for p in df["path"].head(32)])
    cpu_model = copy.deepcopy(model).cpu().eval()
    with torch.no_grad():
        ref_logits, ref_cam = CamWrapper(cpu_model)(x)
    o_logits, o_cam = sess.run(None, {"input": x.numpy()})
    return float(max(np.abs(o_logits - ref_logits.numpy()).max(), np.abs(o_cam - ref_cam.numpy()).max() / max(1.0, float(ref_cam.abs().max()))))


def make_golden(model, onnx_path: Path, test: pd.DataFrame, cfg, temperature, tu, tc, out: Path) -> dict:
    """Golden images are stored *already cropped and resized*; the app only normalises them.
    The app must reproduce these logits within tolerance, or its preprocessing is wrong."""
    import onnxruntime as ort
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    gdir = out / "golden"
    gdir.mkdir(exist_ok=True)
    picks = test.groupby("dx").sample(1, random_state=cfg.seed)
    rest = test.drop(picks.index).sample(max(0, cfg.n_golden - len(picks)), random_state=cfg.seed)
    picks = pd.concat([picks, rest]).head(cfg.n_golden)
    tf_pil, tf_t = eval_pil(cfg.img_size), to_tensor_norm()
    items = []
    for _, r in picks.iterrows():
        name = f"{r['image_id']}.png"
        tf_pil(Image.open(r["path"]).convert("RGB")).save(gdir / name)
        x = tf_t(Image.open(gdir / name).convert("RGB")).unsqueeze(0).numpy()
        logits = sess.run(["logits"], {"input": x})[0]
        probs = softmax(logits, temperature)
        items.append({"file": name, "true": r["dx"], "logits": [round(float(v), 6) for v in logits[0]],
                      "probs": [round(float(v), 6) for v in probs[0]], "outcome": str(policy(probs, tu, tc)[0])})
    golden = {"tolerance": 1e-3, "preprocess": "pixels/255, then (x-mean)/std, NCHW", "items": items}
    (gdir / "golden.json").write_text(json.dumps(golden, indent=2))
    return golden


# %% [markdown]
# ## 8. Model card

# %%
def fmt(v, ci=None, pct=True):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return "n/a"
    s = f"{v * 100:.1f}%" if pct else f"{v:.3f}"
    if ci:
        s += f" ({ci[0] * 100:.1f}–{ci[1] * 100:.1f})" if pct else f" ({ci[0]:.3f}–{ci[1]:.3f})"
    return s


def write_model_card(meta_json: dict, out: Path) -> None:
    t, ci = meta_json["metrics"]["test"], meta_json["metrics"]["test_ci95"]
    g = meta_json["release_gates"]
    lines = [
        f"# Model card: {meta_json['name']} {meta_json['version']}", "",
        "**Intended use:** " + meta_json["intended_use"], "",
        "**Not for:** diagnosis, or any use without a clinician's examination.", "",
        "## Data", "",
        f"HAM10000, split by lesion_id (no lesion in two splits). Manifest SHA-256 `{meta_json['split']['manifest_sha256']}`.", "",
        "| split | images | lesions |", "|---|---|---|",
        *[f"| {k} | {v['images']} | {v['lesions']} |" for k, v in meta_json["split"]["counts"].items()], "",
        "## Sealed test results (run once)", "",
        f"Top-1 accuracy {fmt(t['accuracy'])} on all test images; {fmt(t['accuracy_answered'])} on the {fmt(1 - t['abstain_rate'])} where the app gives an answer (the rest get \"can't tell\"). "
        f"Balanced accuracy {fmt(t['balanced_accuracy'], ci['balanced_accuracy'])}. ECE {t['ece']:.3f} after temperature scaling (T = {meta_json['calibration']['temperature']:.3f}). 95% CIs from a lesion-level bootstrap.", "",
        "| class | sensitivity | specificity | AUROC |", "|---|---|---|---|",
        *[f"| {LABELS[c]} | {fmt(t['per_class'][c]['sensitivity'], ci[c + '_sensitivity'])} | "
          f"{fmt(t['per_class'][c]['specificity'], ci[c + '_specificity'])} | "
          f"{fmt(t['per_class'][c]['auroc'], ci[c + '_auroc'], pct=False)} |" for c in CLASSES], "",
        "## Decision policy on the test set", "",
        f"τ_urgent = {meta_json['policy']['theta_urgent']:.4f}, τ_conf = {meta_json['policy']['theta_conf']:.4f} (both fitted on validation only).", "",
        f"- Melanoma + BCC flagged \"see a doctor soon\": **{fmt(t['urgent_caught'], ci['urgent_caught'])}**",
        f"- Melanomas told \"low concern\" (the dangerous miss): **{fmt(t['melanoma_told_low_concern'], ci['melanoma_told_low_concern'])}**",
        f"- Abstained (\"can't tell\"): {fmt(t['abstain_rate'])}", "",
        "| true class | n | see a doctor soon | monitor | low concern | can't tell |", "|---|---|---|---|---|---|",
        *[f"| {LABELS[c]} | {r['n']} | " + " | ".join(fmt(r[o]) for o in OUTCOMES) + " |" for c, r in t["policy_table"].items()], "",
        "## Release gates", "", "| gate | target | result | pass |", "|---|---|---|---|",
        *[f"| {k} | {v['target']} | {v['value']} | {'yes' if v['pass'] else '**NO**'} |" for k, v in g.items()], "",
        "## Known limitations", "", *[f"- {x}" for x in meta_json["limitations"]], "",
        "Not yet measured (do not claim): phone-photo performance (PAD-UFES-20), performance by Fitzpatrick type (DDI / Fitzpatrick17k), on-device latency.",
    ]
    (out / "MODEL_CARD.md").write_text("\n".join(lines), encoding="utf-8")


# %% [markdown]
# ## Smoke-test data (synthetic, only for checking the pipeline runs)

# %%
def make_synthetic(root: Path, n_lesions: int = 140, seed: int = 0) -> Path:
    rng = random.Random(seed)
    img_dir = root / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    colours = [(60, 30, 25), (140, 90, 60), (200, 150, 150), (170, 110, 80), (120, 100, 70), (150, 120, 100), (180, 40, 60)]
    for li in range(n_lesions):
        c = li % len(CLASSES)
        for k in range(rng.choice([1, 1, 2])):
            img = Image.new("RGB", (120, 90), (225, 190, 160))
            d = ImageDraw.Draw(img)
            r = 15 + c * 2 + rng.randint(-3, 3)
            cx, cy = 60 + rng.randint(-8, 8), 45 + rng.randint(-6, 6)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=colours[c])
            img = img.filter(ImageFilter.GaussianBlur(1))
            iid = f"ISIC_{li:05d}{k}"
            img.save(img_dir / f"{iid}.jpg")
            rows.append(dict(lesion_id=f"HAM_{li:05d}", image_id=iid, dx=CLASSES[c], dx_type="histo",
                             age=50, sex="male", localization="back"))
    pd.DataFrame(rows).to_csv(root / "HAM10000_metadata.csv", index=False)
    return root


# %% [markdown]
# ## Main

# %%
def main(cfg: Config) -> dict:
    seed_everything(cfg.seed)
    out = Path(cfg.out)
    out.mkdir(parents=True, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if cfg.threads:
        torch.set_num_threads(cfg.threads)
    log(f"device={device} torch={torch.__version__} timm={timm.__version__}")
    if device.type == "cpu" and not cfg.smoke:
        log("WARNING: no GPU. Full training on CPU will take many hours. Use a Kaggle GPU.")

    if cfg.smoke:
        cfg.img_size, cfg.batch_size, cfg.head_epochs, cfg.epochs, cfg.bootstrap, cfg.n_golden = 96, 16, 2, 4, 20, 7
        data_dir = make_synthetic(out / "synthetic")
    else:
        data_dir = find_data_dir(cfg.data_dir)
    cfg.version = cfg.version or time.strftime("%Y.%m.%d")
    log(f"data: {data_dir}")

    # 1. audit + split
    meta = load_metadata(data_dir)
    aud = audit(meta)
    (out / "audit.json").write_text(json.dumps(aud, indent=2))
    log(f"audit: {aud['images']} images, {aud['lesions']} lesions; per class {aud['images_per_class']}")
    meta = split_by_lesion(meta, cfg.split, cfg.seed)
    meta["source"] = "ham10000"
    ham_manifest_sha = hashlib.sha256(meta[["image_id", "lesion_id", "dx", "split"]].sort_values("image_id").to_csv(index=False).encode()).hexdigest()
    log(f"HAM10000 split hash {ham_manifest_sha[:12]} (same split as earlier runs when this matches)")
    if cfg.extra_data:
        pad = split_by_lesion(load_pad_ufes(Path(cfg.extra_data)), cfg.split, cfg.seed)
        pad["source"] = "phone"
        log(f"phone photos: {len(pad)} images, {pad.lesion_id.nunique()} patients; split {pad.split.value_counts().to_dict()}")
        meta = pd.concat([meta, pad], ignore_index=True)
    manifest = out / "split_manifest.csv"
    meta[["image_id", "lesion_id", "dx", "split"]].sort_values("image_id").to_csv(manifest, index=False)
    manifest_sha = sha256_file(manifest)
    counts = {s: {"images": int((meta.split == s).sum()), "lesions": int(meta[meta.split == s].lesion_id.nunique()),
                  "per_class": meta[meta.split == s].dx.value_counts().reindex(CLASSES).fillna(0).astype(int).to_dict()}
              for s in ("train", "val", "test")}
    log(f"split: { {s: c['images'] for s, c in counts.items()} }  manifest sha256 {manifest_sha[:16]}…")

    # 2. train
    model = train(cfg, meta, device, out)

    # 3. calibrate + thresholds on validation only
    val, test = meta[meta.split == "val"], meta[meta.split == "test"]
    val_logits = predict_logits(model, val, cfg, device)
    y_val = val["label"].values
    temperature = fit_temperature(val_logits, y_val)
    val_probs = softmax(val_logits, temperature)
    tu, tc = fit_thresholds(val_probs, y_val, cfg.sens_target, cfg.abstain_frac)
    log(f"temperature {temperature:.3f}  ECE val {ece(softmax(val_logits), y_val):.4f} -> {ece(val_probs, y_val):.4f}")
    log(f"theta_urgent {tu:.4f}  theta_conf {tc:.4f}")
    val_metrics = summary_metrics(val_probs, y_val, tu, tc)

    # 4. sealed test, run exactly once
    test_logits = predict_logits(model, test, cfg, device)
    y_test = test["label"].values
    test_probs = softmax(test_logits, temperature)
    test_metrics = summary_metrics(test_probs, y_test, tu, tc)
    test_metrics["ece_uncalibrated"] = ece(softmax(test_logits), y_test)
    test_ci = bootstrap_ci(test_probs, y_test, test["lesion_id"].values, tu, tc, cfg.bootstrap, cfg.seed)
    np.savez_compressed(out / "logits.npz", val=val_logits, y_val=y_val, test=test_logits, y_test=y_test)
    test_by_source = {}
    for src in sorted(test["source"].unique()):
        m = (test["source"] == src).values
        test_by_source[src] = summary_metrics(test_probs[m], y_test[m], tu, tc) | {"n": int(m.sum())}
        tb = test_by_source[src]
        log(f"TEST [{src}] n={tb['n']} acc {tb['accuracy']:.4f} balanced acc {tb['balanced_accuracy']:.4f} urgent caught {tb['urgent_caught']:.3f} "
            f"mel->low concern {tb['melanoma_told_low_concern']:.3f}")
    log(f"TEST acc {test_metrics['accuracy']:.4f}  acc(answered) {test_metrics['accuracy_answered']:.4f}  balanced acc {test_metrics['balanced_accuracy']:.4f}  urgent caught {test_metrics['urgent_caught']:.3f}  "
        f"mel->low concern {test_metrics['melanoma_told_low_concern']:.3f}  ECE {test_metrics['ece']:.4f}")

    # 5. Grad-CAM sanity
    gradcam = gradcam_sanity(model, test, cfg, device, out)
    log(f"Grad-CAM sanity: {gradcam}")

    # 6. ONNX + parity + golden
    onnx_path = export_onnx(model, cfg, out)
    parity = onnx_parity(model, onnx_path, test, cfg)
    log(f"ONNX parity max abs diff {parity:.2e}")
    golden = make_golden(model, onnx_path, test, cfg, temperature, tu, tc, out)

    gates = {
        "evaluation_integrity": {"target": "lesion-disjoint, test once, manifest hashed", "value": manifest_sha[:12], "pass": True},
        "urgent_caught_val": {"target": ">= 90%", "value": fmt(val_metrics["urgent_caught"]), "pass": val_metrics["urgent_caught"] >= 0.90},
        "urgent_caught_test": {"target": ">= 90%", "value": fmt(test_metrics["urgent_caught"]), "pass": test_metrics["urgent_caught"] >= 0.90},
        "melanoma_low_concern_test": {"target": "<= 5%", "value": fmt(test_metrics["melanoma_told_low_concern"]), "pass": test_metrics["melanoma_told_low_concern"] <= 0.05},
        "calibration_ece_test": {"target": "<= 0.05", "value": f"{test_metrics['ece']:.3f}", "pass": test_metrics["ece"] <= 0.05},
        "onnx_parity": {"target": "<= 1e-3", "value": f"{parity:.1e}", "pass": parity <= 1e-3},
        "gradcam_sanity": {"target": "passes randomisation test", "value": f"{gradcam['randomisation_mean_abs_spearman']:.2f}", "pass": gradcam["passed"]},
    }

    meta_json = {
        "name": "medimirror-" + cfg.arch.replace("_", "-"),
        "version": cfg.version + ("-smoke" if cfg.smoke else ""),
        "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "smoke_test_only": cfg.smoke,
        "classes": [{"id": c, "label": LABELS[c],
                     "group": "urgent" if c in URGENT else ("monitor" if c in MONITOR else "low_concern")} for c in CLASSES],
        "input": {"name": "input", "shape": [1, 3, cfg.img_size, cfg.img_size], "layout": "NCHW", "color": "RGB",
                  "resize": "centre square crop, then bilinear resize", "scale": 1 / 255, "mean": MEAN, "std": STD},
        "outputs": {"logits": [1, len(CLASSES)], "cam": "[1, classes, h, w]; relu(cam[top]) then normalise = Grad-CAM"},
        "calibration": {"method": "temperature scaling on validation", "temperature": temperature,
                        "ece_val_before": ece(softmax(val_logits), y_val), "ece_val_after": ece(val_probs, y_val)},
        "policy": {"theta_urgent": tu, "theta_conf": tc, "urgent_classes": URGENT, "monitor_classes": MONITOR,
                   "low_concern_classes": LOW_CONCERN, "sens_target_val": cfg.sens_target, "abstain_frac_val": cfg.abstain_frac},
        "gradcam": gradcam,
        "split": {"method": "stratified by dx, grouped by lesion_id (phone photos: by patient)", "fractions": list(cfg.split),
                  "ham10000_split_sha256": ham_manifest_sha, "sources": sorted(meta["source"].unique().tolist()),
                  "seed": cfg.seed, "manifest_sha256": manifest_sha, "counts": counts},
        "metrics": {"val": val_metrics, "test": test_metrics, "test_ci95": test_ci, "test_by_source": test_by_source},
        "release_gates": gates,
        "onnx": {"file": "medimirror.onnx", "sha256": sha256_file(onnx_path), "opset": 17, "parity_max_abs_diff": parity},
        "training": {k: v for k, v in asdict(cfg).items() if k not in ("out", "data_dir", "extra")},
        "intended_use": "Pre-screening guidance and tracking of pigmented skin spots. Says which of 7 patterns a photo most resembles and what to do next. Not a diagnosis.",
        "limitations": [
            ("Trained on HAM10000 dermatoscope images plus PAD-UFES-20 smartphone photos (Brazil); few photos of dark skin (Fitzpatrick V-VI)."
             if cfg.extra_data else "Trained on dermatoscope images, mostly from light-skinned patients, not phone photos."),
            "Seven pigmented-lesion classes only; anything else gets a forced, meaningless answer.",
            "A wrong 'low concern' is the most dangerous error; the app never says a spot is safe.",
            "Cannot replace an examination by a doctor.",
        ],
    }
    (out / "meta.json").write_text(json.dumps(meta_json, indent=2, default=float))
    (out / "config.json").write_text(json.dumps(asdict(cfg), indent=2, default=str))
    write_model_card(meta_json, out)

    log("Release gates:")
    for k, v in gates.items():
        log(f"  {'PASS' if v['pass'] else 'FAIL'}  {k}: {v['value']} (target {v['target']})")
    log(f"Done. Copy {out}/medimirror.onnx, meta.json and golden/ into the app. Read MODEL_CARD.md.")
    return meta_json


def parse_args(argv=None) -> Config:
    p = argparse.ArgumentParser(description=__doc__)
    d = Config()
    p.add_argument("--out", default=d.out)
    p.add_argument("--data-dir", default=d.data_dir)
    p.add_argument("--smoke", action="store_true")
    p.add_argument("--arch", default=d.arch)
    p.add_argument("--img-size", type=int, default=d.img_size)
    p.add_argument("--batch-size", type=int, default=d.batch_size)
    p.add_argument("--epochs", type=int, default=d.epochs)
    p.add_argument("--head-epochs", type=int, default=d.head_epochs)
    p.add_argument("--lr", type=float, default=d.lr)
    p.add_argument("--workers", type=int, default=d.workers)
    p.add_argument("--sens-target", type=float, default=d.sens_target)
    p.add_argument("--seed", type=int, default=d.seed)
    p.add_argument("--patience", type=int, default=d.patience)
    p.add_argument("--epoch-samples", type=int, default=d.epoch_samples)
    p.add_argument("--threads", type=int, default=d.threads)
    p.add_argument("--version", default="")
    p.add_argument("--init", default="", help="warm start from this state_dict")
    p.add_argument("--extra-data", default="", help="also train/test on PAD-UFES-20 phone photos (ml/data/pad_ufes)")
    p.add_argument("--select", default=d.select, choices=["bacc", "acc", "mix"])
    p.add_argument("--sampler-power", type=float, default=d.sampler_power)
    a, _ = p.parse_known_args(argv)  # tolerate Jupyter's extra args
    return Config(out=a.out, data_dir=a.data_dir, smoke=a.smoke, arch=a.arch, img_size=a.img_size,
                  batch_size=a.batch_size, epochs=a.epochs, head_epochs=a.head_epochs, lr=a.lr,
                  workers=a.workers, sens_target=a.sens_target, seed=a.seed, version=a.version,
                  patience=a.patience, epoch_samples=a.epoch_samples, threads=a.threads, init=a.init, select=a.select,
                  sampler_power=a.sampler_power, extra_data=a.extra_data)


if __name__ == "__main__":
    main(parse_args())
