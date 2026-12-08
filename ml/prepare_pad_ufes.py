"""PAD-UFES-20 (smartphone photos of skin lesions, CC BY 4.0) -> ml/data/pad_ufes/.

Source: Pacheco et al., "PAD-UFES-20: a skin lesion dataset composed of patient data and clinical images collected
from smartphones", Data in Brief 2020 (https://data.mendeley.com/datasets/zr7vgbcyr2/1). Read here from the
Hugging Face copy `chehablab/PAD-UFES-20` (parquet shards, same images and metadata).

Images are resized so the longer side is at most 600 px (the model uses 224 px), which keeps the folder small.
Diagnoses map onto the HAM10000 classes the app uses:
  MEL -> mel, NEV -> nv, BCC -> bcc, ACK -> akiec, SCC -> akiec (HAM's "akiec" covers actinic keratosis and
  intraepithelial carcinoma / Bowen's), SEK -> bkl.
PAD-UFES-20 has no dermatofibroma or vascular lesions.

  ml/.venv/Scripts/python ml/prepare_pad_ufes.py <folder with train-*.parquet>
"""
from __future__ import annotations

import io
import sys
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq
from PIL import Image, ImageOps

MAP = {"MEL": "mel", "NEV": "nv", "BCC": "bcc", "ACK": "akiec", "SCC": "akiec", "SEK": "bkl"}
KEEP = ["image_id", "patient_id", "lesion_id", "diagnostic", "fitspatrick", "region", "biopsed", "age", "gender"]
OUT = Path(__file__).parent / "data" / "pad_ufes"


def main(src: Path) -> None:
    (OUT / "images").mkdir(parents=True, exist_ok=True)
    rows = []
    for shard in sorted(src.glob("train-*.parquet")):
        pf = pq.ParquetFile(shard)
        for batch in pf.iter_batches(batch_size=32, columns=KEEP + ["image"]):
            for r in batch.to_pylist():
                stem = Path(r["image_id"]).stem
                dest = OUT / "images" / f"{stem}.jpg"
                if not dest.exists():
                    img = ImageOps.exif_transpose(Image.open(io.BytesIO(r["image"]["bytes"]))).convert("RGB")
                    img.thumbnail((600, 600), Image.LANCZOS)
                    img.save(dest, "JPEG", quality=92)
                rows.append({k: r[k] for k in KEEP} | {"image": f"images/{stem}.jpg", "dx": MAP[r["diagnostic"]]})
        print(shard.name, len(rows), flush=True)
    df = pd.DataFrame(rows).drop_duplicates("image")
    df.to_csv(OUT / "metadata.csv", index=False)
    print(df.dx.value_counts().to_string())
    print("patients:", df.patient_id.nunique(), "images:", len(df))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
