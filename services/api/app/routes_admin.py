"""Admin: verify doctors, medical shops and delivery partners; see the network's health and the audit log.

Admin accounts cannot sign up; they are created with `python -m app.cli create-admin <phone> "<name>"`.
"""
from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .common import iso, notify, utcnow
from .db import get_db
from .models import Appointment, AuditLog, Delivery, Order, Prescription, User
from .security import audit, role

router = APIRouter(prefix="/v1/admin", tags=["admin"])
admin = role("admin")

# What a reviewer must check, per role (shown next to each application).
CHECKS = {
    "doctor": "Look up the registration number in the NMC Indian Medical Register (nmc.org.in) or the State Medical Council; the name must match.",
    "shop": "Check the drug licence (Form 20/21) with the State Drugs Control Department; the shop name and address must match.",
    "partner": "Check a government photo ID in person or on a video call; the last 4 digits must match.",
}


def applicant_out(u: User) -> dict:
    out = {"id": u.id, "role": u.role, "name": u.name, "phone": u.phone, "pincode": u.pincode, "address": u.address,
           "created_at": iso(u.created_at), "verified": u.verified, "active": u.active, "verify_note": u.verify_note or "",
           "check": CHECKS.get(u.role, "")}
    if u.doctor:
        out["details"] = {k: getattr(u.doctor, k) for k in ("registration_no", "qualification", "specialty", "facility", "facility_type", "city")}
    elif u.shop:
        out["details"] = {k: getattr(u.shop, k) for k in ("shop_name", "license_no", "hours")}
    elif u.partner:
        out["details"] = {k: getattr(u.partner, k) for k in ("vehicle", "id_proof_last4", "service_km")}
    return out


@router.get("/stats")
def stats(_: User = Depends(admin), db: Session = Depends(get_db)):
    def count(stmt):
        return db.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    week = utcnow() - timedelta(days=7)
    by_role = dict(db.execute(select(User.role, func.count()).where(User.active).group_by(User.role)).all())
    return {
        "users": by_role,
        "pending": count(select(User.id).where(User.active, ~User.verified, User.role.in_(("doctor", "shop", "partner")))),
        "appointments_week": count(select(Appointment.id).where(Appointment.created_at >= week)),
        "prescriptions_week": count(select(Prescription.id).where(Prescription.created_at >= week)),
        "orders_week": count(select(Order.id).where(Order.created_at >= week)),
        "deliveries_done": count(select(Delivery.id).where(Delivery.status == "delivered")),
        "orders_open": count(select(Order.id).where(Order.status.in_(("placed", "ready", "out_for_delivery")))),
    }


@router.get("/applicants")
def applicants(status: str = Query("pending", pattern="^(pending|verified|all)$"), _: User = Depends(admin), db: Session = Depends(get_db)):
    stmt = select(User).where(User.active, User.role.in_(("doctor", "shop", "partner")))
    if status == "pending":
        stmt = stmt.where(~User.verified)
    elif status == "verified":
        stmt = stmt.where(User.verified)
    return [applicant_out(u) for u in db.scalars(stmt.order_by(User.created_at)).all()]


class DecisionIn(BaseModel):
    approve: bool
    note: str = Field(default="", max_length=300)


@router.post("/users/{user_id}/verify")
def decide(user_id: str, body: DecisionIn, me: User = Depends(admin), db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if not u or u.role not in ("doctor", "shop", "partner"):
        raise HTTPException(404, "Applicant not found.")
    if not body.approve and not body.note.strip():
        raise HTTPException(422, "Say why, so the applicant can fix it.")
    u.verified, u.verify_note = body.approve, ("" if body.approve else body.note.strip())
    notify(db, u.id, "account_verified" if body.approve else "account_rejected", "/profile", note=u.verify_note)
    audit(db, me, "verify" if body.approve else "reject", "user", u.id)
    db.commit()
    return applicant_out(u)


@router.post("/users/{user_id}/suspend")
def suspend(user_id: str, me: User = Depends(admin), db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if not u or u.role == "admin":
        raise HTTPException(404, "User not found.")
    u.active = False
    u.token_version = (u.token_version or 0) + 1
    audit(db, me, "suspend", "user", u.id)
    db.commit()
    return {"ok": True}


@router.get("/audit")
def audit_log(limit: int = Query(100, ge=1, le=500), _: User = Depends(admin), db: Session = Depends(get_db)):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)).all()
    names = dict(db.execute(select(User.id, User.name).where(User.id.in_({r.actor_id for r in rows if r.actor_id}))).all())
    return [{"at": iso(r.at), "actor": names.get(r.actor_id, "system") if r.actor_id else "system", "action": r.action,
             "entity": r.entity, "entity_id": r.entity_id} for r in rows]
