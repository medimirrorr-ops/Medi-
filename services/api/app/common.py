"""Helpers shared by the care-network routes."""
from __future__ import annotations

import io
import ipaddress
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import HTTPException, Request, UploadFile
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError
from sqlalchemy.orm import Session

from . import novu
from .config import settings
from .crypto import seal, unseal
from .models import Notification, User

IST = timezone(timedelta(hours=5, minutes=30))
UPLOAD_DIR = Path(settings.upload_dir).resolve()
MAX_UPLOAD = 8 * 1024 * 1024
RATE = settings.rate_limit_per_min


# ── client address (behind the web app's proxy, trust X-Forwarded-For only from known proxies) ──
_PROXIES = [ipaddress.ip_network(p, strict=False) for p in settings.trusted_proxies]


def _trusted(addr: str) -> bool:
    try:
        ip = ipaddress.ip_address(addr)
    except ValueError:
        return False
    return any(ip in net for net in _PROXIES)


def client_ip(request: Request) -> str:
    """TRUSTED_PROXIES holds addresses or CIDR ranges (e.g. 172.16.0.0/12 for the Docker network)."""
    peer = request.client.host if request.client else "unknown"
    if not _trusted(peer):
        return peer
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    for h in reversed(hops):  # rightmost address that is not one of our own proxies
        if not _trusted(h):
            return h
    return peer


# ── rate limit (per client IP, in memory; use a shared store such as Redis with several API instances) ──
_hits: dict[str, deque] = defaultdict(deque)


def _limit(key: str, per_min: int) -> None:
    t = time.monotonic()
    q = _hits[key]
    while q and t - q[0] > 60:
        q.popleft()
    if len(q) >= per_min:
        raise HTTPException(429, "Too many requests. Try again in a minute.")
    q.append(t)


def rate_limit(request: Request):
    _limit(client_ip(request), RATE)


def strict_rate_limit(request: Request):
    """For expensive or abusable endpoints (sign up, log in, AI assistant)."""
    _limit("strict:" + client_ip(request), max(5, RATE // 6))


# ── time ────────────────────────────────────────────────────────────────────
def to_utc_naive(dt: datetime) -> datetime:
    """All datetimes are stored as naive UTC (portable across SQLite and Postgres)."""
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


# ── people ──────────────────────────────────────────────────────────────────
def normalize_phone(raw: str) -> str:
    p = re.sub(r"[\s\-()]", "", raw or "")
    if p.startswith("+91"):
        p = p[3:]
    elif p.startswith("91") and len(p) == 12:
        p = p[2:]
    elif p.startswith("0") and len(p) == 11:
        p = p[1:]
    if not re.fullmatch(r"[6-9]\d{9}", p):
        raise HTTPException(422, "Enter a 10-digit Indian mobile number.")
    return p


def first_name(name: str) -> str:
    return (name or "").strip().split(" ")[0]


def area_of(u: User | None) -> str:
    """Coarse area shown before a party is chosen: pincode only."""
    return (u.pincode or "") if u else ""


# ── notifications ──────────────────────────────────────────────────────────
def notify(db: Session, user_id: str, kind: str, link: str = "", **data) -> None:
    db.add(Notification(user_id=user_id, kind=kind, link=link, data=data))
    novu.queue(db, user_id, kind, link, data)  # also to Novu (inbox, email), after the commit; off unless configured


# ── uploads (never served publicly; only through authorised routes) ──────────
MEDIA = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".pdf": "application/pdf"}


def _sniff(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data.startswith(b"%PDF-"):
        return ".pdf"
    return None


MAX_SIDE = 2000


def _clean_image(data: bytes) -> bytes:
    """Re-encode images: drops EXIF (which can hold GPS location and phone model) and anything hidden after the image."""
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.width * im.height > 40_000_000:  # checked from the header, before the pixels are decoded
                raise HTTPException(413, "Image is too large.")
            im.load()
            rgb = im.convert("RGB")
            rgb.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)  # a 2000 px side is plenty for a doctor; saves space
            out = io.BytesIO()
            rgb.save(out, "JPEG", quality=88, optimize=True)
            return out.getvalue()
    except (UnidentifiedImageError, OSError):
        raise HTTPException(400, "This image file could not be read.")


async def save_upload(file: UploadFile, kind: str, allow_pdf: bool = False) -> str:
    """Validate, clean, encrypt and store a file. Returns its path relative to UPLOAD_DIR."""
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File is larger than 8 MB.")
    ext = _sniff(data)
    if ext is None or (ext == ".pdf" and not allow_pdf):
        raise HTTPException(400, "Upload a JPEG, PNG or WebP image" + (" or a PDF." if allow_pdf else "."))
    if ext != ".pdf":
        data, ext = _clean_image(data), ".jpg"
    rel = f"{kind}/{secrets.token_hex(16)}{ext}"
    path = UPLOAD_DIR / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(seal(data, aad=rel.encode()))
    return rel


def _resolve(stored: str) -> tuple[Path, str]:
    p = Path(stored)
    if p.is_absolute():  # rows written before paths became relative
        return p, p.name
    full = (UPLOAD_DIR / p).resolve()
    if UPLOAD_DIR not in full.parents:
        raise HTTPException(404, "File not found.")
    return full, stored


def read_upload(stored: str) -> bytes:
    path, rel = _resolve(stored)
    if not path.is_file():
        raise HTTPException(404, "File not found.")
    return unseal(path.read_bytes(), aad=rel.encode())


def delete_upload(stored: str | None) -> None:
    if stored:
        try:
            _resolve(stored)[0].unlink(missing_ok=True)
        except HTTPException:
            pass


def file_response(stored: str) -> Response:
    """Serve a private file: never cached, never sniffed, PDFs sandboxed so embedded scripts cannot run."""
    return Response(
        read_upload(stored),
        media_type=MEDIA.get(Path(stored).suffix, "application/octet-stream"),
        headers={"Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox", "Content-Disposition": "inline"},
    )
