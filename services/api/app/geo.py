"""Distances and delivery pricing."""
from __future__ import annotations

import math

RADII_KM = (5.0, 10.0, 20.0)  # prescription broadcast widens through these
FEE_BASE = 20  # rupees
FEE_PER_KM = 8


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def delivery_fee(km: float) -> int:
    return int(round(FEE_BASE + FEE_PER_KM * max(km, 0.5)))


def has_location(u) -> bool:
    return u is not None and u.lat is not None and u.lng is not None
