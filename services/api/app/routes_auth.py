"""Sign up, log in, profile. Four roles: patient, doctor, shop (medical store), partner (delivery)."""
from __future__ import annotations

import re
import secrets
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .common import delete_upload, iso, normalize_phone, strict_rate_limit, utcnow
from . import novu
from .config import settings
from .db import get_db
from . import otp
from .google_signin import make_ticket, read_ticket, verify_google
from .models import (
    CONSENT_VERSION, Appointment, DoctorProfile, Message, Notification, Order, PartnerProfile, Prescription, Review,
    SharedScan, ShopProfile, SupportTicket, User,
)
from .security import COOKIE, TTL, audit, current_user, hash_password, make_token, password_problem, verify_password

router = APIRouter(prefix="/v1/auth", tags=["auth"])
SECURE_COOKIE = settings.cookie_secure
WRONG = "Wrong email, phone number or password."


class DoctorIn(BaseModel):
    registration_no: str = Field(min_length=3, max_length=40)
    specialty: str = Field(default="dermatology", max_length=40)
    qualification: str = Field(default="", max_length=80)
    facility: str = Field(min_length=2, max_length=120)
    facility_type: Literal["govt_hospital", "phc", "chc", "clinic"] = "clinic"
    city: str = Field(default="", max_length=60)
    fee: int = Field(default=0, ge=0, le=100_000)
    languages: str = Field(default="", max_length=80)
    bio: str = Field(default="", max_length=500)


class ShopIn(BaseModel):
    shop_name: str = Field(min_length=2, max_length=120)
    license_no: str = Field(min_length=3, max_length=40)
    hours: str = Field(default="", max_length=60)


class PartnerIn(BaseModel):
    vehicle: Literal["walk", "bicycle", "motorbike"] = "bicycle"
    id_proof_last4: str = Field(default="", pattern=r"^\d{0,4}$")
    service_km: float = Field(default=8.0, ge=1, le=30)


Sex = Literal["female", "male", "other"]


def normalize_abha(raw: str | None) -> str | None:
    """ABHA number: 14 digits, stored as 12-3456-7890-1234. Empty means none."""
    if not raw or not raw.strip():
        return None
    d = re.sub(r"[\s\-]", "", raw)
    if not re.fullmatch(r"\d{14}", d):
        raise HTTPException(422, "An ABHA number has 14 digits.")
    return f"{d[:2]}-{d[2:6]}-{d[6:10]}-{d[10:]}"


class SignupIn(BaseModel):
    role: Literal["patient", "doctor", "shop", "partner"]
    phone: str  # contact number for doctors, shops and partners; log-in is by email (or this number) + password
    password: str | None = Field(default=None, min_length=8, max_length=128)  # optional only after Google sign-in
    google_ticket: str | None = Field(default=None, max_length=2000)
    email: str | None = Field(default=None, max_length=120, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")  # required without Google
    age: int | None = Field(default=None, ge=0, le=120)
    sex: Sex | None = None
    abha: str | None = Field(default=None, max_length=20)
    name: str = Field(min_length=2, max_length=80)
    lang: str = Field(default="en", max_length=5)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    address: str | None = Field(default=None, max_length=300)
    doctor: DoctorIn | None = None
    shop: ShopIn | None = None
    partner: PartnerIn | None = None
    consent: bool = False  # agreed to the privacy notice and terms (DPDP Act 2023: free, specific, informed)


class LoginIn(BaseModel):
    login: str | None = Field(default=None, max_length=120)  # email or mobile number
    phone: str | None = Field(default=None, max_length=120)  # older clients: same as `login`
    password: str = Field(min_length=1, max_length=128)


class OtpIn(BaseModel):
    """Forgot password only: log-in and registration no longer use codes (email + password, or Google)."""
    phone: str = Field(max_length=120)  # email or mobile number of the account
    purpose: Literal["reset"]


class ResetIn(BaseModel):
    phone: str = Field(max_length=120)  # email or mobile number of the account
    code: str = Field(min_length=4, max_length=8)
    new: str = Field(min_length=8, max_length=128)


class GoogleIn(BaseModel):
    credential: str = Field(min_length=20, max_length=4000)


class PasswordIn(BaseModel):
    current: str = Field(min_length=1, max_length=128)
    new: str = Field(min_length=8, max_length=128)


class DeleteIn(BaseModel):
    password: str | None = Field(default=None, min_length=1, max_length=128)
    code: str | None = Field(default=None, min_length=4, max_length=8)  # or a code sent to the phone (purpose "reset")


class ProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    lang: str | None = Field(default=None, max_length=5)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    address: str | None = Field(default=None, max_length=300)
    age: int | None = Field(default=None, ge=0, le=120)
    sex: Sex | None = None
    abha: str | None = Field(default=None, max_length=20)
    doctor: DoctorIn | None = None
    shop: ShopIn | None = None
    partner: PartnerIn | None = None
    available: bool | None = None  # partner on/off duty


def find_user(db: Session, ident: str | None) -> User | None:
    """The account for an email address or a mobile number, or None."""
    ident = (ident or "").strip()
    if "@" in ident:
        return db.scalar(select(User).where(User.email == ident.lower()))
    try:
        return db.scalar(select(User).where(User.phone == normalize_phone(ident)))
    except HTTPException:
        return None


def me_out(u: User) -> dict:
    out = {
        "id": u.id, "role": u.role, "phone": u.phone, "name": u.name, "lang": u.lang, "lat": u.lat, "lng": u.lng,
        "pincode": u.pincode, "address": u.address, "verified": u.verified, "verify_note": u.verify_note or "",
        "consent_version": u.consent_version, "needs_consent": u.consent_version != CONSENT_VERSION,
        "email": u.email, "age": u.age, "sex": u.sex, "abha": u.abha, "google": bool(u.google_sub),
        "novu": novu.inbox_config(u),  # the live inbox, when Novu is set up; otherwise null
    }
    if u.doctor:
        d = u.doctor
        out["doctor"] = {k: getattr(d, k) for k in ("registration_no", "specialty", "qualification", "facility", "facility_type", "city", "fee", "languages", "bio", "availability")}
    if u.shop:
        out["shop"] = {k: getattr(u.shop, k) for k in ("shop_name", "license_no", "hours")}
    if u.partner:
        out["partner"] = {k: getattr(u.partner, k) for k in ("vehicle", "id_proof_last4", "available", "service_km")}
    return out


def set_session(resp: Response, u: User) -> None:
    resp.set_cookie(COOKIE, make_token(u), max_age=TTL, httponly=True, samesite="lax", secure=SECURE_COOKIE, path="/")


@router.post("/signup", status_code=201, dependencies=[Depends(strict_rate_limit)])
def signup(body: SignupIn, resp: Response, db: Session = Depends(get_db)):
    if not body.consent:
        raise HTTPException(422, "Please agree to the privacy notice and terms to create an account.")
    phone = normalize_phone(body.phone)
    google = read_ticket(body.google_ticket) if body.google_ticket else None
    if body.password is None and not google:
        raise HTTPException(422, "Choose a password.")
    if body.password is not None and (problem := password_problem(body.password, phone, body.name)):
        raise HTTPException(422, problem)
    if db.scalar(select(User).where(User.phone == phone)):
        raise HTTPException(409, "This number already has an account. Log in instead.")
    email = (google or {}).get("email") or (body.email.lower() if body.email else None)
    if not email:
        raise HTTPException(422, "Add your email address: you log in with it.")
    if email and db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "This email already has an account. Log in instead.")
    if google and db.scalar(select(User).where(User.google_sub == google["sub"])):
        raise HTTPException(409, "This Google account already has a MediMirror account. Log in instead.")
    abha = normalize_abha(body.abha)
    need = {"doctor": body.doctor, "shop": body.shop, "partner": body.partner}
    if body.role in need and need[body.role] is None:
        raise HTTPException(422, f"{body.role} details are required.")
    if body.role in ("shop",) and (body.lat is None or body.lng is None):
        raise HTTPException(422, "A medical shop needs its location so nearby prescriptions can reach it.")
    u = User(
        role=body.role, phone=phone, name=body.name.strip(), lang=body.lang,
        password_hash=hash_password(body.password or secrets.token_urlsafe(24)),  # Google users can set one later (forgot password)
        email=email, google_sub=google["sub"] if google else None, age=body.age, sex=body.sex, abha=abha,
        lat=body.lat, lng=body.lng, pincode=body.pincode, address=body.address,
        verified=body.role == "patient",  # doctors, shops and partners are verified by ops before they can act
        consent_version=CONSENT_VERSION, consent_at=utcnow(), last_login_at=utcnow(),
    )
    if body.role == "doctor":
        u.doctor = DoctorProfile(**body.doctor.model_dump())
    elif body.role == "shop":
        u.shop = ShopProfile(**body.shop.model_dump())
    elif body.role == "partner":
        u.partner = PartnerProfile(**body.partner.model_dump())
    db.add(u)
    db.flush()
    audit(db, u, "signup", "user", u.id)
    db.commit()
    set_session(resp, u)
    return me_out(u)


@router.post("/login", dependencies=[Depends(strict_rate_limit)])
def login(body: LoginIn, resp: Response, db: Session = Depends(get_db)):
    u = find_user(db, body.login or body.phone)
    if not u or not u.active:
        hash_password(body.password)  # same work as a real check, so timing does not reveal which numbers exist
        raise HTTPException(401, WRONG)
    if u.locked_until and u.locked_until > utcnow():
        raise HTTPException(429, "Too many wrong attempts. Try again in a few minutes.")
    if not verify_password(body.password, u.password_hash):
        u.failed_logins = (u.failed_logins or 0) + 1
        if u.failed_logins >= settings.login_max_attempts:
            u.locked_until, u.failed_logins = utcnow() + timedelta(minutes=settings.login_lock_minutes), 0
            audit(db, u, "login_locked", "user", u.id)
        db.commit()
        raise HTTPException(401, WRONG)
    u.failed_logins, u.locked_until, u.last_login_at = 0, None, utcnow()
    db.commit()
    set_session(resp, u)
    return me_out(u)


def _start_session(db: Session, u: User, resp: Response) -> dict:
    u.failed_logins, u.locked_until, u.last_login_at = 0, None, utcnow()
    db.commit()
    set_session(resp, u)
    return me_out(u)


@router.get("/providers")
def providers():
    """Which sign-in methods this server offers (the app shows only those)."""
    return {"password": True, "otp": False, "otp_channel": settings.otp_channel, "otp_dev": settings.otp_dev_echo,
            "google_client_id": settings.google_client_id or None}


@router.post("/otp", dependencies=[Depends(strict_rate_limit)])
def request_otp(body: OtpIn, db: Session = Depends(get_db)):
    """Forgot password: send a 6-digit code to the account's email (or phone). The reply is the same whether or not
    the account exists, so the endpoint cannot be used to find out who uses MediMirror."""
    u = find_user(db, body.phone)
    if not u or not u.active or (settings.otp_channel == "email" and not u.email):
        return {"sent": True, "channel": settings.otp_channel, "expires_in": int(otp.TTL.total_seconds())}
    return otp.issue(db, u.phone, body.purpose, email=u.email)


@router.post("/password/reset", dependencies=[Depends(strict_rate_limit)])
def reset_password(body: ResetIn, resp: Response, db: Session = Depends(get_db)):
    """Forgot password: a code sent to the account's email sets a new password and logs out every other phone."""
    u = find_user(db, body.phone)
    if not u or not u.active:
        raise HTTPException(401, "The code is wrong or has expired. Ask for a new code.")
    otp.check(db, u.phone, "reset", body.code)
    if problem := password_problem(body.new, u.phone, u.name):
        raise HTTPException(422, problem)
    u.password_hash = hash_password(body.new)
    u.token_version = (u.token_version or 0) + 1
    audit(db, u, "password_reset", "user", u.id)
    return _start_session(db, u, resp)


@router.post("/google", dependencies=[Depends(strict_rate_limit)])
def google_signin(body: GoogleIn, resp: Response, db: Session = Depends(get_db)):
    """Log in with Google. A Google account not yet on MediMirror gets a ticket to finish registration."""
    claims = verify_google(body.credential)
    u = db.scalar(select(User).where(User.google_sub == claims["sub"]))
    email = (claims.get("email") or "").lower() if claims.get("email_verified") else ""
    if not u and email and db.scalar(select(User).where(User.email == email)):
        # Never link by email on its own: the address on that account may have been typed by someone else, and
        # linking would let a stranger's Google account into it (or put this person into a stranger's account).
        raise HTTPException(409, "This email is already on a MediMirror account. Log in with your email and password.")
    if u:
        if not u.active:
            raise HTTPException(403, "This account is not active.")
        audit(db, u, "login_google", "user", u.id)
        return {"status": "logged_in", "me": _start_session(db, u, resp)}
    return {"status": "needs_signup", "ticket": make_ticket(claims), "name": (claims.get("name") or "")[:80], "email": email or None}


@router.post("/logout")
def logout(resp: Response):
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/logout-all")
def logout_all(resp: Response, u: User = Depends(current_user), db: Session = Depends(get_db)):
    """End every session of this account, on every phone."""
    u.token_version = (u.token_version or 0) + 1
    audit(db, u, "logout_all", "user", u.id)
    db.commit()
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/password", dependencies=[Depends(strict_rate_limit)])
def change_password(body: PasswordIn, resp: Response, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current, u.password_hash):
        raise HTTPException(403, "The current password is wrong.")
    if problem := password_problem(body.new, u.phone, u.name):
        raise HTTPException(422, problem)
    u.password_hash = hash_password(body.new)
    u.token_version = (u.token_version or 0) + 1  # other phones are logged out
    audit(db, u, "password_changed", "user", u.id)
    db.commit()
    set_session(resp, u)  # this phone stays logged in
    return {"ok": True}


@router.post("/consent")
def give_consent(u: User = Depends(current_user), db: Session = Depends(get_db)):
    """Agree to the current privacy notice (asked again when it changes)."""
    u.consent_version, u.consent_at = CONSENT_VERSION, utcnow()
    audit(db, u, "consent", "user", u.id)
    db.commit()
    return me_out(u)


@router.get("/export")
def export_my_data(u: User = Depends(current_user), db: Session = Depends(get_db)):
    """DPDP Act 2023, right to access: everything we hold about this account, as JSON."""
    appts = db.scalars(select(Appointment).where((Appointment.patient_id == u.id) | (Appointment.doctor_id == u.id))).all()
    rxs = db.scalars(select(Prescription).where((Prescription.patient_id == u.id) | (Prescription.doctor_id == u.id))).all()
    orders = db.scalars(select(Order).where((Order.patient_id == u.id) | (Order.shop_id == u.id))).all()
    notes = db.scalars(select(Notification).where(Notification.user_id == u.id)).all()
    scans = db.scalars(select(SharedScan).where(SharedScan.patient_id == u.id)).all()
    msgs = db.scalars(select(Message).where(Message.sender_id == u.id)).all()
    reviews = db.scalars(select(Review).where(Review.patient_id == u.id)).all()
    tickets = db.scalars(select(SupportTicket).where(SupportTicket.user_id == u.id)).all()
    audit(db, u, "export", "user", u.id)
    db.commit()
    return {
        "exported_at": iso(utcnow()), "account": me_out(u) | {"created_at": iso(u.created_at), "consent_at": iso(u.consent_at)},
        "appointments": [{"id": a.id, "start_at": iso(a.start_at), "status": a.status, "mode": a.mode, "patient_name": a.patient_name,
                          "reason": a.reason, "doctor_id": a.doctor_id, "patient_id": a.patient_id} for a in appts],
        "prescriptions": [{"id": r.id, "created_at": iso(r.created_at), "diagnosis_note": r.diagnosis_note, "advice": r.advice,
                           "items": [{"name": i.name, "strength": i.strength, "dose": i.dose, "days": i.days} for i in r.items]} for r in rxs],
        "orders": [{"id": o.id, "status": o.status, "mode": o.mode, "created_at": iso(o.created_at), "medicine_total": o.medicine_total,
                    "delivery_fee": o.delivery_fee} for o in orders],
        "notifications": [{"kind": n.kind, "data": n.data, "created_at": iso(n.created_at)} for n in notes],
        "shared_scans": [{"id": s.id, "created_at": iso(s.created_at), "spot_name": s.spot_name, "outcome": s.outcome, "top_class": s.top_class,
                          "probabilities": s.probabilities, "note": s.note, "photo": f"/v1/scans/{s.id}/image"} for s in scans],
        "messages_sent": [{"appointment_id": m.appointment_id, "body": m.body, "created_at": iso(m.created_at)} for m in msgs],
        "reviews_written": [{"appointment_id": r.appointment_id, "stars": r.stars, "text": r.text, "created_at": iso(r.created_at)} for r in reviews],
        "support_tickets": [{"id": t.id, "category": t.category, "message": t.message, "contact": t.contact, "status": t.status,
                             "reply": t.reply, "created_at": iso(t.created_at)} for t in tickets],
    }


@router.delete("/me")
def delete_account(body: DeleteIn, resp: Response, u: User = Depends(current_user), db: Session = Depends(get_db)):
    """DPDP Act 2023, right to erasure. Personal details and shared photos are deleted now. Prescriptions and orders
    are kept without contact details, because doctors and pharmacies must keep those records by law."""
    if body.password:
        if not verify_password(body.password, u.password_hash):
            raise HTTPException(403, "The password is wrong.")
    elif body.code:
        otp.check(db, u.phone, "reset", body.code)
    else:
        raise HTTPException(422, "Type your password, or the code sent to your phone.")
    for s in db.scalars(select(SharedScan).where(SharedScan.patient_id == u.id)).all():
        delete_upload(s.image_path)
        for a in db.scalars(select(Appointment).where(Appointment.scan_id == s.id)).all():
            a.scan_id = None
        db.delete(s)
    db.query(Notification).filter(Notification.user_id == u.id).delete()
    db.query(SupportTicket).filter(SupportTicket.user_id == u.id).delete()  # name, contact and message go too
    db.query(Message).filter(Message.sender_id == u.id).update({Message.body: "(deleted)"})
    db.query(Review).filter(Review.patient_id == u.id).update({Review.text: ""})
    for a in db.scalars(select(Appointment).where(Appointment.patient_id == u.id, Appointment.status.in_(("requested", "confirmed")))).all():
        a.status = "cancelled"
    u.name, u.phone = "Deleted user", f"x{secrets.token_hex(7)}"
    u.address = u.pincode = u.email = u.google_sub = u.abha = None
    u.lat = u.lng = u.age = u.sex = None
    u.password_hash = hash_password(secrets.token_urlsafe(24))
    u.active, u.deleted_at = False, utcnow()
    u.token_version = (u.token_version or 0) + 1
    if u.partner:
        u.partner.available = False
    audit(db, None, "account_deleted", "user", u.id)
    db.commit()
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(u: User = Depends(current_user)):
    return me_out(u)


@router.patch("/me")
def update_me(body: ProfileIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    for k in ("name", "lang", "lat", "lng", "pincode", "address", "age", "sex"):
        v = getattr(body, k)
        if v is not None:
            setattr(u, k, v)
    if body.abha is not None:
        u.abha = normalize_abha(body.abha)
    if body.doctor and u.doctor:
        if body.doctor.registration_no != u.doctor.registration_no:
            u.verified = False  # a new registration number must be checked again
        for k, v in body.doctor.model_dump().items():
            setattr(u.doctor, k, v)
    if body.shop and u.shop:
        if body.shop.license_no != u.shop.license_no:
            u.verified = False
        for k, v in body.shop.model_dump().items():
            setattr(u.shop, k, v)
    if u.partner:
        if body.partner:
            for k, v in body.partner.model_dump().items():
                setattr(u.partner, k, v)
        if body.available is not None:
            u.partner.available = body.available
    db.commit()
    return me_out(u)
