"""Care-network data model: four roles, booking, prescriptions, shop offers, orders, delivery."""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

ROLES = ("patient", "doctor", "shop", "partner", "admin")  # admin accounts are made only with the CLI
CONSENT_VERSION = "2026-12-v2"  # bump when the privacy notice changes; users re-consent


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)  # stored as naive UTC everywhere


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def code4() -> str:
    return f"{secrets.randbelow(10_000):04d}"


class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email", name="uq_users_email"), UniqueConstraint("google_sub", name="uq_users_google_sub"))
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("usr"))
    role: Mapped[str] = mapped_column(String(10), index=True)
    phone: Mapped[str] = mapped_column(String(15), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(200))
    email: Mapped[str | None] = mapped_column(String(120), nullable=True)  # unique; from Google sign-in, or added by the user
    google_sub: Mapped[str | None] = mapped_column(String(64), nullable=True)  # unique; Google account id ("sub")
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sex: Mapped[str | None] = mapped_column(String(10), nullable=True)  # female | male | other
    abha: Mapped[str | None] = mapped_column(String(17), nullable=True)  # ABHA number, 14 digits as 12-3456-7890-1234
    lang: Mapped[str] = mapped_column(String(5), default="en")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    pincode: Mapped[str | None] = mapped_column(String(6), nullable=True)
    address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)  # doctors, shops, partners: checked by ops
    verify_note: Mapped[str] = mapped_column(String(300), default="")  # reason shown when an admin rejects
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # security
    token_version: Mapped[int] = mapped_column(Integer, default=0)  # +1 ends every session of this user
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # DPDP Act 2023: record of consent to the privacy notice, and erasure
    consent_version: Mapped[str] = mapped_column(String(20), default="")
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    doctor: Mapped["DoctorProfile | None"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    shop: Mapped["ShopProfile | None"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    partner: Mapped["PartnerProfile | None"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")


class DoctorProfile(Base):
    __tablename__ = "doctor_profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    registration_no: Mapped[str] = mapped_column(String(40))
    specialty: Mapped[str] = mapped_column(String(40), index=True)  # dermatology | general | ...
    qualification: Mapped[str] = mapped_column(String(80), default="")
    facility: Mapped[str] = mapped_column(String(120))
    facility_type: Mapped[str] = mapped_column(String(20), default="clinic")  # govt_hospital | phc | chc | clinic
    city: Mapped[str] = mapped_column(String(60), index=True, default="")
    fee: Mapped[int] = mapped_column(Integer, default=0)  # 0 = free (government)
    languages: Mapped[str] = mapped_column(String(80), default="")
    bio: Mapped[str] = mapped_column(String(500), default="")
    # weekly availability: {"days":[0..6 Mon=0], "start":"09:00", "end":"13:00", "slot_minutes":15}
    availability: Mapped[dict] = mapped_column(JSON, default=lambda: {"days": [0, 1, 2, 3, 4, 5], "start": "10:00", "end": "13:00", "slot_minutes": 15})
    user: Mapped[User] = relationship(back_populates="doctor")


class ShopProfile(Base):
    __tablename__ = "shop_profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    shop_name: Mapped[str] = mapped_column(String(120))
    license_no: Mapped[str] = mapped_column(String(40))
    hours: Mapped[str] = mapped_column(String(60), default="")
    user: Mapped[User] = relationship(back_populates="shop")


class PartnerProfile(Base):
    __tablename__ = "partner_profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    vehicle: Mapped[str] = mapped_column(String(20), default="bicycle")  # walk | bicycle | motorbike
    id_proof_last4: Mapped[str] = mapped_column(String(4), default="")
    available: Mapped[bool] = mapped_column(Boolean, default=True)
    service_km: Mapped[float] = mapped_column(Float, default=8.0)
    user: Mapped[User] = relationship(back_populates="partner")


class SharedScan(Base):
    """A skin scan the patient chose to share with their doctor (photo + on-device result)."""
    __tablename__ = "shared_scans"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("scn"))
    patient_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    image_path: Mapped[str] = mapped_column(String(300))
    outcome: Mapped[str] = mapped_column(String(32))
    top_class: Mapped[str] = mapped_column(String(16))
    probabilities: Mapped[dict] = mapped_column(JSON, default=dict)
    model_version: Mapped[str] = mapped_column(String(80), default="")
    spot_name: Mapped[str] = mapped_column(String(80), default="")
    note: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Appointment(Base):
    __tablename__ = "appointments"
    # One active booking per doctor per time. A cancelled or missed visit frees its slot for someone else.
    __table_args__ = (
        Index("uq_doctor_slot_active", "doctor_id", "start_at", unique=True,
              sqlite_where=text("status IN ('requested', 'confirmed', 'completed')"),
              postgresql_where=text("status IN ('requested', 'confirmed', 'completed')")),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("apt"))
    patient_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    status: Mapped[str] = mapped_column(String(12), default="requested")  # requested|confirmed|completed|cancelled|no_show
    patient_name: Mapped[str] = mapped_column(String(80))  # may be a family member
    patient_age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reason: Mapped[str] = mapped_column(String(500), default="")
    scan_id: Mapped[str | None] = mapped_column(ForeignKey("shared_scans.id", ondelete="SET NULL"), nullable=True)
    auto_send_rx: Mapped[bool] = mapped_column(Boolean, default=True)  # consent: send prescription to nearby shops
    mode: Mapped[str] = mapped_column(String(10), default="in_person")  # in_person | video
    video_room: Mapped[str | None] = mapped_column(String(200), nullable=True)  # set when a video visit is confirmed
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # Telemedicine Practice Guidelines 2020
    token_no: Mapped[int | None] = mapped_column(Integer, nullable=True)  # queue number for this doctor on that day
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    patient: Mapped[User] = relationship(foreign_keys=[patient_id])
    doctor: Mapped[User] = relationship(foreign_keys=[doctor_id])
    scan: Mapped[SharedScan | None] = relationship()


class Prescription(Base):
    __tablename__ = "prescriptions"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("rx"))
    appointment_id: Mapped[str] = mapped_column(ForeignKey("appointments.id", ondelete="CASCADE"), index=True)
    doctor_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    diagnosis_note: Mapped[str] = mapped_column(Text, default="")  # visible to patient + doctor only
    advice: Mapped[str] = mapped_column(Text, default="")
    file_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    radius_km: Mapped[float] = mapped_column(Float, default=0)  # 0 = not sent to shops yet
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    items: Mapped[list["RxItem"]] = relationship(cascade="all, delete-orphan", order_by="RxItem.position")
    appointment: Mapped[Appointment] = relationship()
    requests: Mapped[list["PharmacyRequest"]] = relationship(back_populates="prescription", cascade="all, delete-orphan")


class RxItem(Base):
    __tablename__ = "rx_items"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("itm"))
    prescription_id: Mapped[str] = mapped_column(ForeignKey("prescriptions.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    name: Mapped[str] = mapped_column(String(120))
    strength: Mapped[str] = mapped_column(String(40), default="")
    form: Mapped[str] = mapped_column(String(20), default="")  # tablet | cream | ...
    dose: Mapped[str] = mapped_column(String(60), default="")  # "1-0-1 after food"
    days: Mapped[int] = mapped_column(Integer, default=0)
    quantity: Mapped[str] = mapped_column(String(30), default="")
    restricted: Mapped[bool] = mapped_column(Boolean, default=False)  # Schedule X / narcotic: pickup only


class PharmacyRequest(Base):
    """One prescription offered to one nearby shop."""
    __tablename__ = "pharmacy_requests"
    __table_args__ = (UniqueConstraint("prescription_id", "shop_id", name="uq_rx_shop"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("req"))
    prescription_id: Mapped[str] = mapped_column(ForeignKey("prescriptions.id", ondelete="CASCADE"), index=True)
    shop_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    distance_km: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(12), default="pending")  # pending|responded|declined|chosen|closed
    available: Mapped[dict] = mapped_column(JSON, default=dict)  # {rx_item_id: bool}
    total_price: Mapped[int | None] = mapped_column(Integer, nullable=True)  # rupees
    note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    prescription: Mapped[Prescription] = relationship(back_populates="requests")
    shop: Mapped[User] = relationship()


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("ord"))
    prescription_id: Mapped[str] = mapped_column(ForeignKey("prescriptions.id"), index=True)
    request_id: Mapped[str] = mapped_column(ForeignKey("pharmacy_requests.id"), unique=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    shop_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    mode: Mapped[str] = mapped_column(String(10))  # pickup | delivery
    status: Mapped[str] = mapped_column(String(16), default="placed")  # placed|ready|out_for_delivery|completed|cancelled
    medicine_total: Mapped[int | None] = mapped_column(Integer, nullable=True)
    delivery_fee: Mapped[int] = mapped_column(Integer, default=0)
    address: Mapped[str] = mapped_column(String(300), default="")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    pickup_code: Mapped[str] = mapped_column(String(4), default=code4)  # whoever collects shows it to the shop
    delivery_code: Mapped[str] = mapped_column(String(4), default=code4)  # patient gives it to the partner
    payment: Mapped[str] = mapped_column(String(10), default="cash")  # cash | upi (recorded, no gateway yet)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    request: Mapped[PharmacyRequest] = relationship()
    delivery: Mapped["Delivery | None"] = relationship(back_populates="order", uselist=False, cascade="all, delete-orphan")
    shop: Mapped[User] = relationship(foreign_keys=[shop_id])
    patient: Mapped[User] = relationship(foreign_keys=[patient_id])


class Delivery(Base):
    __tablename__ = "deliveries"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("job"))
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), unique=True)
    partner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(12), default="waiting")  # waiting (shop preparing)|open|assigned|picked_up|delivered|cancelled
    distance_km: Mapped[float] = mapped_column(Float)
    fee: Mapped[int] = mapped_column(Integer)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    picked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    order: Mapped[Order] = relationship(back_populates="delivery")


class Notification(Base):
    """Rendered in the user's language by the web app from `kind` + `data`."""
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    link: Mapped[str] = mapped_column(String(200), default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Message(Base):
    """Chat between patient and doctor about one appointment."""
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    appointment_id: Mapped[str] = mapped_column(ForeignKey("appointments.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Review(Base):
    """A patient's rating of a completed visit (one per appointment)."""
    __tablename__ = "reviews"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("rev"))
    appointment_id: Mapped[str] = mapped_column(ForeignKey("appointments.id", ondelete="CASCADE"), unique=True)
    doctor_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    stars: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    action: Mapped[str] = mapped_column(String(40))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(40))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class OtpCode(Base):
    """One-time code sent to a phone (or email). Only a hash is stored; 5 minutes, 3 attempts."""
    __tablename__ = "otp_codes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    target: Mapped[str] = mapped_column(String(120), index=True)  # normalised phone or email
    purpose: Mapped[str] = mapped_column(String(10))  # signup | login | reset
    code_hash: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SupportTicket(Base):
    """A question or complaint from the Support page (or a grievance under the IT Rules 2021)."""
    __tablename__ = "support_tickets"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("tkt"))
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    contact: Mapped[str] = mapped_column(String(120))  # phone or email to reply to
    category: Mapped[str] = mapped_column(String(20))  # account | booking | medicines | delivery | skin_check | privacy | grievance | other
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), default="open")  # open | answered | closed
    reply: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
