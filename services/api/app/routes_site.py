"""Public website data: live counters for the home page, and the Support page's tickets (answered by admins)."""
from __future__ import annotations

import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .common import iso, notify, strict_rate_limit, utcnow
from .db import get_db
from .models import Appointment, Delivery, SupportTicket, User
from .security import audit, optional_user, role

router = APIRouter(prefix="/v1", tags=["site"])
_stats: tuple[float, dict] | None = None
STATS_TTL = 300  # seconds

Category = Literal["account", "booking", "medicines", "delivery", "skin_check", "privacy", "grievance", "other"]


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    """Real counts only (cached for 5 minutes). Demo accounts are not counted."""
    global _stats
    if _stats and time.monotonic() - _stats[0] < STATS_TTL:
        return _stats[1]
    real = User.name.not_like("DEMO %")
    count = lambda role_: db.scalar(select(func.count()).select_from(User).where(User.role == role_, User.verified.is_(True), User.active.is_(True), real)) or 0
    out = {
        "doctors": count("doctor"), "shops": count("shop"), "partners": count("partner"),
        "patients": db.scalar(select(func.count()).select_from(User).where(User.role == "patient", User.active.is_(True), real)) or 0,
        "consultations": db.scalar(select(func.count()).select_from(Appointment).where(Appointment.status == "completed")) or 0,
        "deliveries": db.scalar(select(func.count()).select_from(Delivery).where(Delivery.status == "delivered")) or 0,
        "updated_at": iso(utcnow()),
    }
    _stats = (time.monotonic(), out)
    return out


class TicketIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    contact: str = Field(min_length=5, max_length=120)  # phone or email
    category: Category = "other"
    message: str = Field(min_length=10, max_length=3000)


class ReplyIn(BaseModel):
    reply: str = Field(default="", max_length=3000)
    status: Literal["open", "answered", "closed"] = "answered"


def ticket_out(t: SupportTicket) -> dict:
    return {"id": t.id, "name": t.name, "contact": t.contact, "category": t.category, "message": t.message, "status": t.status,
            "reply": t.reply, "created_at": iso(t.created_at), "updated_at": iso(t.updated_at) if t.updated_at else None}


@router.post("/support", status_code=201, dependencies=[Depends(strict_rate_limit)])
def create_ticket(body: TicketIn, u: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    t = SupportTicket(user_id=u.id if u else None, name=body.name.strip(), contact=body.contact.strip(), category=body.category,
                      message=body.message.strip())
    db.add(t)
    db.flush()
    for admin in db.scalars(select(User).where(User.role == "admin", User.active.is_(True))).all():
        notify(db, admin.id, "support_ticket", "/admin/support", category=body.category)
    db.commit()
    return {"id": t.id, "status": t.status, "created_at": iso(t.created_at)}


@router.get("/support/mine")
def my_tickets(u: User = Depends(role("patient", "doctor", "shop", "partner")), db: Session = Depends(get_db)):
    rows = db.scalars(select(SupportTicket).where(SupportTicket.user_id == u.id).order_by(SupportTicket.created_at.desc()).limit(50)).all()
    return [ticket_out(t) for t in rows]


@router.get("/admin/support")
def list_tickets(status: Literal["open", "answered", "closed", "all"] = Query("open"), _: User = Depends(role("admin")), db: Session = Depends(get_db)):
    q = select(SupportTicket).order_by(SupportTicket.created_at.desc()).limit(200)
    if status != "all":
        q = q.where(SupportTicket.status == status)
    return [ticket_out(t) for t in db.scalars(q).all()]


@router.post("/admin/support/{ticket_id}")
def answer_ticket(ticket_id: str, body: ReplyIn, admin: User = Depends(role("admin")), db: Session = Depends(get_db)):
    t = db.get(SupportTicket, ticket_id)
    if not t:
        raise HTTPException(404, "Ticket not found.")
    t.reply, t.status, t.updated_at = body.reply.strip(), body.status, utcnow()
    if t.user_id and body.reply.strip():
        notify(db, t.user_id, "support_reply", "/help")
    audit(db, admin, "support_" + body.status, "ticket", t.id)
    db.commit()
    return ticket_out(t)
