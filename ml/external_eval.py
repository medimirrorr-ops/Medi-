"""External validation of the *deployed* model (Phase 5).

Runs the exact ONNX file, preprocessing, quality gate and decision policy the API and web app use
(services/api/app), on a dataset the model never saw, and reports results separately from HAM10000.

Supported:
  PAD-UFES-20 (smartphone photos, Brazil; Mendeley Data / Kaggle). Has Fitzpatrick types for some rows.
      python external_eval.py padufes --data /kaggle/input/skin-cancer/ --model artifacts --out external_padufes.json
  Any labelled folder (e.g. DDI, Fitzpatrick17k subsets, your own clinic photos with consent):
      python external_eval.py csv --csv labels.csv --images imgs/ --model artifacts --out external_x.json
      labels.csv columns: image, label (one of mel nv bcc akiec bkl df vasc, or "other"), optional fitzpatrick

Reports: outcome table per diagnosis, share of melanoma/BCC told "see a doctor soon", share of melanomas told
"low concern" (the most dangerous error), quality-gate pass rate, all of it by Fitzpatrick group when known,
with 95% bootstrap CIs. Nothing here tunes the model or thresholds: the numbers are what a user would get.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "api"))
from app.inference import Model, assess_quality, square  # noqa: E402
from app.policy import decide  # noqa: E402

CLASSES = ["mel", "nv", "bcc", "akiec", "bkl", "df", "vasc"]
OUTCOMES = ["see_a_doctor_soon", "monitor", "low_concern", "cant_tell"]
# PAD-UFES-20 diagnoses → HAM10000 classes. SCC has no HAM class: it is kept as its own label and
# counted as a lesion that must be flagged (see a doctor or monitor), never "low concern".
PADUFES_MAP = {"MEL": "mel", "BCC": "bcc", "ACK": "akiec", "NEV": "nv", "SEK": "bkl", "SCC": "scc"}
MUST_SEE_DOCTOR = {"mel", "bcc"}
MUST_FLAG = {"mel", "bcc", "scc", "akiec"}


def load_padufes(data: Path) -> list[dict]:
    meta = next(data.rglob("metadata.csv"), None)
    if meta is None:
        sys.exit(f"metadata.csv not found under {data}")
    import pandas as pd

    df = pd.read_csv(meta)
    files = {p.name: p for p in data.rglob("*.png")}
    rows = []
    for r in df.itertuples():
        p = files.get(r.img_id)
        if p is None:
            continue
        fitz = getattr(r, "fitspatrick", None)  # sic, the dataset's column name
        rows.append({"path": p, "label": PADUFES_MAP[r.diagnostic], "fitzpatrick": None if fitz != fitz else fitz, "group": str(r.patient_id)})
    return rows


def load_csv(csv: Path, images: Path) -> list[dict]:
    import pandas as pd

    df = pd.read_csv(csv)
    rows = []
    for i, r in enumerate(df.itertuples()):
        fitz = getattr(r, "fitzpatrick", None)
        rows.append({"path": images / r.image, "label": str(r.label).strip().lower(), "fitzpatrick": None if fitz != fitz else fitz,
                     "group": str(getattr(r, "patient_id", i))})
    return rows


def fitz_group(f) -> str:
    try:
        f = int(float(f))
    except (TypeError, ValueError):
        return "unknown"
    return "I-II" if f <= 2 else "III-IV" if f <= 4 else "V-VI"


def run(rows: list[dict], model: Model, limit: int | None) -> list[dict]:
    out = []
    for i, r in enumerate(rows[:limit] if limit else rows):
        img = Image.open(r["path"]).convert("RGB")
        q = assess_quality(img)
        logits, _ = model.run(np.asarray(square(img, model.size), dtype=np.uint8))
        gated = decide(logits, model.meta, q.passed)
        model_only = decide(logits, model.meta, True)  # what the model alone would say, ignoring the photo-quality gate
        out.append({**r, "path": str(r["path"]), "quality_passed": q.passed, "outcome": gated.outcome, "outcome_model_only": model_only.outcome,
                    "top_class": model_only.top_class, "fitz_group": fitz_group(r.get("fitzpatrick"))})
        if (i + 1) % 200 == 0:
            print(f"  {i + 1} images", flush=True)
    return out


def rate(xs: list[bool]):
    return float(np.mean(xs)) if xs else None


def headline(res: list[dict], key: str) -> dict:
    by = lambda labels: [r for r in res if r["label"] in labels]  # noqa: E731
    mel = by({"mel"})
    return {
        "n": len(res),
        "quality_pass_rate": rate([r["quality_passed"] for r in res]),
        "urgent_told_see_doctor": rate([r[key] == "see_a_doctor_soon" for r in by(MUST_SEE_DOCTOR)]),
        "must_flag_told_low_concern": rate([r[key] == "low_concern" for r in by(MUST_FLAG)]),
        "melanoma_told_low_concern": rate([r[key] == "low_concern" for r in mel]),
        "abstain_rate": rate([r[key] == "cant_tell" for r in res]),
        "n_melanoma": len(mel),
    }


def bootstrap(res: list[dict], key: str, reps: int, seed: int = 0) -> dict:
    """Resamples patients (not images), so several photos of one person don't shrink the interval."""
    groups = defaultdict(list)
    for r in res:
        groups[r["group"]].append(r)
    gkeys = list(groups)
    rng = np.random.default_rng(seed)
    samples = defaultdict(list)
    for _ in range(reps):
        pick = [x for g in rng.choice(len(gkeys), len(gkeys)) for x in groups[gkeys[g]]]
        for k, v in headline(pick, key).items():
            if isinstance(v, float):
                samples[k].append(v)
    return {k: [float(np.percentile(v, 2.5)), float(np.percentile(v, 97.5))] for k, v in samples.items()}


def outcome_table(res: list[dict], key: str) -> dict:
    t = {}
    for lab in sorted({r["label"] for r in res}):
        sub = [r[key] for r in res if r["label"] == lab]
        c = Counter(sub)
        t[lab] = {"n": len(sub), **{o: c[o] / len(sub) for o in OUTCOMES}}
    return t


def main(argv=None) -> dict:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dataset", choices=["padufes", "csv"])
    ap.add_argument("--data", type=Path, help="PAD-UFES-20 root folder")
    ap.add_argument("--csv", type=Path)
    ap.add_argument("--images", type=Path)
    ap.add_argument("--name", default=None, help="dataset name in the report")
    ap.add_argument("--model", type=Path, default=ROOT / "ml" / "artifacts")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--reps", type=int, default=1000)
    ap.add_argument("--limit", type=int, default=None, help="debug: only the first N images")
    ap.add_argument("--write-meta", action="store_true", help="also record the summary under meta.json['external']")
    a = ap.parse_args(argv)

    model = Model(a.model)
    if model.meta.get("smoke_test_only"):
        print("WARNING: this is the smoke-test model; numbers are meaningless.", flush=True)
    rows = load_padufes(a.data) if a.dataset == "padufes" else load_csv(a.csv, a.images)
    name = a.name or ("PAD-UFES-20" if a.dataset == "padufes" else a.csv.stem)
    print(f"{name}: {len(rows)} images, labels {dict(Counter(r['label'] for r in rows))}", flush=True)
    missing = [r for r in rows if not Path(r["path"]).exists()]
    if missing:
        print(f"WARNING: {len(missing)} listed images are missing on disk and are skipped: {[Path(r['path']).name for r in missing][:5]}", flush=True)
        rows = [r for r in rows if Path(r["path"]).exists()]
    res = run(rows, model, a.limit)

    report = {
        "dataset": name,
        "model": model.version,
        "smoke_model": bool(model.meta.get("smoke_test_only")),
        "images_missing": len(missing),
        "evaluated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "with_quality_gate": {**headline(res, "outcome"), "ci95": bootstrap(res, "outcome", a.reps), "outcomes": outcome_table(res, "outcome")},
        "model_only": {**headline(res, "outcome_model_only"), "ci95": bootstrap(res, "outcome_model_only", a.reps),
                       "outcomes": outcome_table(res, "outcome_model_only")},
        "by_fitzpatrick": {g: headline([r for r in res if r["fitz_group"] == g], "outcome_model_only")
                           for g in sorted({r["fitz_group"] for r in res})},
        "notes": "SCC has no HAM10000 class; it counts as must-flag. Fitzpatrick groups use model-only outcomes.",
    }
    a.out.write_text(json.dumps(report, indent=2))
    print(json.dumps({k: report[k] for k in ("dataset", "model")} | {"with_quality_gate": headline(res, "outcome")}, indent=2))

    if a.write_meta:
        meta_path = a.model / "meta.json"
        meta = json.loads(meta_path.read_text())
        meta.setdefault("external", {})[name] = {k: report[k] for k in ("evaluated_at", "with_quality_gate", "model_only", "by_fitzpatrick")}
        for blk in meta["external"][name].values():
            if isinstance(blk, dict):
                blk.pop("outcomes", None)
        meta_path.write_text(json.dumps(meta, indent=2))
        print(f"recorded under meta.json['external']['{name}'] (the model file and its hash are unchanged)")
    return report


if __name__ == "__main__":
    main()
