"""Passwords (scrypt), session tokens (HS256 JWT, stdlib only) and role guards."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import AuditLog, User

log = logging.getLogger("medimirror")
COOKIE = "mm_session"
TTL = settings.session_days * 24 * 3600

_secret = settings.jwt_secret
if not _secret:  # development only: production refuses to start without JWT_SECRET (config.py)
    _secret = secrets.token_hex(32)
    log.warning("JWT_SECRET not set: using a random secret, sessions end when the server restarts")
SECRET = _secret.encode()

# Passwords people pick first; refused outright. Extend from a breached-password list in production.
COMMON = {"12345678", "123456789", "1234567890", "password", "password1", "qwerty123", "11111111", "00000000",
          "87654321", "abcd1234", "iloveyou", "india123", "admin123", "welcome1", "password@123", "abc12345"}


def password_problem(pw: str, phone: str = "", name: str = "") -> str | None:
    """Why a new password is not acceptable, or None. Long and simple beats short and complex for our users."""
    if len(pw) < 8:
        return "Use at least 8 characters."
    if pw.lower() in COMMON or len(set(pw)) < 4:
        return "This password is too easy to guess. Try a short sentence or a mix of words and numbers."
    digits = re.sub(r"\D", "", pw)
    if phone and phone in digits:
        return "Do not use your mobile number in the password."
    if name and len(name) >= 4 and name.lower().replace(" ", "") in pw.lower():
        return "Do not use your name in the password."
    return None


# ── passwords ──────────────────────────────────────────────────────────────
def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${salt.hex()}${dk.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, dk = stored.split("$")
        got = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=len(dk) // 2)
        return hmac.compare_digest(got.hex(), dk)
    except Exception:  # noqa: BLE001
        return False


# ── tokens ─────────────────────────────────────────────────────────────────
def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_token(user: User) -> str:
    head = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    now = int(time.time())
    # "ver" lets us end every session of a user at once (password change, "log out everywhere", deletion).
    body = _b64(json.dumps({"sub": user.id, "role": user.role, "ver": user.token_version or 0, "iat": now, "exp": now + TTL}).encode())
    sig = _b64(hmac.new(SECRET, f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{head}.{body}.{sig}"


def read_token(token: str) -> dict | None:
    try:
        head, body, sig = token.split(".")
        want = _b64(hmac.new(SECRET, f"{head}.{body}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, want):
            return None
        claims = json.loads(_unb64(body))
        return claims if claims.get("exp", 0) > time.time() else None
    except Exception:  # noqa: BLE001
        return None


# ── dependencies ───────────────────────────────────────────────────────────
def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(COOKIE)
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:]
    claims = read_token(token) if token else None
    if not claims:
        return None
    user = db.get(User, claims["sub"])
    if not user or not user.active or claims.get("ver", 0) != (user.token_version or 0):
        return None
    return user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, "Please log in.")
    return user


def role(*roles: str, verified: bool = False):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "This page is for another kind of account.")
        if verified and not user.verified:
            raise HTTPException(403, "Your account is waiting for verification.")
        return user

    return dep


def audit(db: Session, actor: User | None, action: str, entity: str, entity_id: str) -> None:
    db.add(AuditLog(actor_id=actor.id if actor else None, action=action, entity=entity, entity_id=entity_id))
