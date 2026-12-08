"""Prepare HAM10000 (Harvard Dataverse download) and the ISIC 2018 Task 3 test set for local training.

Reads the images straight out of the zip files (no 3 GB extraction), resizes each so its short side is
--short (default 256, the model input is 224) and writes:

  <out>/ham10000/HAM10000_metadata.csv + images/*.jpg         -> train_ham10000.py --data-dir <out>/ham10000
  <out>/isic2018_test/labels.csv + images/*.jpg               -> external_eval.py csv --csv ... --images ...

Usage:
  python prepare_local_data.py --src "C:/Users/<you>/Downloads/dataverse_files" --out data
"""
from __future__ import annotations

import argparse
import io
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
from PIL import Image

CLASSES = ["mel", "nv", "bcc", "akiec", "bkl", "df", "vasc"]


def shrink(data: bytes, short: int) -> bytes:
    im = Image.open(io.BytesIO(data)).convert("RGB")
    w, h = im.size
    s = short / min(w, h)
    if s < 1:
        im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=95)
    return b.getvalue()


def extract(zips: list[Path], dest: Path, short: int) -> int:
    dest.mkdir(parents=True, exist_ok=True)
    jobs = []
    for z in zips:
        zf = zipfile.ZipFile(z)
        for name in zf.namelist():
            if name.lower().endswith(".jpg") and "__MACOSX" not in name and not Path(name).name.startswith("._"):
                out = dest / Path(name).name
                if not out.exists():
                    jobs.append((zf, name, out))

    def do(job):
        zf, name, out = job
        out.write_bytes(shrink(zf.read(name), short))

    # zipfile objects are not thread-safe for concurrent reads: one reader per zip, resize in parallel.
    by_zip: dict = {}
    for j in jobs:
        by_zip.setdefault(j[0].filename, []).append(j)
    with ThreadPoolExecutor(8) as ex:
        for lst in by_zip.values():
            raw = ((zf.read(name), out) for zf, name, out in lst)
            list(ex.map(lambda r: r[1].write_bytes(shrink(r[0], short)), raw))
    return len(jobs)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=Path("data"))
    ap.add_argument("--short", type=int, default=256)
    a = ap.parse_args(argv)

    ham = a.out / "ham10000"
    n = extract(sorted(a.src.glob("HAM10000_images_part_*.zip")), ham / "images", a.short)
    meta_src = next(p for p in a.src.iterdir() if p.name.startswith("HAM10000_metadata"))
    pd.read_csv(meta_src).to_csv(ham / "HAM10000_metadata.csv", index=False)
    print(f"HAM10000: {n} new images, {len(list((ham / 'images').glob('*.jpg')))} total")

    test_zip = a.src / "ISIC2018_Task3_Test_Images.zip"
    gt = a.src / "ISIC2018_Task3_Test_GroundTruth.csv"
    if test_zip.exists() and gt.exists():
        isic = a.out / "isic2018_test"
        n = extract([test_zip], isic / "images", a.short)
        df = pd.read_csv(gt)
        if "dx" in df.columns:  # HAM-style metadata (lesion_id, image_id, dx, ...)
            df = df.rename(columns={"image_id": "image", "dx": "label", "lesion_id": "patient_id"})
        else:  # one-hot challenge format (image, MEL, NV, ...)
            df["label"] = df[[c.upper() for c in CLASSES]].values.argmax(1)
            df["label"] = df["label"].map(dict(enumerate(CLASSES)))
        df["image"] = df["image"].astype(str) + ".jpg"
        keep = ["image", "label"] + [c for c in ("patient_id",) if c in df.columns]
        df[keep].to_csv(isic / "labels.csv", index=False)
        print(f"ISIC 2018 test: {n} new images, labels {df['label'].value_counts().to_dict()}")


if __name__ == "__main__":
    main()
