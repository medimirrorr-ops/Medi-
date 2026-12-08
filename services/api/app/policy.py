"""Decision policy. Must stay identical to packages/core/src/policy.ts (checked by the golden tests)."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

GROWTH_ESCALATION_MM = 1.0


@dataclass
class Escalation:
    bleeding: bool = False
    changed: bool = False
    growth_mm: float | None = None


@dataclass
class PolicyResult:
    outcome: str
    probabilities: dict[str, float]
    top_class: str
    top_probability: float
    urgent_score: float
    escalated: bool
    reason: str


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    if not temperature > 0:
        raise ValueError("temperature must be > 0")
    z = np.asarray(logits, dtype=np.float64) / temperature
    z = z - z.max()
    e = np.exp(z)
    return e / e.sum()


def decide(logits, meta: dict, quality_passed: bool, escalation: Escalation | None = None) -> PolicyResult:
    classes = meta["classes"]
    if len(logits) != len(classes):
        raise ValueError(f"expected {len(classes)} logits, got {len(logits)}")
    p = softmax(np.asarray(logits), meta["calibration"]["temperature"])
    probs = {c["id"]: float(p[i]) for i, c in enumerate(classes)}
    top = int(np.argmax(p))
    urgent = float(sum(p[i] for i, c in enumerate(classes) if c["group"] == "urgent"))
    pol = meta["policy"]
    # optional melanoma rule (plan v7, 4A): P(melanoma) alone can also send to a doctor soon
    ids = [c["id"] for c in classes]
    mel_hit = pol.get("theta_mel") is not None and "mel" in ids and p[ids.index("mel")] >= pol["theta_mel"]

    if not quality_passed:
        outcome, reason = "cant_tell", "quality"
    elif urgent >= pol["theta_urgent"] or mel_hit:
        outcome, reason = "see_a_doctor_soon", "urgent"
    elif p[top] < pol["theta_conf"]:
        outcome, reason = "cant_tell", "low_confidence"
    elif classes[top]["group"] == "monitor":
        outcome, reason = "monitor", "monitor"
    else:
        outcome, reason = "low_concern", "low_concern"

    esc = escalation
    should = bool(esc) and (esc.bleeding or esc.changed or (esc.growth_mm or 0) >= GROWTH_ESCALATION_MM)
    escalated = should and outcome != "see_a_doctor_soon"
    if escalated:
        outcome, reason = "see_a_doctor_soon", "escalation"
    return PolicyResult(outcome, probs, classes[top]["id"], float(p[top]), urgent, escalated, reason)


def gradcam(cam: np.ndarray, class_index: int, meta: dict) -> list[float] | None:
    """cam: [1, C, h, w]. Returns the normalised map for one class, or None if not allowed."""
    if not meta.get("gradcam", {}).get("passed"):
        return None
    m = np.maximum(cam[0, class_index], 0)
    if m.max() <= 0:
        return None
    return (m / m.max()).astype(float).ravel().round(4).tolist()
