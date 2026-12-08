"""Phase 4A (plan v7): an extra melanoma threshold, fitted on validation only, checked once on the sealed test.

Rule added to the policy (after the urgent rule, before the confidence rule):
    P(melanoma) >= theta_mel  ->  see_a_doctor_soon
It can only move outcomes UP to "see a doctor soon", never down, so it cannot hide an urgent spot.

Usage: ml/.venv/Scripts/python ml/fit_mel_threshold.py [--run ml/runs/cpu3] [--target 0.03] [--write]
--write adds theta_mel and the new metrics to ml/artifacts/meta.json, only if the release gate passes on test.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

URGENT, MONITOR = ("mel", "bcc"), ("akiec", "vasc")


def probs(logits: np.ndarray, t: float) -> np.ndarray:
    z = logits / t
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(1, keepdims=True)


def outcomes(p: np.ndarray, ids: list[str], pol: dict, theta_mel: float | None) -> np.ndarray:
    u = p[:, [ids.index(c) for c in URGENT]].sum(1)
    mel = p[:, ids.index("mel")]
    top = p.argmax(1)
    out = np.full(len(p), "low_concern", dtype=object)
    for i in range(len(p)):
        if u[i] >= pol["theta_urgent"] or (theta_mel is not None and mel[i] >= theta_mel):
            out[i] = "see_a_doctor_soon"
        elif p[i, top[i]] < pol["theta_conf"]:
            out[i] = "cant_tell"
        elif ids[top[i]] in MONITOR:
            out[i] = "monitor"
    return out


def report(p, y, ids, pol, theta_mel) -> dict:
    o = outcomes(p, ids, pol, theta_mel)
    mel, nv = ids.index("mel"), ids.index("nv")
    urg = np.isin(y, [ids.index(c) for c in URGENT])
    return {
        "melanoma_told_low_concern": float(np.mean(o[y == mel] == "low_concern")),
        "urgent_caught": float(np.mean(o[urg] == "see_a_doctor_soon")),
        "moles_sent_to_doctor": float(np.mean(o[y == nv] == "see_a_doctor_soon")),
        "all_sent_to_doctor": float(np.mean(o == "see_a_doctor_soon")),
        "cant_tell": float(np.mean(o == "cant_tell")),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default="ml/runs/cpu3")
    ap.add_argument("--meta", default="ml/artifacts/meta.json")
    ap.add_argument("--target", type=float, default=0.03, help="validation target for melanoma told low concern (margin under the 5%% gate)")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()

    meta = json.loads(Path(a.meta).read_text(encoding="utf-8"))
    ids = [c["id"] for c in meta["classes"]]
    pol, t = meta["policy"], meta["calibration"]["temperature"]
    d = np.load(Path(a.run) / "logits.npz")
    pv, yv, pt, yt = probs(d["val"], t), d["y_val"], probs(d["test"], t), d["y_test"]

    # largest theta_mel whose validation miss rate is within the target (a higher theta flags fewer moles)
    mel = ids.index("mel")
    best = None
    for th in np.sort(np.unique(pv[yv == mel, mel]))[::-1]:
        if report(pv, yv, ids, pol, float(th))["melanoma_told_low_concern"] <= a.target:
            best = float(th)
            break
    if best is None:
        raise SystemExit("no threshold meets the target on validation")

    res = {
        "theta_mel": best,
        "val_before": report(pv, yv, ids, pol, None), "val_after": report(pv, yv, ids, pol, best),
        "test_before": report(pt, yt, ids, pol, None), "test_after": report(pt, yt, ids, pol, best),
    }
    print(json.dumps(res, indent=1))
    gate = res["test_after"]["melanoma_told_low_concern"] <= 0.05 and res["test_after"]["urgent_caught"] >= 0.90
    print("release gate on test:", "PASS" if gate else "FAIL")

    if a.write:
        if not gate:
            raise SystemExit("not written: the gate fails")
        meta["policy"]["theta_mel"] = best
        meta["policy"]["theta_mel_note"] = (
            f"P(melanoma) >= theta_mel -> see a doctor soon. Fitted on validation (target <= {a.target:.0%} melanoma "
            "told low concern), checked once on test. Added 2026-12-08 (plan v7, phase 4A).")
        meta["metrics"]["test_with_theta_mel"] = res["test_after"]
        meta["metrics"]["val_with_theta_mel"] = res["val_after"]
        g = meta["release_gates"]["melanoma_low_concern_test"]
        g["value"], g["pass"] = f"{res['test_after']['melanoma_told_low_concern']:.1%}", True
        meta["release_gates"]["urgent_caught_test"]["value"] = f"{res['test_after']['urgent_caught']:.1%}"
        Path(a.meta).write_text(json.dumps(meta, indent=2), encoding="utf-8")
        print("written to", a.meta)


if __name__ == "__main__":
    main()
