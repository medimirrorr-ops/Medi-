"""ONNX model loading, preprocessing and the photo-quality gate (mirrors apps/web/src/lib/image.ts)."""
from __future__ import annotations

import hashlib
import io
import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

REPO = Path(__file__).resolve().parents[3]
QUALITY = {"min_brightness": 55, "max_brightness": 225, "min_focus": 14, "max_glare": 0.06}


class ModelUnavailable(RuntimeError):
    pass


@dataclass
class Quality:
    passed: bool
    brightness: float
    focus: float
    glare: float
    lighting_ok: bool
    focus_ok: bool
    glare_ok: bool


def find_model_dir() -> Path | None:
    env = os.getenv("MODEL_DIR")
    candidates = [Path(env)] if env else [REPO / "ml" / "artifacts", REPO / "ml" / "out_smoke"]
    for d in candidates:
        if (d / "meta.json").exists() and (d / "medimirror.onnx").exists():
            return d
    return None


class Model:
    def __init__(self, model_dir: Path):
        self.dir = model_dir
        self.meta = json.loads((model_dir / "meta.json").read_text())
        onnx_path = model_dir / self.meta.get("onnx", {}).get("file", "medimirror.onnx")
        data = onnx_path.read_bytes()
        expected = self.meta.get("onnx", {}).get("sha256")
        if expected and hashlib.sha256(data).hexdigest() != expected:
            raise ModelUnavailable("model integrity check failed")
        self.session = ort.InferenceSession(data, providers=["CPUExecutionProvider"])
        self.size = int(self.meta["input"]["shape"][2])
        self.version = f"{self.meta['name']} {self.meta['version']}"

    def run(self, rgb: np.ndarray):
        """rgb: uint8 [size, size, 3]."""
        m = self.meta["input"]
        x = rgb.astype(np.float32) * float(m.get("scale", 1 / 255))
        x = (x - np.array(m["mean"], np.float32)) / np.array(m["std"], np.float32)
        x = x.transpose(2, 0, 1)[None]
        outs = self.session.run(None, {m["name"]: x})
        names = [o.name for o in self.session.get_outputs()]
        res = dict(zip(names, outs))
        return res["logits"][0], res.get("cam")


MAX_PIXELS = 40_000_000  # a 40-megapixel photo; larger "images" are refused before they are decoded


def load_image(data: bytes) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(data))  # reads only the header: the size is known before any decoding
        if img.format not in ("JPEG", "PNG", "WEBP") or img.width * img.height > MAX_PIXELS:
            raise ValueError("not a photo we accept")
        img = ImageOps.exif_transpose(img)
        return img.convert("RGB")
    except Exception as e:  # noqa: BLE001
        raise ValueError("not a readable image") from e


def square(img: Image.Image, size: int) -> Image.Image:
    w, h = img.size
    s = min(w, h)
    img = img.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
    return img if img.size == (size, size) else img.resize((size, size), Image.BILINEAR)


def assess_quality(img: Image.Image) -> Quality:
    a = np.asarray(square(img, 256), dtype=np.float64)
    gray = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    brightness = float(gray.mean())
    glare = float((gray > 248).mean())
    m = int(256 * 0.15)
    c = gray[m - 1 : 256 - m + 1, m - 1 : 256 - m + 1]
    lap = c[:-2, 1:-1] + c[2:, 1:-1] + c[1:-1, :-2] + c[1:-1, 2:] - 4 * c[1:-1, 1:-1]
    focus = float(lap.var())
    lo = QUALITY["min_brightness"] <= brightness <= QUALITY["max_brightness"]
    fo = focus >= QUALITY["min_focus"]
    go = glare <= QUALITY["max_glare"]
    return Quality(lo and fo and go, round(brightness), round(focus, 1), round(glare, 3), lo, fo, go)
