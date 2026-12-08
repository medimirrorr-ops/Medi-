"""MediMirror API v4: care network (patients, doctors, medical shops, delivery partners), optional cloud
inference (per-scan consent) and feedback.

Privacy rules: images are processed in memory and never stored, logged or returned.
No fake outputs: if the model is not installed, /v1/predict returns 503.
Run: uvicorn app.main:app --port 8000   (from services/api)
"""
from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager
from dataclasses import asdict
from datetime import datetime, timezone

import numpy as np
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, DateTime, String, func, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import models as _models  # noqa: F401  (registers the care-network tables)
from .common import rate_limit
from .config import settings
from .db import Base, engine, get_db as db
from .inference import Model, ModelUnavailable, assess_quality, find_model_dir, load_image, square
from .policy import Escalation, decide, gradcam
from .routes_admin import router as admin_router
from .routes_assistant import router as assistant_router
from .routes_auth import router as auth_router
from .routes_care import router as care_router
from .routes_site import router as site_router
from .routes_supply import router as supply_router
from .security import current_user

log = logging.getLogger("medimirror")
MAX_BYTES = 8 * 1024 * 1024
DISCLAIMER = "Pre-screening aid only. Not a diagnosis. Confirm with a doctor."


# ── Feedback table (no images, no predictions) ─────────────────────────────
class Feedback(Base):
    __tablename__ = "feedback"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    scan_id: Mapped[str] = mapped_column(String(64), index=True)
    helpful: Mapped[bool] = mapped_column(Boolean)
    outcome: Mapped[str | None] = mapped_column(String(32), nullable=True)
    model_version: Mapped[str | None] = mapped_column(String(80), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


# ── App state ──────────────────────────────────────────────────────────────
state: dict = {"model": None, "model_error": None}


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not settings.production:  # production schema is managed by Alembic (alembic upgrade head)
        Base.metadata.create_all(engine)
    d = find_model_dir()
    if d is None:
        state["model_error"] = "model not installed"
    else:
        try:
            state["model"] = Model(d)
        except (ModelUnavailable, Exception) as e:  # noqa: BLE001
            state["model_error"] = str(e)
    yield


app = FastAPI(
    title="MediMirror API",
    version="4.1.0",
    lifespan=lifespan,
    docs_url=None if settings.production else "/docs",
    redoc_url=None,
    openapi_url=None if settings.production else "/openapi.json",
)
TRUSTED_ORIGINS = {o.rstrip("/") for o in [*settings.allowed_origins, settings.site_url]}
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@app.middleware("http")
async def guard(request: Request, call_next):
    # CSRF defence in depth (the session cookie is also SameSite=Lax): a browser always sends Origin on cross-site
    # unsafe requests, so refuse any that do not come from our own site. Clients without Origin (apps, curl) pass.
    origin = request.headers.get("origin")
    if request.method in UNSAFE and origin and origin.rstrip("/") not in TRUSTED_ORIGINS:
        return JSONResponse({"detail": "Request from an unknown site was refused."}, status_code=403)
    resp = await call_next(request)
    h = resp.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "no-referrer")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    h.setdefault("Cross-Origin-Resource-Policy", "same-origin")
    if request.url.path.startswith("/v1"):
        h.setdefault("Cache-Control", "no-store")
    if settings.cookie_secure:
        h.setdefault("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
    return resp


# The web app calls the API through its own /api proxy (same origin, cookie session). CORS is only for other clients.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    allow_credentials=True,
)
app.include_router(auth_router)
app.include_router(care_router)
app.include_router(supply_router)
app.include_router(admin_router)
app.include_router(assistant_router)
app.include_router(site_router)


def get_model() -> Model:
    m = state["model"]
    if m is None:
        raise HTTPException(503, f"Analysis unavailable: {state['model_error']}")
    return m


# ── Schemas ────────────────────────────────────────────────────────────────
class QualityOut(BaseModel):
    passed: bool
    brightness: float
    focus: float
    glare: float
    lighting_ok: bool
    focus_ok: bool
    glare_ok: bool


class PredictOut(BaseModel):
    outcome: str
    reason: str
    escalated: bool
    top_class: str
    top_probability: float
    urgent_score: float
    probabilities: dict[str, float]
    quality: QualityOut
    gradcam: list[float] | None
    gradcam_size: int | None
    model_version: str
    smoke_model: bool
    disclaimer: str = DISCLAIMER


class FeedbackIn(BaseModel):
    scan_id: str = Field(min_length=1, max_length=64)
    helpful: bool
    outcome: str | None = Field(default=None, max_length=32)
    model_version: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=500)


# ── Routes ─────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    m = state["model"]
    return {"status": "ok", "model_loaded": m is not None, "model_version": m.version if m else None}


@app.get("/v1/legal")
def legal():
    """Contact details the privacy and grievance pages show (IT Rules 2021, DPDP Act 2023)."""
    from .models import CONSENT_VERSION

    return {"grievance_officer": {"name": settings.grievance_name, "email": settings.grievance_email},
            "consent_version": CONSENT_VERSION, "scan_retention_days": settings.scan_retention_days,
            "assistant_ai": bool(settings.anthropic_api_key), "support_email": settings.support_email or settings.grievance_email}


@app.get("/v1/model")
def model_info(model: Model = Depends(get_model)):
    meta = model.meta
    keep = ("name", "version", "classes", "input", "calibration", "policy", "intended_use", "limitations", "smoke_test_only")
    out = {k: meta[k] for k in keep if k in meta}
    out["gradcam_passed"] = bool(meta.get("gradcam", {}).get("passed"))
    out["release_gates"] = meta.get("release_gates")
    return out


@app.post("/v1/predict", response_model=PredictOut, dependencies=[Depends(rate_limit)])
async def predict(
    file: UploadFile = File(...),
    consent: bool = Form(False),
    bleeding: bool = Form(False),
    changed: bool = Form(False),
    growth_mm: float | None = Form(None),
    model: Model = Depends(get_model),
    _user=Depends(current_user),  # the skin check is for logged-in users; the photo is still never stored here
):
    if not consent:
        raise HTTPException(403, "Per-scan consent is required for cloud analysis.")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image is larger than 8 MB.")
    try:
        img = load_image(data)
    except ValueError:
        raise HTTPException(400, "File must be a JPEG or PNG image.")
    finally:
        del data

    quality = assess_quality(img)
    rgb = np.asarray(square(img, model.size), dtype=np.uint8)
    logits, cam = model.run(rgb)
    res = decide(logits, model.meta, quality.passed, Escalation(bleeding=bleeding, changed=changed, growth_mm=growth_mm))
    top_idx = [c["id"] for c in model.meta["classes"]].index(res.top_class)
    heat = gradcam(cam, top_idx, model.meta) if cam is not None else None
    return PredictOut(
        outcome=res.outcome,
        reason=res.reason,
        escalated=res.escalated,
        top_class=res.top_class,
        top_probability=res.top_probability,
        urgent_score=res.urgent_score,
        probabilities=res.probabilities,
        quality=QualityOut(**asdict(quality)),
        gradcam=heat,
        gradcam_size=int(cam.shape[2]) if heat is not None else None,
        model_version=model.version,
        smoke_model=bool(model.meta.get("smoke_test_only")),
    )


@app.post("/v1/feedback", status_code=201, dependencies=[Depends(rate_limit)])
def feedback(body: FeedbackIn, s: Session = Depends(db)):
    fb = Feedback(id=uuid.uuid4().hex, **body.model_dump())
    s.add(fb)
    s.commit()
    return {"status": "recorded", "id": fb.id}


@app.get("/v1/feedback/summary")
def feedback_summary(s: Session = Depends(db)):
    rows = s.execute(select(Feedback.outcome, Feedback.helpful, func.count()).group_by(Feedback.outcome, Feedback.helpful)).all()
    return [{"outcome": o, "helpful": h, "count": n} for o, h, n in rows]
