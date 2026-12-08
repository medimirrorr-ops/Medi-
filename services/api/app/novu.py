"""Novu: sends every MediMirror notification to Novu as well (the in-app inbox in the portals, email, and any
channel added in Novu later), next to MediMirror's own notification list, which keeps working without Novu.

- Off unless NOVU_SECRET_KEY is set. Nothing is sent in tests or local runs by default.
- Sent only after the database commit succeeds (a rolled-back request sends nothing), from a background thread
  with a short timeout: Novu being slow or down never slows or breaks a request.
- What Novu receives is exactly what the in-app notice holds (the kind, a link, and the same few fields, already
  limited per role: shops never get diagnoses, partners never get medicine names), plus the person's account id,
  first name, language and, if they gave one and NOVU_SEND_EMAIL=1, their email. No phone numbers, no health data.
- The words are written by the workflow in the web app (apps/web/src/app/api/novu/route.ts), in the person's
  language, from the same translations the app uses.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
from concurrent.futures import ThreadPoolExecutor

import requests
from sqlalchemy import event
from sqlalchemy.orm import Session

from .config import settings
from .models import User

log = logging.getLogger("medimirror.novu")
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="novu")
OUTBOX = "novu_outbox"


def enabled() -> bool:
    return bool(settings.novu_secret_key)


def subscriber_hash(subscriber_id: str) -> str:
    """HMAC that proves to Novu's inbox that this browser may read this subscriber's notifications."""
    return hmac.new(settings.novu_secret_key.encode(), subscriber_id.encode(), hashlib.sha256).hexdigest()


def inbox_config(u: User) -> dict | None:
    """For the web app's inbox (returned with the signed-in account)."""
    if not (enabled() and settings.novu_app_id):
        return None
    return {
        "app_id": settings.novu_app_id, "subscriber_id": u.id, "hash": subscriber_hash(u.id),
        "api_url": settings.novu_api_url, "socket_url": settings.novu_socket_url,
    }


def _clean(v):
    return v if isinstance(v, (str, int, float, bool)) or v is None else str(v)


def event_for(u: User, kind: str, link: str, data: dict) -> dict:
    to: dict = {"subscriberId": u.id, "firstName": (u.name or "").split(" ")[0][:40], "locale": u.lang or "en"}
    if settings.novu_send_email and u.email:
        to["email"] = u.email
    return {
        "name": settings.novu_workflow,
        "to": to,
        "payload": {
            "kind": kind,
            "lang": u.lang or "en",
            "url": f"{settings.site_url}{link}" if link.startswith("/") else (link or settings.site_url),
            "data": {k: _clean(v) for k, v in data.items()},
        },
    }


def queue(db: Session, user_id: str, kind: str, link: str, data: dict) -> None:
    """Called by notify(): remember the event; it is sent when the transaction commits."""
    if not enabled():
        return
    u = db.get(User, user_id)
    if u is None or not u.active:
        return
    db.info.setdefault(OUTBOX, []).append(event_for(u, kind, link, data))


def send(evt: dict) -> bool:
    try:
        r = requests.post(
            f"{settings.novu_api_url}/v1/events/trigger",
            json=evt,
            headers={"Authorization": f"ApiKey {settings.novu_secret_key}", "Content-Type": "application/json"},
            timeout=6,
        )
        if r.status_code >= 300:
            log.warning("novu: trigger %s failed with %s", evt["payload"]["kind"], r.status_code)
            return False
        return True
    except requests.RequestException as e:
        log.warning("novu: unreachable (%s)", type(e).__name__)
        return False


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    for evt in session.info.pop(OUTBOX, []):
        _pool.submit(send, evt)


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop(OUTBOX, None)
