"""Medical shops answer prescriptions; patients order (pickup or delivery); delivery partners take jobs."""
from __future__ import annotations

from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .common import area_of, first_name, iso, notify, utcnow
from .db import get_db
from .geo import delivery_fee, has_location, haversine_km
from .models import Delivery, Notification, Order, PartnerProfile, PharmacyRequest, Prescription, User
from .security import audit, current_user, role

router = APIRouter(prefix="/v1", tags=["supply"])
MAX_ACTIVE_JOBS = 2


# ── shop: incoming prescriptions ───────────────────────────────────────────
def request_out(q: PharmacyRequest) -> dict:
    rx = q.prescription
    return {
        "id": q.id, "status": q.status, "distance_km": q.distance_km, "created_at": iso(q.created_at), "responded_at": iso(q.responded_at),
        "total_price": q.total_price, "note": q.note, "available": q.available,
        # Least data: medicines only. No diagnosis, no doctor's notes, no phone or address until the patient chooses this shop.
        "patient": first_name(rx.appointment.patient_name), "area": area_of(db_user(rx.patient_id, q)),
        "doctor": rx.appointment.doctor.name, "rx_created_at": iso(rx.created_at),
        "items": [{k: getattr(i, k) for k in ("id", "name", "strength", "form", "dose", "days", "quantity", "restricted")} for i in rx.items],
    }


def db_user(user_id: str, obj) -> User | None:
    from sqlalchemy.orm import object_session

    return object_session(obj).get(User, user_id)


@router.get("/shop/requests")
def shop_requests(status: Literal["open", "answered", "all"] = "open", u: User = Depends(role("shop")), db: Session = Depends(get_db)):
    stmt = select(PharmacyRequest).where(PharmacyRequest.shop_id == u.id)
    if status == "open":
        stmt = stmt.where(PharmacyRequest.status == "pending")
    elif status == "answered":
        stmt = stmt.where(PharmacyRequest.status.in_(("responded", "chosen", "declined", "closed")))
    return [request_out(q) for q in db.scalars(stmt.order_by(PharmacyRequest.created_at.desc())).all()]


def load_request(db: Session, req_id: str, u: User) -> PharmacyRequest:
    q = db.get(PharmacyRequest, req_id)
    if not q or q.shop_id != u.id:
        raise HTTPException(404, "Request not found.")
    return q


@router.get("/shop/requests/{req_id}")
def shop_request(req_id: str, u: User = Depends(role("shop")), db: Session = Depends(get_db)):
    return request_out(load_request(db, req_id, u))


class RespondIn(BaseModel):
    available: dict[str, bool]
    total_price: int | None = Field(default=None, ge=0, le=1_000_000)
    note: str = Field(default="", max_length=300)


@router.post("/shop/requests/{req_id}/respond")
def respond(req_id: str, body: RespondIn, u: User = Depends(role("shop", verified=True)), db: Session = Depends(get_db)):
    q = load_request(db, req_id, u)
    if q.status not in ("pending", "responded"):
        raise HTTPException(409, "This request is closed.")
    ids = {i.id for i in q.prescription.items}
    if set(body.available) - ids:
        raise HTTPException(422, "Unknown medicine in the answer.")
    q.available = {i: bool(body.available.get(i, False)) for i in ids}
    q.total_price, q.note, q.status, q.responded_at = body.total_price, body.note, "responded", utcnow()
    have = sum(q.available.values())
    notify(db, q.prescription.patient_id, "rx_offer", f"/patient/prescriptions/{q.prescription_id}",
           shop_name=u.shop.shop_name, available=have, total=len(ids), price=body.total_price, distance_km=q.distance_km)
    audit(db, u, "respond", "pharmacy_request", q.id)
    db.commit()
    return request_out(q)


@router.post("/shop/requests/{req_id}/decline")
def decline(req_id: str, u: User = Depends(role("shop")), db: Session = Depends(get_db)):
    q = load_request(db, req_id, u)
    if q.status not in ("pending", "responded"):
        raise HTTPException(409, "This request is closed.")
    q.status = "declined"
    db.commit()
    return request_out(q)


# ── orders ─────────────────────────────────────────────────────────────────
class OrderIn(BaseModel):
    request_id: str
    mode: Literal["pickup", "delivery"]
    address: str = Field(default="", max_length=300)
    payment: Literal["cash", "upi"] = "cash"


def order_out(o: Order, viewer: User) -> dict:
    rx = db_rx(o)
    items = [i for i in rx.items if o.request.available.get(i.id)]
    d = o.delivery
    out = {
        "id": o.id, "mode": o.mode, "status": o.status, "created_at": iso(o.created_at), "completed_at": iso(o.completed_at),
        "medicine_total": o.medicine_total, "delivery_fee": o.delivery_fee, "payment": o.payment, "prescription_id": o.prescription_id,
        "shop": {"name": o.shop.shop.shop_name, "pincode": o.shop.pincode, "lat": o.shop.lat, "lng": o.shop.lng, "address": o.shop.address, "phone": o.shop.phone},
        "items": [{"id": i.id, "name": i.name, "strength": i.strength, "quantity": i.quantity} for i in items] if viewer.role != "partner" else [],
        "item_count": len(items),
        "delivery": None,
    }
    if d:
        partner = db_user(d.partner_id, o) if d.partner_id else None
        out["delivery"] = {"id": d.id, "status": d.status, "fee": d.fee, "distance_km": d.distance_km, "partner": partner.name if partner else None,
                           "partner_phone": partner.phone if partner and viewer.role in ("patient", "shop") else None,
                           "accepted_at": iso(d.accepted_at), "picked_at": iso(d.picked_at), "delivered_at": iso(d.delivered_at)}
    if viewer.id == o.patient_id:
        out["pickup_code"] = o.pickup_code if o.mode == "pickup" else None
        out["delivery_code"] = o.delivery_code if o.mode == "delivery" else None
    if viewer.role == "shop":  # chosen by the patient: the shop may now contact them
        out["patient"] = {"name": o.patient.name, "phone": o.patient.phone, "pincode": o.patient.pincode}
    if viewer.role == "partner" and d and d.partner_id == viewer.id:
        out["pickup_code"] = o.pickup_code
        out["drop"] = {"name": first_name(o.patient.name), "phone": o.patient.phone, "address": o.address, "lat": o.lat, "lng": o.lng, "pincode": o.patient.pincode}
    return out


def db_rx(o: Order) -> Prescription:
    from sqlalchemy.orm import object_session

    return object_session(o).get(Prescription, o.prescription_id)


@router.post("/orders", status_code=201)
def place_order(body: OrderIn, u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    q = db.get(PharmacyRequest, body.request_id)
    if not q or q.prescription.patient_id != u.id:
        raise HTTPException(404, "Offer not found.")
    if q.status != "responded" or not any(q.available.values()):
        raise HTTPException(409, "This shop has not confirmed any medicines.")
    if db.scalar(select(Order.id).where(Order.prescription_id == q.prescription_id, Order.status != "cancelled")):
        raise HTTPException(409, "You already ordered this prescription.")
    rx = q.prescription
    if body.mode == "delivery":
        if any(i.restricted and q.available.get(i.id) for i in rx.items):
            raise HTTPException(409, "Some medicines on this prescription can only be collected in person.")
        if not has_location(u):
            raise HTTPException(409, "Add your location so the delivery partner can find you.")
        if not (body.address or u.address):
            raise HTTPException(422, "Add a delivery address.")
    km = haversine_km(q.shop.lat, q.shop.lng, u.lat, u.lng) if body.mode == "delivery" else 0.0
    o = Order(prescription_id=rx.id, request_id=q.id, patient_id=u.id, shop_id=q.shop_id, mode=body.mode, medicine_total=q.total_price,
              address=body.address or u.address or "", lat=u.lat, lng=u.lng, payment=body.payment,
              delivery_fee=delivery_fee(km) if body.mode == "delivery" else 0)
    if body.mode == "delivery":
        o.delivery = Delivery(distance_km=round(km, 1), fee=o.delivery_fee)
    q.status = "chosen"
    for other in rx.requests:
        if other.id != q.id and other.status in ("pending", "responded"):
            other.status = "closed"
    db.add(o)
    db.flush()
    notify(db, q.shop_id, "order_placed", f"/shop/orders/{o.id}", mode=body.mode, patient=first_name(u.name))
    audit(db, u, "order", "order", o.id)
    db.commit()
    db.refresh(o)
    return order_out(o, u)


def load_order(db: Session, order_id: str, u: User) -> Order:
    o = db.get(Order, order_id)
    partner_id = o.delivery.partner_id if o and o.delivery else None
    if not o or u.id not in (o.patient_id, o.shop_id, partner_id):
        raise HTTPException(404, "Order not found.")
    return o


@router.get("/orders")
def my_orders(u: User = Depends(role("patient", "shop", "partner")), db: Session = Depends(get_db)):
    if u.role == "partner":
        stmt = select(Order).join(Delivery).where(Delivery.partner_id == u.id)
    else:
        stmt = select(Order).where((Order.patient_id if u.role == "patient" else Order.shop_id) == u.id)
    return [order_out(o, u) for o in db.scalars(stmt.order_by(Order.created_at.desc())).all()]


@router.get("/orders/{order_id}")
def get_order(order_id: str, u: User = Depends(current_user), db: Session = Depends(get_db)):
    return order_out(load_order(db, order_id, u), u)


@router.post("/orders/{order_id}/ready")
def order_ready(order_id: str, u: User = Depends(role("shop", verified=True)), db: Session = Depends(get_db)):
    o = load_order(db, order_id, u)
    if o.status != "placed":
        raise HTTPException(409, "Order is not waiting to be packed.")
    o.status = "ready"
    if o.mode == "delivery":
        o.delivery.status = "open"
        partners = db.scalars(select(User).join(PartnerProfile).where(
            User.role == "partner", User.verified, User.active, PartnerProfile.available, User.lat.is_not(None))).all()
        for p in partners:
            if haversine_km(p.lat, p.lng, u.lat, u.lng) <= p.partner.service_km:
                notify(db, p.id, "job_open", "/partner", fee=o.delivery_fee, distance_km=o.delivery.distance_km)
    notify(db, o.patient_id, "order_ready", f"/patient/orders/{o.id}", shop_name=u.shop.shop_name, mode=o.mode)
    db.commit()
    return order_out(o, u)


class CodeIn(BaseModel):
    code: str = Field(pattern=r"^\d{4}$")


@router.post("/orders/{order_id}/handover")
def handover(order_id: str, body: CodeIn, u: User = Depends(role("shop", verified=True)), db: Session = Depends(get_db)):
    """Shop hands the packet over. The person collecting (patient, or partner for delivery) shows the pickup code."""
    o = load_order(db, order_id, u)
    if o.status != "ready":
        raise HTTPException(409, "Mark the order ready first.")
    if o.mode == "delivery" and (not o.delivery or o.delivery.status != "assigned"):
        raise HTTPException(409, "No delivery partner has accepted this order yet.")
    if body.code != o.pickup_code:
        raise HTTPException(400, "Wrong code.")
    if o.mode == "pickup":
        o.status, o.completed_at = "completed", utcnow()
        notify(db, o.patient_id, "order_completed", f"/patient/orders/{o.id}", shop_name=u.shop.shop_name)
    else:
        o.status = "out_for_delivery"
        o.delivery.status, o.delivery.picked_at = "picked_up", utcnow()
        notify(db, o.patient_id, "order_picked", f"/patient/orders/{o.id}", shop_name=u.shop.shop_name)
    audit(db, u, "handover", "order", o.id)
    db.commit()
    return order_out(o, u)


@router.post("/orders/{order_id}/deliver")
def deliver(order_id: str, body: CodeIn, u: User = Depends(role("partner", verified=True)), db: Session = Depends(get_db)):
    o = load_order(db, order_id, u)
    d = o.delivery
    if not d or d.partner_id != u.id or d.status != "picked_up":
        raise HTTPException(409, "Collect the packet from the shop first.")
    if body.code != o.delivery_code:
        raise HTTPException(400, "Wrong code. Ask the patient for the 4-digit delivery code.")
    d.status, d.delivered_at = "delivered", utcnow()
    o.status, o.completed_at = "completed", utcnow()
    notify(db, o.patient_id, "order_delivered", f"/patient/orders/{o.id}", partner=u.name)
    notify(db, o.shop_id, "order_delivered", f"/shop/orders/{o.id}", partner=u.name)
    audit(db, u, "deliver", "order", o.id)
    db.commit()
    return order_out(o, u)


@router.post("/orders/{order_id}/cancel")
def cancel_order(order_id: str, u: User = Depends(role("patient", "shop")), db: Session = Depends(get_db)):
    o = load_order(db, order_id, u)
    if o.status not in ("placed", "ready") or (o.delivery and o.delivery.status in ("picked_up", "delivered")):
        raise HTTPException(409, "This order can no longer be cancelled.")
    o.status = "cancelled"
    if o.delivery:
        if o.delivery.partner_id:
            notify(db, o.delivery.partner_id, "order_cancelled", "/partner")
        o.delivery.status = "cancelled"
    o.request.status = "closed"
    notify(db, o.shop_id if u.id == o.patient_id else o.patient_id, "order_cancelled",
           f"/shop/orders/{o.id}" if u.id == o.patient_id else f"/patient/orders/{o.id}")
    audit(db, u, "cancel", "order", o.id)
    db.commit()
    return order_out(o, u)


# ── delivery partners ──────────────────────────────────────────────────────
def job_out(d: Delivery, partner: User) -> dict:
    o = d.order
    shop = o.shop
    return {
        "id": d.id, "order_id": o.id, "status": d.status, "fee": d.fee, "distance_km": d.distance_km,
        "pickup": {"shop": shop.shop.shop_name, "pincode": shop.pincode, "lat": shop.lat, "lng": shop.lng,
                   "km_from_you": round(haversine_km(partner.lat, partner.lng, shop.lat, shop.lng), 1) if has_location(partner) else None},
        "drop": {"pincode": o.patient.pincode},  # exact address only after accepting
        "items": o.request and sum(1 for v in o.request.available.values() if v),
    }


@router.get("/jobs")
def jobs(u: User = Depends(role("partner")), db: Session = Depends(get_db)):
    mine = db.scalars(select(Delivery).where(Delivery.partner_id == u.id, Delivery.status.in_(("assigned", "picked_up")))).all()
    open_jobs = []
    if u.verified and u.partner.available and has_location(u):
        for d in db.scalars(select(Delivery).where(Delivery.status == "open")).all():
            s = d.order.shop
            if haversine_km(u.lat, u.lng, s.lat, s.lng) <= u.partner.service_km:
                open_jobs.append(job_out(d, u))
        open_jobs.sort(key=lambda j: j["pickup"]["km_from_you"] or 0)
    return {"open": open_jobs, "mine": [job_out(d, u) | {"order": order_out(d.order, u)} for d in mine],
            "verified": u.verified, "available": u.partner.available, "has_location": has_location(u)}


@router.post("/jobs/{job_id}/accept")
def accept_job(job_id: str, u: User = Depends(role("partner", verified=True)), db: Session = Depends(get_db)):
    active = db.scalar(select(func.count()).select_from(Delivery).where(Delivery.partner_id == u.id, Delivery.status.in_(("assigned", "picked_up"))))
    if active >= MAX_ACTIVE_JOBS:
        raise HTTPException(409, f"Finish your current deliveries first (max {MAX_ACTIVE_JOBS}).")
    # Atomic claim: only one partner can win an open job.
    res = db.execute(update(Delivery).where(Delivery.id == job_id, Delivery.status == "open").values(status="assigned", partner_id=u.id, accepted_at=utcnow()))
    if res.rowcount != 1:
        db.rollback()
        raise HTTPException(409, "Someone else took this job.")
    d = db.get(Delivery, job_id)
    db.refresh(d)
    notify(db, d.order.patient_id, "job_accepted", f"/patient/orders/{d.order_id}", partner=u.name)
    notify(db, d.order.shop_id, "job_accepted", f"/shop/orders/{d.order_id}", partner=u.name)
    audit(db, u, "accept", "delivery", d.id)
    db.commit()
    return job_out(d, u) | {"order": order_out(d.order, u)}


@router.get("/partner/earnings")
def earnings(u: User = Depends(role("partner")), db: Session = Depends(get_db)):
    done = db.scalars(select(Delivery).where(Delivery.partner_id == u.id, Delivery.status == "delivered").order_by(Delivery.delivered_at.desc())).all()
    now = utcnow()
    day0 = now - timedelta(hours=24)
    week0 = now - timedelta(days=7)
    return {
        "total": sum(d.fee for d in done), "count": len(done),
        "today": sum(d.fee for d in done if d.delivered_at and d.delivered_at >= day0),
        "week": sum(d.fee for d in done if d.delivered_at and d.delivered_at >= week0),
        "recent": [{"id": d.id, "fee": d.fee, "distance_km": d.distance_km, "delivered_at": iso(d.delivered_at), "shop": d.order.shop.shop.shop_name} for d in done[:20]],
    }


# ── notifications ──────────────────────────────────────────────────────────
@router.get("/notifications")
def notifications(u: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notification).where(Notification.user_id == u.id).order_by(Notification.id.desc()).limit(50)).all()
    unread = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == u.id, Notification.read.is_(False)))
    return {"unread": unread, "items": [{"id": n.id, "kind": n.kind, "data": n.data, "link": n.link, "read": n.read, "created_at": iso(n.created_at)} for n in rows]}


@router.post("/notifications/read")
def mark_read(u: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id == u.id, Notification.read.is_(False)).values(read=True))
    db.commit()
    return {"ok": True}
