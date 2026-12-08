"""Encryption at rest for uploaded files (shared skin photos, prescription scans): AES-256-GCM.

Key: FILE_ENCRYPTION_KEY (32 random bytes, base64). Without a key (development only) files are stored as-is and
marked so; production refuses to start without one (see config.py).
"""
from __future__ import annotations

import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import settings

MAGIC = b"MMENC1\n"


def seal(data: bytes, aad: bytes = b"") -> bytes:
    key = settings.file_key
    if key is None:
        return data
    nonce = os.urandom(12)
    return MAGIC + nonce + AESGCM(key).encrypt(nonce, data, aad or None)


def unseal(blob: bytes, aad: bytes = b"") -> bytes:
    if not blob.startswith(MAGIC):
        return blob  # stored before encryption was configured (development)
    key = settings.file_key
    if key is None:
        raise RuntimeError("File is encrypted but FILE_ENCRYPTION_KEY is not set.")
    body = blob[len(MAGIC):]
    return AESGCM(key).decrypt(body[:12], body[12:], aad or None)
