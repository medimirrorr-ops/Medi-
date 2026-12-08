"""Operations commands (run from services/api).

  python -m app.cli pending                 list doctors, shops and partners waiting for verification
  python -m app.cli verify 98XXXXXXXX       mark an account verified after checking its registration / licence
  python -m app.cli unverify 98XXXXXXXX
  python -m app.cli demo                    create clearly-labelled DEMO accounts around one village (dev only)
  python -m app.cli create-admin 98XXXXXXXX "Name"   create an admin (password from MM_ADMIN_PASSWORD or a prompt)
  python -m app.cli purge                   delete shared scan photos older than SCAN_RETENTION_DAYS (run daily)
  python -m app.cli gen-secrets             print fresh JWT_SECRET and FILE_ENCRYPTION_KEY values for .env
  python -m app.cli check-config            list what is missing for a production start
"""
from __future__ import annotations

import base64
import getpass
import os
import secrets
import sys
from datetime import timedelta

from sqlalchemy import select

from . import models  # noqa: F401
from .common import delete_upload, normalize_phone, utcnow
from .config import Settings, settings
from .db import Base, SessionLocal, engine
from .models import CONSENT_VERSION, Appointment, DoctorProfile, PartnerProfile, SharedScan, ShopProfile, User
from .security import audit, hash_password, password_problem


def pending():
    with SessionLocal() as db:
        rows = db.scalars(select(User).where(User.role != "patient", User.verified.is_(False))).all()
        for u in rows:
            extra = u.doctor.registration_no if u.doctor else u.shop.license_no if u.shop else f"ID ..{u.partner.id_proof_last4}" if u.partner else ""
            print(f"{u.role:8} {u.phone}  {u.name:30} {extra}")
        print(f"{len(rows)} pending")


def set_verified(phone: str, value: bool):
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.phone == normalize_phone(phone)))
        if not u:
            sys.exit("no such account")
        u.verified = value
        audit(db, None, "verify" if value else "unverify", "user", u.id)
        db.commit()
        print(f"{u.role} {u.name}: verified={value}")


DEMO_ADMIN_PW = "demo-admin-2026"  # local testing only; demo refuses to run in production
DEMO_PW = "demo-pass-123"
DEMO_MAIL = "medimirror.test"  # reserved test domain: no real mail can ever go there
DEMO_EMAILS = {"9000000001": "patient", "9000000002": "doctor", "9000000003": "doctor2", "9000000004": "shop",
               "9000000005": "shop2", "9000000006": "partner", "9000000009": "admin"}


def demo():
    """Demo accounts near Jhunjhunu, Rajasthan. Names say DEMO; never use in production."""
    base = (28.1289, 75.3995)
    people = [
        ("patient", "9000000001", "DEMO Patient Sunita", (0.0, 0.0), {}),
        ("doctor", "9000000002", "DEMO Dr. Meera Sharma", (0.01, 0.01), {"doctor": DoctorProfile(registration_no="DEMO-RJ-12345", specialty="dermatology",
            qualification="MBBS, MD (Dermatology)", facility="DEMO District Hospital", facility_type="govt_hospital", city="Jhunjhunu", fee=0,
            languages="Hindi, Rajasthani, English", availability={"days": [0, 1, 2, 3, 4, 5, 6], "start": "09:00", "end": "17:00", "slot_minutes": 15})}),
        ("doctor", "9000000003", "DEMO Dr. Arjun Singh", (0.03, -0.02), {"doctor": DoctorProfile(registration_no="DEMO-RJ-67890", specialty="general",
            qualification="MBBS", facility="DEMO PHC Bagar", facility_type="phc", city="Bagar", fee=0, languages="Hindi, Rajasthani")}),
        ("shop", "9000000004", "DEMO Shyam", (0.008, 0.004), {"shop": ShopProfile(shop_name="DEMO Shyam Medical Store", license_no="DEMO-DL-111", hours="8am-10pm")}),
        ("shop", "9000000005", "DEMO Gupta", (-0.015, 0.012), {"shop": ShopProfile(shop_name="DEMO Gupta Pharmacy", license_no="DEMO-DL-222", hours="9am-9pm")}),
        ("partner", "9000000006", "DEMO Ravi (delivery)", (0.004, -0.003), {"partner": PartnerProfile(vehicle="motorbike", id_proof_last4="1234")}),
    ]
    if settings.production:
        sys.exit("demo accounts are for local testing only")
    people.append(("admin", "9000000009", "DEMO Admin", (0.0, 0.0), {}))
    with SessionLocal() as db:
        for role, phone, name, (dla, dln), prof in people:
            pw = DEMO_ADMIN_PW if role == "admin" else DEMO_PW
            email = f"{DEMO_EMAILS[phone]}@{DEMO_MAIL}"
            if u := db.scalar(select(User).where(User.phone == phone)):
                u.email = email
                # Already there: make sure the listed password works and nothing blocks a first look.
                u.password_hash, u.verified, u.active = hash_password(pw), True, True
                u.failed_logins, u.locked_until, u.lang = 0, None, "en"
                u.consent_version, u.consent_at = CONSENT_VERSION, utcnow()
                continue
            db.add(User(role=role, phone=phone, name=name, email=email, password_hash=hash_password(pw), verified=True, lang="en",
                        consent_version=CONSENT_VERSION, consent_at=utcnow(),
                        lat=base[0] + dla, lng=base[1] + dln, pincode="333001", address=f"{name}, Jhunjhunu", **prof))
        db.commit()
    print(f"demo accounts ready. Log in with the email (or the number) and the password:")
    for phone, who in DEMO_EMAILS.items():
        print(f"  {who + '@' + DEMO_MAIL:<28} {phone}  {DEMO_ADMIN_PW if who == 'admin' else DEMO_PW}")


def create_admin(phone: str, name: str):
    try:
        phone = normalize_phone(phone)
    except Exception:  # noqa: BLE001
        sys.exit("phone must be a 10-digit Indian mobile number")
    pw = os.getenv("MM_ADMIN_PASSWORD") or getpass.getpass("Admin password (min 10 chars): ")
    if len(pw) < 10 or (problem := password_problem(pw, phone, name)):
        sys.exit(problem if len(pw) >= 10 else "admin password must be at least 10 characters")
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.phone == phone)):
            sys.exit("an account with this phone already exists")
        u = User(role="admin", phone=phone, name=name, password_hash=hash_password(pw), verified=True,
                 consent_version=CONSENT_VERSION, consent_at=utcnow())
        db.add(u)
        db.flush()
        audit(db, None, "create_admin", "user", u.id)
        db.commit()
    print(f"admin {name} created; sign in at /login and open /admin")


def purge():
    """Storage limitation (DPDP Act 2023): shared photos are kept only as long as needed for care."""
    cutoff = utcnow() - timedelta(days=settings.scan_retention_days)
    with SessionLocal() as db:
        old = db.scalars(select(SharedScan).where(SharedScan.created_at < cutoff)).all()
        for s in old:
            delete_upload(s.image_path)
            for a in db.scalars(select(Appointment).where(Appointment.scan_id == s.id)).all():
                a.scan_id = None
            db.delete(s)
        if old:
            audit(db, None, "purge_scans", "shared_scan", str(len(old)))
        db.commit()
        from .otp import purge as purge_codes
        codes = purge_codes(db)
    print(f"deleted {len(old)} shared scans older than {settings.scan_retention_days} days and {codes} old sign-in codes")


def gen_secrets():
    print("# paste into services/api/.env (never commit it)")
    print(f"JWT_SECRET={secrets.token_urlsafe(48)}")
    print(f"FILE_ENCRYPTION_KEY={base64.b64encode(secrets.token_bytes(32)).decode()}")


def check_config():
    problems = Settings(env="production").check()
    print("\n".join(f"- {p}" for p in problems) if problems else "production settings look complete")
    print(f"AI assistant: {'on (' + settings.assistant_model + ')' if settings.anthropic_api_key else 'off (ANTHROPIC_API_KEY not set; help topics only)'}")


if __name__ == "__main__":
    cmd = sys.argv[1:] or ["pending"]
    if cmd[0] == "gen-secrets":
        gen_secrets()
        sys.exit()
    if cmd[0] == "check-config":
        check_config()
        sys.exit()
    Base.metadata.create_all(engine)
    if cmd[0] == "pending":
        pending()
    elif cmd[0] in ("verify", "unverify") and len(cmd) == 2:
        set_verified(cmd[1], cmd[0] == "verify")
    elif cmd[0] == "demo":
        demo()
    elif cmd[0] == "create-admin" and len(cmd) == 3:
        create_admin(cmd[1], cmd[2])
    elif cmd[0] == "purge":
        purge()
    else:
        print(__doc__)
