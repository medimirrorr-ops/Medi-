"""One-time codes for "forgot password" and for confirming account deletion (log-in and sign-up use none).

Only a salted SHA-256 of the code is stored. A code lasts 5 minutes, allows 3 attempts, and a new one can be asked
for once a minute per number. Delivery is free: OTP_CHANNEL=console logs the code (development; the API also echoes
it so the app can be used without SMS), OTP_CHANNEL=email sends it over SMTP to the account's email address.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
import smtplib
from datetime import timedelta
from email.message import EmailMessage

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .common import utcnow
from .config import settings
from .models import OtpCode

log = logging.getLogger("medimirror.otp")
TTL = timedelta(minutes=5)
RESEND_AFTER = timedelta(seconds=60)
MAX_ATTEMPTS = 3
PURPOSES = ("reset",)


def _hash(target: str, purpose: str, code: str) -> str:
    key = (settings.jwt_secret or "dev").encode()
    return hmac.new(key, f"{purpose}:{target}:{code}".encode(), hashlib.sha256).hexdigest()


def _send(target: str, email: str | None, code: str, purpose: str) -> None:
    text = f"Your MediMirror code is {code}. It is valid for 5 minutes. Do not share it with anyone."
    if settings.otp_channel == "email":
        if not email:
            raise HTTPException(422, "This account has no email address for codes. Log in with your password.")
        msg = EmailMessage()
        msg["Subject"], msg["From"], msg["To"] = "Your MediMirror code", settings.smtp_from, email
        msg.set_content(text)
        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
                s.starttls()
                if settings.smtp_user:
                    s.login(settings.smtp_user, settings.smtp_password)
                s.send_message(msg)
        except (OSError, smtplib.SMTPException) as e:
            log.error("OTP email failed: %s", type(e).__name__)
            raise HTTPException(503, "The code could not be sent. Try again in a minute.")
        return
    # console: development only (check-config refuses it in production)
    shown = target.split("|")[0]
    log.warning("OTP for %s (%s): %s", shown[-4:].rjust(len(shown), "*"), purpose, code)


def issue(db: Session, target: str, purpose: str, email: str | None = None) -> dict:
    """Create and send a code. Returns {"sent": True} plus "dev_code" outside production with the console channel."""
    assert purpose in PURPOSES
    last = db.scalar(select(OtpCode).where(OtpCode.target == target, OtpCode.purpose == purpose).order_by(OtpCode.id.desc()))
    if last and last.created_at > utcnow() - RESEND_AFTER and last.used_at is None:
        raise HTTPException(429, "A code was sent less than a minute ago. Please wait before asking again.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(OtpCode(target=target, purpose=purpose, code_hash=_hash(target, purpose, code), expires_at=utcnow() + TTL))
    db.commit()
    _send(target, email, code, purpose)
    out: dict = {"sent": True, "channel": settings.otp_channel, "expires_in": int(TTL.total_seconds())}
    if settings.otp_dev_echo:
        out["dev_code"] = code
    return out


def check(db: Session, target: str, purpose: str, code: str) -> None:
    """Raise 401 unless the code is right, unused, in time and within the attempt limit. Marks it used."""
    row = db.scalar(select(OtpCode).where(OtpCode.target == target, OtpCode.purpose == purpose, OtpCode.used_at.is_(None))
                    .order_by(OtpCode.id.desc()))
    wrong = HTTPException(401, "The code is wrong or has expired. Ask for a new code.")
    if not row or row.expires_at < utcnow() or row.attempts >= MAX_ATTEMPTS:
        raise wrong
    if not hmac.compare_digest(row.code_hash, _hash(target, purpose, (code or "").strip())):
        row.attempts += 1
        db.commit()
        raise wrong
    row.used_at = utcnow()
    db.commit()


def purge(db: Session) -> int:
    """Delete codes older than a day (called by the daily `purge` command)."""
    n = db.query(OtpCode).filter(OtpCode.created_at < utcnow() - timedelta(days=1)).delete()
    db.commit()
    return n
