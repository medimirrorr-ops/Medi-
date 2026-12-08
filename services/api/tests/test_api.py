import io
import json
import os

import numpy as np
import pytest
from PIL import Image




from fastapi.testclient import TestClient  # noqa: E402

from app.inference import find_model_dir  # noqa: E402
from app.main import app, engine  # noqa: E402
from app.policy import Escalation, decide  # noqa: E402

MODEL_DIR = find_model_dir()
needs_model = pytest.mark.skipif(MODEL_DIR is None, reason="no model artifacts")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        phone = "9600000001"
        r = c.post("/v1/auth/signup", json={"role": "patient", "phone": phone, "email": "scan@test.in", "password": "secret-pass-1",
                                            "name": "Scan Tester", "consent": True})
        assert r.status_code == 201, r.text
        yield c
    engine.dispose()
    if os.path.exists("test_medimirror.db"):
        os.remove("test_medimirror.db")


def png_bytes(img: Image.Image) -> bytes:
    b = io.BytesIO()
    img.save(b, format="PNG")
    return b.getvalue()


META = {
    "classes": [
        {"id": "mel", "group": "urgent"}, {"id": "nv", "group": "low_concern"}, {"id": "bcc", "group": "urgent"},
        {"id": "akiec", "group": "monitor"}, {"id": "bkl", "group": "low_concern"}, {"id": "df", "group": "low_concern"},
        {"id": "vasc", "group": "monitor"},
    ],
    "calibration": {"temperature": 1.0},
    "policy": {"theta_urgent": 0.2, "theta_conf": 0.4},
}
L = lambda *p: np.log(np.array(p))  # noqa: E731


def test_policy_rules_match_core():
    assert decide(L(0.9, .02, .02, .02, .02, .01, .01), META, False).outcome == "cant_tell"
    assert decide(L(0.1, 0.7, 0.1, .025, .025, .025, .025), META, True).outcome == "see_a_doctor_soon"
    assert decide(L(.05, .3, .05, .2, .2, .1, .1), META, True).outcome == "cant_tell"
    assert decide(L(.05, .1, .05, .6, .1, .05, .05), META, True).outcome == "monitor"
    low = L(.05, .8, .05, .025, .025, .025, .025)
    assert decide(low, META, True).outcome == "low_concern"
    for esc in (Escalation(bleeding=True), Escalation(changed=True), Escalation(growth_mm=1.2)):
        r = decide(low, META, True, esc)
        assert r.outcome == "see_a_doctor_soon" and r.escalated
    assert decide(low, META, True, Escalation(growth_mm=0.3)).outcome == "low_concern"


def test_theta_mel_only_raises_the_outcome():  # mirrors packages/core/test/policy.test.ts
    logits = L(.12, .8, .01, .02, .03, .01, .01)
    assert decide(logits, META, True).outcome == "low_concern"
    with_mel = {**META, "policy": {**META["policy"], "theta_mel": 0.1}}
    r = decide(logits, with_mel, True)
    assert r.outcome == "see_a_doctor_soon" and r.reason == "urgent"
    assert decide(L(.05, .87, .01, .02, .03, .01, .01), with_mel, True).outcome == "low_concern"


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


@needs_model
def test_predict_requires_login():
    with TestClient(app) as anon:
        r = anon.post("/v1/predict", files={"file": ("a.png", png_bytes(Image.new("RGB", (64, 64))), "image/png")}, data={"consent": "true"})
        assert r.status_code == 401


def test_predict_requires_consent(client):
    img = Image.new("RGB", (300, 300), (200, 150, 120))
    r = client.post("/v1/predict", files={"file": ("a.png", png_bytes(img), "image/png")})
    assert r.status_code == 403


def test_predict_rejects_non_image(client):
    r = client.post("/v1/predict", files={"file": ("a.txt", b"hello", "text/plain")}, data={"consent": "true"})
    assert r.status_code in (400, 503)


@needs_model
def test_flat_image_fails_quality_gate(client):
    img = Image.new("RGB", (400, 400), (200, 150, 120))
    r = client.post("/v1/predict", files={"file": ("a.png", png_bytes(img), "image/png")}, data={"consent": "true"})
    assert r.status_code == 200
    body = r.json()
    assert body["outcome"] == "cant_tell" and body["reason"] == "quality" and not body["quality"]["focus_ok"]


@needs_model
def test_golden_parity_with_python_training_pipeline(client):
    """API (onnxruntime + PIL) reproduces the training pipeline's logits and outcomes."""
    from app.inference import Model

    model = Model(MODEL_DIR)
    golden = json.loads((MODEL_DIR / "golden" / "golden.json").read_text())
    for item in golden["items"]:
        rgb = np.asarray(Image.open(MODEL_DIR / "golden" / item["file"]).convert("RGB"))
        logits, _ = model.run(rgb)
        assert np.abs(logits - np.array(item["logits"])).max() < golden["tolerance"], item["file"]
        assert decide(logits, model.meta, True).outcome == item["outcome"], item["file"]


def test_feedback_roundtrip(client):
    r = client.post("/v1/feedback", json={"scan_id": "scan_x", "helpful": True, "outcome": "monitor"})
    assert r.status_code == 201
    s = client.get("/v1/feedback/summary").json()
    assert any(x["outcome"] == "monitor" and x["helpful"] and x["count"] >= 1 for x in s)
