"""Google Sign-In (free): the browser gets an ID token from Google Identity Services, the API verifies it here.

A new Google user is not created at once. They get a signed "ticket" (15 minutes) and finish registration in the
app: role, mobile number (with a code), and the details their role needs. Set GOOGLE_CLIENT_ID to turn it on.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from fastapi import HTTPException

from .config import settings

TICKET_TTL = 15 * 60


def verify_google(credential: str) -> dict:
    """Verify a Google ID token and return its claims (sub, email, email_verified, name). Raises 401."""
    if not settings.google_client_id:
        raise HTTPException(404, "Google sign-in is not turned on.")
    try:
        from google.auth.transport import requests as g_requests
        from google.oauth2 import id_token

        claims = id_token.verify_oauth2_token(credential, g_requests.Request(), settings.google_client_id)
    except Exception:  # invalid signature, wrong audience, expired, network: all mean "not signed in"
        raise HTTPException(401, "Google sign-in failed. Please try again.")
    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com") or not claims.get("sub"):
        raise HTTPException(401, "Google sign-in failed. Please try again.")
    return claims


def _sign(body: bytes) -> str:
    return base64.urlsafe_b64encode(hmac.new((settings.jwt_secret or "dev").encode(), b"g1." + body, hashlib.sha256).digest()).decode().rstrip("=")


def make_ticket(claims: dict) -> str:
    data = {"sub": claims["sub"], "email": claims.get("email") if claims.get("email_verified") else None,
            "name": (claims.get("name") or "")[:80], "exp": int(time.time()) + TICKET_TTL}
    body = base64.urlsafe_b64encode(json.dumps(data, separators=(",", ":")).encode()).rstrip(b"=")
    return body.decode() + "." + _sign(body)


def read_ticket(ticket: str) -> dict:
    try:
        b, sig = ticket.rsplit(".", 1)
        body = b.encode()
        body_padded = body + b"=" * (-len(body) % 4)
        if not hmac.compare_digest(sig, _sign(body)):
            raise ValueError
        data = json.loads(base64.urlsafe_b64decode(body_padded))
        if data["exp"] < time.time():
            raise ValueError
        return data
    except (ValueError, KeyError, json.JSONDecodeError):
        raise HTTPException(401, "Your Google sign-in has expired. Please sign in with Google again.")
