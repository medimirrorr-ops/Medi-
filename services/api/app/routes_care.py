"""Doctors directory, availability, booking, shared skin scans and prescriptions (with shop broadcast)."""
from __future__ import annotations

import json
import secrets
from datetime import date, datetime, time as dtime, timedelta
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .common import IST, area_of, delete_upload, strict_rate_limit, file_response, first_name, iso, notify, save_upload, to_utc_naive, utcnow
from .config import settings
from .db import get_db
from .geo import RADII_KM, has_location, haversine_km
from .models import Appointment, DoctorProfile, Message, PharmacyRequest, Prescription, Review, RxItem, SharedScan, User
from .security import audit, current_user, optional_user, role

router = APIRouter(prefix="/v1", tags=["care"])
OUTCOMES = {"see_a_doctor_soon", "monitor", "low_concern", "cant_tell"}
BOOK_DAYS_AHEAD = 30


# ── doctors (public directory) ─────────────────────────────────────────────
def doctor_public(u: User, origin: tuple[float, float] | None = None, rating: tuple[float, int] | None = None) -> dict:
    d = u.doctor
    out = {
        "id": u.id, "name": u.name, "specialty": d.specialty, "qualification": d.qualification, "facility": d.facility,
        "registration_no": d.registration_no,  # Telemedicine Practice Guidelines 2020: shown to patients
        "rating": round(rating[0], 1) if rating and rating[1] else None, "reviews": rating[1] if rating else 0,
        "facility_type": d.facility_type, "city": d.city, "fee": d.fee, "languages": d.languages, "bio": d.bio,
        "pincode": u.pincode, "lat": u.lat, "lng": u.lng, "availability": d.availability,
    }
    out["distance_km"] = round(haversine_km(*origin, u.lat, u.lng), 1) if origin and has_location(u) else None
    return out


@router.get("/doctors")
def list_doctors(
    specialty: str | None = None, city: str | None = None, q: str | None = None,
    lat: float | None = Query(None, ge=-90, le=90), lng: float | None = Query(None, ge=-180, le=180),
    limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db),
):
    stmt = select(User).join(DoctorProfile).where(User.role == "doctor", User.verified, User.active).options(selectinload(User.doctor))
    if specialty:
        stmt = stmt.where(DoctorProfile.specialty == specialty)
    if city:
        stmt = stmt.where(DoctorProfile.city.ilike(f"%{city}%"))
    if q:
        stmt = stmt.where(or_(User.name.ilike(f"%{q}%"), DoctorProfile.facility.ilike(f"%{q}%"), DoctorProfile.city.ilike(f"%{q}%")))
    origin = (lat, lng) if lat is not None and lng is not None else None
    ratings = {d: (avg, n) for d, avg, n in db.execute(select(Review.doctor_id, func.avg(Review.stars), func.count()).group_by(Review.doctor_id)).all()}
    docs = [doctor_public(u, origin, ratings.get(u.id)) for u in db.scalars(stmt).all()]
    # Skin specialists first (the app's focus), then nearest, then name.
    docs.sort(key=lambda d: (d["specialty"] != "dermatology", d["distance_km"] if d["distance_km"] is not None else 1e9, d["name"]))
    return docs[:limit]


def get_doctor(db: Session, doctor_id: str) -> User:
    u = db.get(User, doctor_id)
    if not u or u.role != "doctor" or not u.verified or not u.active:
        raise HTTPException(404, "Doctor not found.")
    return u


@router.get("/doctors/{doctor_id}")
def doctor_detail(doctor_id: str, db: Session = Depends(get_db)):
    doc = get_doctor(db, doctor_id)
    avg, n = db.execute(select(func.avg(Review.stars), func.count()).where(Review.doctor_id == doc.id)).one()
    out = doctor_public(doc, rating=(avg or 0, n))
    recent = db.scalars(select(Review).where(Review.doctor_id == doc.id, Review.text != "").order_by(Review.created_at.desc()).limit(5)).all()
    out["recent_reviews"] = [{"stars": r.stars, "text": r.text, "created_at": iso(r.created_at)} for r in recent]
    return out


def slots_for(db: Session, doc: User, day: date) -> list[datetime]:
    """Free slot start times (naive UTC) for a date in India time."""
    a = doc.doctor.availability or {}
    if day.weekday() not in a.get("days", []):
        return []
    step = int(a.get("slot_minutes", 15))
    sh, sm = map(int, a.get("start", "10:00").split(":"))
    eh, em = map(int, a.get("end", "13:00").split(":"))
    t, end = datetime.combine(day, dtime(sh, sm), IST), datetime.combine(day, dtime(eh, em), IST)
    cutoff = utcnow() + timedelta(minutes=30)
    taken = set(db.scalars(select(Appointment.start_at).where(
        Appointment.doctor_id == doc.id, Appointment.status.in_(("requested", "confirmed", "completed")),
    )).all())
    out = []
    while t + timedelta(minutes=step) <= end:
        u = to_utc_naive(t)
        if u > cutoff and u not in taken:
            out.append(u)
        t += timedelta(minutes=step)
    return out


@router.get("/doctors/{doctor_id}/slots")
def doctor_slots(doctor_id: str, day: date = Query(alias="date"), db: Session = Depends(get_db)):
    if not (date.today() - timedelta(days=1) <= day <= date.today() + timedelta(days=BOOK_DAYS_AHEAD)):
        return []
    return [iso(s) for s in slots_for(db, get_doctor(db, doctor_id), day)]


class AvailabilityIn(BaseModel):
    days: list[int] = Field(min_length=0, max_length=7)
    start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    end: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    slot_minutes: int = Field(ge=5, le=120)


@router.put("/doctor/availability")
def set_availability(body: AvailabilityIn, u: User = Depends(role("doctor")), db: Session = Depends(get_db)):
    if body.start >= body.end or any(d not in range(7) for d in body.days):
        raise HTTPException(422, "Check the days and hours.")
    u.doctor.availability = body.model_dump()
    db.commit()
    return u.doctor.availability


# ── shared skin scans ──────────────────────────────────────────────────────
class ScanMeta(BaseModel):
    outcome: str
    top_class: str = Field(max_length=16)
    probabilities: dict[str, float] = {}
    model_version: str = Field(default="", max_length=80)
    spot_name: str = Field(default="", max_length=80)
    note: str = Field(default="", max_length=500)


def scan_out(s: SharedScan) -> dict:
    return {"id": s.id, "outcome": s.outcome, "top_class": s.top_class, "probabilities": s.probabilities, "model_version": s.model_version,
            "spot_name": s.spot_name, "note": s.note, "created_at": iso(s.created_at), "image_url": f"/api/v1/scans/{s.id}/image"}


@router.post("/scans", status_code=201)
async def share_scan(file: UploadFile = File(...), meta: str = Form(...), u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    try:
        m = ScanMeta.model_validate_json(meta)
    except ValidationError:
        raise HTTPException(422, "Invalid scan details.")
    if m.outcome not in OUTCOMES:
        raise HTTPException(422, "Unknown outcome.")
    path = await save_upload(file, f"scans/{u.id}")  # each patient's photos in their own folder
    s = SharedScan(patient_id=u.id, image_path=path, **m.model_dump())
    db.add(s)
    db.flush()
    audit(db, u, "share_scan", "scan", s.id)
    db.commit()
    return scan_out(s)


@router.get("/scans")
def my_scans(u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    """The patient's saved skin checks (their health record), newest first."""
    rows = db.scalars(select(SharedScan).where(SharedScan.patient_id == u.id).order_by(SharedScan.created_at.desc()).limit(200)).all()
    return [scan_out(s) for s in rows]


class ScanEdit(BaseModel):
    spot_name: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)


@router.patch("/scans/{scan_id}")
def edit_scan(scan_id: str, body: ScanEdit, u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    """Rename a saved skin check or change its note. The photo and the result never change."""
    s = db.get(SharedScan, scan_id)
    if not s or s.patient_id != u.id:
        raise HTTPException(404, "Scan not found.")
    if body.spot_name is not None:
        s.spot_name = body.spot_name.strip()
    if body.note is not None:
        s.note = body.note.strip()
    db.commit()
    return scan_out(s)


@router.delete("/scans/{scan_id}")
def delete_scan(scan_id: str, u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    s = db.get(SharedScan, scan_id)
    if not s or s.patient_id != u.id:
        raise HTTPException(404, "Scan not found.")
    for a in db.scalars(select(Appointment).where(Appointment.scan_id == s.id)).all():
        a.scan_id = None
    delete_upload(s.image_path)
    db.delete(s)
    audit(db, u, "delete_scan", "scan", scan_id)
    db.commit()
    return {"ok": True}


def can_see_scan(db: Session, u: User, s: SharedScan) -> bool:
    if u.id == s.patient_id:
        return True
    return u.role == "doctor" and db.scalar(select(Appointment.id).where(Appointment.scan_id == s.id, Appointment.doctor_id == u.id)) is not None


@router.get("/scans/{scan_id}/image")
def scan_image(scan_id: str, u: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.get(SharedScan, scan_id)
    if not s or not can_see_scan(db, u, s):
        raise HTTPException(404, "Not found.")
    return file_response(s.image_path)


# ── appointments ───────────────────────────────────────────────────────────
class BookIn(BaseModel):
    doctor_id: str
    start_at: datetime
    patient_name: str = Field(min_length=2, max_length=80)
    patient_age: int | None = Field(default=None, ge=0, le=120)
    reason: str = Field(default="", max_length=500)
    scan_id: str | None = None
    auto_send_rx: bool = True
    mode: Literal["in_person", "video"] = "in_person"
    consent: bool = False  # patient-initiated consultation consent (Telemedicine Practice Guidelines 2020)


def appt_out(a: Appointment, viewer: User) -> dict:
    out = {
        "id": a.id, "status": a.status, "start_at": iso(a.start_at), "patient_name": a.patient_name, "patient_age": a.patient_age,
        "reason": a.reason, "auto_send_rx": a.auto_send_rx, "created_at": iso(a.created_at), "mode": a.mode,
        "token_no": a.token_no,
        # The video link is shared only with the two participants, and only once the doctor has confirmed.
        "video_url": a.video_room if a.mode == "video" and a.status in ("confirmed", "completed") else None,
        "doctor": {"id": a.doctor.id, "name": a.doctor.name, "facility": a.doctor.doctor.facility, "city": a.doctor.doctor.city,
                   "facility_type": a.doctor.doctor.facility_type, "lat": a.doctor.lat, "lng": a.doctor.lng},
        "scan": scan_out(a.scan) if a.scan else None,
    }
    if viewer.role == "doctor":
        out["patient"] = {"name": a.patient.name, "phone": a.patient.phone, "pincode": a.patient.pincode,
                          "age": a.patient.age, "sex": a.patient.sex, "abha": a.patient.abha}
    return out


@router.post("/appointments", status_code=201)
def book(body: BookIn, u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    if not body.consent:
        raise HTTPException(422, "Please agree to consult this doctor (and share your details with them) to book.")
    doc = get_doctor(db, body.doctor_id)
    start = to_utc_naive(body.start_at if body.start_at.tzinfo else body.start_at.replace(tzinfo=IST))
    day = start.replace(tzinfo=None) + timedelta(hours=5, minutes=30)
    if start not in slots_for(db, doc, day.date()):
        raise HTTPException(409, "That time is no longer available. Pick another slot.")
    if body.scan_id:
        s = db.get(SharedScan, body.scan_id)
        if not s or s.patient_id != u.id:
            raise HTTPException(404, "Scan not found.")
    # Queue number for this doctor on this (Indian) day, like an OPD token: in order of booking.
    day_start = to_utc_naive(datetime.combine(day.date(), datetime.min.time()).replace(tzinfo=IST))
    taken = db.scalar(select(func.max(Appointment.token_no)).where(
        Appointment.doctor_id == doc.id, Appointment.start_at >= day_start, Appointment.start_at < day_start + timedelta(days=1))) or 0
    a = Appointment(patient_id=u.id, doctor_id=doc.id, start_at=start, patient_name=body.patient_name.strip(), patient_age=body.patient_age,
                    reason=body.reason, scan_id=body.scan_id, auto_send_rx=body.auto_send_rx, mode=body.mode, consent_at=utcnow(),
                    token_no=taken + 1)
    db.add(a)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That time was just booked. Pick another slot.")
    notify(db, doc.id, "appointment_requested", f"/doctor/appointments/{a.id}", patient_name=a.patient_name, start_at=iso(start))
    audit(db, u, "book", "appointment", a.id)
    db.commit()
    db.refresh(a)
    return appt_out(a, u)


def load_appt(db: Session, appt_id: str, u: User) -> Appointment:
    a = db.get(Appointment, appt_id)
    if not a or u.id not in (a.patient_id, a.doctor_id):
        raise HTTPException(404, "Appointment not found.")
    return a


@router.get("/appointments")
def my_appointments(scope: Literal["upcoming", "past", "all"] = "all", u: User = Depends(role("patient", "doctor")), db: Session = Depends(get_db)):
    col = Appointment.patient_id if u.role == "patient" else Appointment.doctor_id
    stmt = select(Appointment).where(col == u.id)
    cut = utcnow() - timedelta(hours=2)
    if scope == "upcoming":
        stmt = stmt.where(Appointment.start_at >= cut, Appointment.status.in_(("requested", "confirmed"))).order_by(Appointment.start_at)
    elif scope == "past":
        stmt = stmt.where(or_(Appointment.start_at < cut, Appointment.status.in_(("completed", "cancelled", "no_show")))).order_by(Appointment.start_at.desc())
    else:
        stmt = stmt.order_by(Appointment.start_at.desc())
    return [appt_out(a, u) for a in db.scalars(stmt).all()]


@router.get("/appointments/{appt_id}")
def appointment(appt_id: str, u: User = Depends(current_user), db: Session = Depends(get_db)):
    a = load_appt(db, appt_id, u)
    out = appt_out(a, u)
    rxs = db.scalars(select(Prescription).where(Prescription.appointment_id == a.id).order_by(Prescription.created_at)).all()
    out["prescriptions"] = [{"id": r.id, "created_at": iso(r.created_at), "items": len(r.items)} for r in rxs]
    rv = db.scalar(select(Review).where(Review.appointment_id == a.id))
    out["review"] = {"stars": rv.stars, "text": rv.text} if rv else None
    return out


class StatusIn(BaseModel):
    status: Literal["confirmed", "completed", "cancelled", "no_show"]


@router.post("/appointments/{appt_id}/status")
def set_status(appt_id: str, body: StatusIn, u: User = Depends(role("patient", "doctor")), db: Session = Depends(get_db)):
    a = load_appt(db, appt_id, u)
    if u.role == "patient" and body.status != "cancelled":
        raise HTTPException(403, "Patients can only cancel.")
    if u.role == "doctor" and not u.verified:
        raise HTTPException(403, "Your account is waiting for verification.")
    allowed = {"requested": {"confirmed", "cancelled"}, "confirmed": {"completed", "cancelled", "no_show"}}
    if body.status not in allowed.get(a.status, set()):
        raise HTTPException(409, f"Cannot change a {a.status} appointment to {body.status}.")
    a.status = body.status
    if body.status == "confirmed" and a.mode == "video" and not a.video_room:
        a.video_room = f"{settings.video_base_url}/MediMirror-{secrets.token_urlsafe(18)}"  # unguessable room name
    other = a.doctor_id if u.role == "patient" else a.patient_id
    link = f"/doctor/appointments/{a.id}" if u.role == "patient" else f"/patient/appointments/{a.id}"
    notify(db, other, f"appointment_{body.status}", link, doctor_name=a.doctor.name, patient_name=a.patient_name, start_at=iso(a.start_at))
    audit(db, u, f"appointment_{body.status}", "appointment", a.id)
    db.commit()
    return appt_out(a, u)


# ── chat about an appointment ──────────────────────────────────────────────
class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


def msg_out(m: Message, viewer: User) -> dict:
    return {"id": m.id, "body": m.body, "mine": m.sender_id == viewer.id, "created_at": iso(m.created_at)}


@router.get("/appointments/{appt_id}/messages")
def messages(appt_id: str, u: User = Depends(role("patient", "doctor")), db: Session = Depends(get_db)):
    a = load_appt(db, appt_id, u)
    rows = db.scalars(select(Message).where(Message.appointment_id == a.id).order_by(Message.id)).all()
    return [msg_out(m, u) for m in rows]


@router.post("/appointments/{appt_id}/messages", status_code=201, dependencies=[Depends(strict_rate_limit)])
def send_message(appt_id: str, body: MessageIn, u: User = Depends(role("patient", "doctor")), db: Session = Depends(get_db)):
    a = load_appt(db, appt_id, u)
    if a.status in ("cancelled", "no_show") or (a.status == "completed" and utcnow() - a.start_at > timedelta(days=14)):
        raise HTTPException(409, "This conversation is closed. Book a new visit to ask again.")
    m = Message(appointment_id=a.id, sender_id=u.id, body=body.body.strip())
    db.add(m)
    other = a.doctor_id if u.id == a.patient_id else a.patient_id
    link = f"/doctor/appointments/{a.id}" if other == a.doctor_id else f"/patient/appointments/{a.id}"
    notify(db, other, "message", link, sender=u.name)
    db.commit()
    return msg_out(m, u)


# ── rating a completed visit ────────────────────────────────────────────────
class ReviewIn(BaseModel):
    stars: int = Field(ge=1, le=5)
    text: str = Field(default="", max_length=500)


@router.post("/appointments/{appt_id}/review", status_code=201)
def review(appt_id: str, body: ReviewIn, u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    a = load_appt(db, appt_id, u)
    if a.status != "completed":
        raise HTTPException(409, "You can rate a visit after it is completed.")
    r = db.scalar(select(Review).where(Review.appointment_id == a.id))
    if r:
        r.stars, r.text = body.stars, body.text.strip()
    else:
        db.add(Review(appointment_id=a.id, doctor_id=a.doctor_id, patient_id=u.id, stars=body.stars, text=body.text.strip()))
    db.commit()
    return {"stars": body.stars, "text": body.text.strip()}


# ── prescriptions ──────────────────────────────────────────────────────────
class ItemIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    strength: str = Field(default="", max_length=40)
    form: str = Field(default="", max_length=20)
    dose: str = Field(default="", max_length=60)
    days: int = Field(default=0, ge=0, le=365)
    quantity: str = Field(default="", max_length=30)
    restricted: bool = False


class RxIn(BaseModel):
    appointment_id: str
    items: list[ItemIn] = Field(min_length=1, max_length=30)
    diagnosis_note: str = Field(default="", max_length=2000)
    advice: str = Field(default="", max_length=2000)


def item_out(i: RxItem) -> dict:
    return {k: getattr(i, k) for k in ("id", "name", "strength", "form", "dose", "days", "quantity", "restricted")}


def offer_out(r: PharmacyRequest, items: list[RxItem]) -> dict:
    have = [i.id for i in items if r.available.get(i.id)]
    return {
        "id": r.id, "status": r.status, "distance_km": r.distance_km, "total_price": r.total_price, "note": r.note,
        "shop": {"id": r.shop.id, "name": r.shop.shop.shop_name, "pincode": r.shop.pincode, "hours": r.shop.shop.hours, "lat": r.shop.lat, "lng": r.shop.lng},
        "available": r.available, "available_count": len(have), "all_available": len(have) == len(items), "responded_at": iso(r.responded_at),
    }


def rx_out(r: Prescription, viewer: User, db: Session) -> dict:
    from .models import Order  # local import to avoid a cycle at module load

    out = {
        "id": r.id, "appointment_id": r.appointment_id, "created_at": iso(r.created_at), "diagnosis_note": r.diagnosis_note, "advice": r.advice,
        "items": [item_out(i) for i in r.items], "has_file": bool(r.file_path), "radius_km": r.radius_km,
        # Everything the Telemedicine Practice Guidelines 2020 ask a prescription to show.
        "doctor": {"id": r.appointment.doctor.id, "name": r.appointment.doctor.name, "facility": r.appointment.doctor.doctor.facility,
                   "registration_no": r.appointment.doctor.doctor.registration_no, "qualification": r.appointment.doctor.doctor.qualification,
                   "city": r.appointment.doctor.doctor.city, "address": r.appointment.doctor.address},
        "mode": r.appointment.mode,
        "patient_name": r.appointment.patient_name, "patient_age": r.appointment.patient_age,
        "next_radius_km": next((x for x in RADII_KM if x > r.radius_km), None),
    }
    if viewer.id == r.patient_id:
        reqs = sorted(r.requests, key=lambda q: (q.status != "responded", -len([1 for v in q.available.values() if v]), q.distance_km))
        out["shops_reached"] = len(r.requests)
        out["offers"] = [offer_out(q, r.items) for q in reqs if q.status in ("responded", "chosen")]
        order = db.scalar(select(Order).where(Order.prescription_id == r.id, Order.status != "cancelled"))
        out["order_id"] = order.id if order else None
    return out


def broadcast(db: Session, rx: Prescription, radius: float) -> int:
    """Offer the prescription to every verified shop within `radius` km of the patient. Returns new shops reached."""
    patient = db.get(User, rx.patient_id)
    if not has_location(patient):
        raise HTTPException(409, "Add your location in your profile so nearby medical shops can be found.")
    already = {q.shop_id for q in rx.requests}
    shops = db.scalars(select(User).where(User.role == "shop", User.verified, User.active, User.lat.is_not(None))).all()
    n = 0
    for s in shops:
        if s.id in already:
            continue
        km = haversine_km(patient.lat, patient.lng, s.lat, s.lng)
        if km <= radius:
            db.add(PharmacyRequest(prescription_id=rx.id, shop_id=s.id, distance_km=round(km, 1)))
            notify(db, s.id, "rx_request", "/shop", distance_km=round(km, 1), items=len(rx.items), patient=first_name(rx.appointment.patient_name))
            n += 1
    rx.radius_km = radius
    return n


@router.post("/prescriptions", status_code=201)
async def create_rx(data: str = Form(...), file: UploadFile | None = File(None), u: User = Depends(role("doctor", verified=True)), db: Session = Depends(get_db)):
    try:
        body = RxIn.model_validate(json.loads(data))
    except (ValidationError, json.JSONDecodeError):
        raise HTTPException(422, "Add at least one medicine with a name.")
    a = load_appt(db, body.appointment_id, u)
    if u.id != a.doctor_id or a.status not in ("confirmed", "completed"):
        raise HTTPException(409, "Confirm the appointment before writing a prescription.")
    path = await save_upload(file, "prescriptions", allow_pdf=True) if file and file.filename else None
    rx = Prescription(appointment_id=a.id, doctor_id=u.id, patient_id=a.patient_id, diagnosis_note=body.diagnosis_note, advice=body.advice, file_path=path,
                      items=[RxItem(position=i, **it.model_dump()) for i, it in enumerate(body.items)])
    rx.appointment = a
    db.add(rx)
    if a.status == "confirmed":
        a.status = "completed"
    db.flush()
    reached = 0
    if a.auto_send_rx:
        try:
            reached = broadcast(db, rx, RADII_KM[0])
        except HTTPException:
            reached = 0  # patient has no location yet; they can send it from the prescription page
    notify(db, a.patient_id, "prescription_ready", f"/patient/prescriptions/{rx.id}", doctor_name=u.name, shops=reached)
    audit(db, u, "prescribe", "prescription", rx.id)
    db.commit()
    db.refresh(rx)
    return rx_out(rx, u, db) | {"shops_reached": reached}


def load_rx(db: Session, rx_id: str, u: User) -> Prescription:
    r = db.get(Prescription, rx_id)
    if not r or u.id not in (r.patient_id, r.doctor_id):
        raise HTTPException(404, "Prescription not found.")
    return r


@router.get("/prescriptions")
def my_rx(u: User = Depends(role("patient", "doctor")), db: Session = Depends(get_db)):
    col = Prescription.patient_id if u.role == "patient" else Prescription.doctor_id
    rows = db.scalars(select(Prescription).where(col == u.id).order_by(Prescription.created_at.desc())).all()
    return [rx_out(r, u, db) for r in rows]


@router.get("/prescriptions/{rx_id}")
def get_rx(rx_id: str, u: User = Depends(current_user), db: Session = Depends(get_db)):
    return rx_out(load_rx(db, rx_id, u), u, db)


@router.get("/prescriptions/{rx_id}/file")
def rx_file(rx_id: str, u: User = Depends(current_user), db: Session = Depends(get_db)):
    from .models import Order

    r = db.get(Prescription, rx_id)
    if not r or not r.file_path:
        raise HTTPException(404, "Not found.")
    chosen_shop = db.scalar(select(Order.shop_id).where(Order.prescription_id == r.id, Order.status != "cancelled"))
    if u.id not in (r.patient_id, r.doctor_id, chosen_shop):
        raise HTTPException(404, "Not found.")
    return file_response(r.file_path)


class BroadcastIn(BaseModel):
    radius_km: float | None = Field(default=None, ge=1, le=50)


@router.post("/prescriptions/{rx_id}/broadcast")
def send_to_shops(rx_id: str, body: BroadcastIn, u: User = Depends(role("patient")), db: Session = Depends(get_db)):
    r = load_rx(db, rx_id, u)
    radius = body.radius_km or next((x for x in RADII_KM if x > r.radius_km), RADII_KM[-1])
    n = broadcast(db, r, radius)
    audit(db, u, "broadcast", "prescription", r.id)
    db.commit()
    db.refresh(r)
    return {"shops_reached": n, "radius_km": radius, "prescription": rx_out(r, u, db)}
