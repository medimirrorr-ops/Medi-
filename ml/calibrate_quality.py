"""Calibrate the photo-quality gate on real phone photos (Phase 5).

The thresholds in apps/web/src/lib/image.ts and services/api/app/inference.py (QUALITY) are provisional.
Collect real phone photos of skin (with consent), sort them by eye into two folders, then run:

    python calibrate_quality.py --good photos/good --bad photos/bad

  photos/good/  sharp, evenly lit photos a dermatologist could read
  photos/bad/   blurry, too dark, overexposed or glare-washed photos

For each measure it picks the threshold that keeps at least --keep (default 95%) of good photos passing,
then reports how many bad photos that rejects. It prints the values to paste into both files; it never
edits them itself, so a person reviews the change. Aim for 100+ photos per folder from several phones
and skin tones (Fitzpatrick I-VI).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "api"))
from app.inference import QUALITY, assess_quality  # noqa: E402

EXT = {".jpg", ".jpeg", ".png", ".webp"}


def measure(folder: Path) -> np.ndarray:
    rows = []
    for p in sorted(folder.rglob("*")):
        if p.suffix.lower() in EXT:
            q = assess_quality(Image.open(p).convert("RGB"))
            rows.append((q.brightness, q.focus, q.glare))
    if not rows:
        sys.exit(f"no images in {folder}")
    return np.array(rows, dtype=float)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--good", type=Path, required=True)
    ap.add_argument("--bad", type=Path, required=True)
    ap.add_argument("--keep", type=float, default=0.95, help="share of good photos that must pass each check")
    a = ap.parse_args(argv)

    good, bad = measure(a.good), measure(a.bad)
    tail = (1 - a.keep) / 2  # brightness has two sides
    new = {
        "min_brightness": float(np.floor(np.quantile(good[:, 0], tail))),
        "max_brightness": float(np.ceil(np.quantile(good[:, 0], 1 - tail))),
        "min_focus": float(np.floor(np.quantile(good[:, 1], 1 - a.keep) * 10) / 10),
        "max_glare": float(np.ceil(np.quantile(good[:, 2], a.keep) * 1000) / 1000),
    }

    def passes(m, q):
        return (m[:, 0] >= q["min_brightness"]) & (m[:, 0] <= q["max_brightness"]) & (m[:, 1] >= q["min_focus"]) & (m[:, 2] <= q["max_glare"])

    report = {
        "n_good": len(good),
        "n_bad": len(bad),
        "current": {**QUALITY, "good_pass": float(passes(good, QUALITY).mean()), "bad_rejected": float((~passes(bad, QUALITY)).mean())},
        "suggested": {**new, "good_pass": float(passes(good, new).mean()), "bad_rejected": float((~passes(bad, new)).mean())},
    }
    print(json.dumps(report, indent=2))
    if len(good) < 100 or len(bad) < 100:
        print("\nWARNING: fewer than 100 photos in a folder; treat the suggestion as rough.")
    print("\nPaste into services/api/app/inference.py:")
    print(f"QUALITY = {{\"min_brightness\": {new['min_brightness']:g}, \"max_brightness\": {new['max_brightness']:g}, "
          f"\"min_focus\": {new['min_focus']:g}, \"max_glare\": {new['max_glare']:g}}}")
    print("and the same numbers into the thresholds in apps/web/src/lib/image.ts, then re-run both test suites.")
    return report


if __name__ == "__main__":
    main()
