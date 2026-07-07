"""Coarse geocoding for donor matching (SRS v6 §2 row 6 → Nominatim; v3 §3.2 privacy rule).

Two implementations behind one interface:
- NominatimGeocoder: live OpenStreetMap lookup (free tier, polite usage headers).
- OfflineBDGeocoder: built-in centroid table for Bangladesh districts/areas so
  the feature is fully demonstrable without network access.

Privacy invariant, enforced by design: this module only ever handles COARSE
area names (thana/district). Exact addresses never reach it, so an exact
location can never leave the server.
"""
from __future__ import annotations

import json
import math
from abc import ABC, abstractmethod
from urllib import error as urlerror
from urllib import parse as urlparse
from urllib import request as urlrequest


class Geocoder(ABC):
    @abstractmethod
    def locate_area(self, area: str) -> tuple[float, float] | None:
        """Return (lat, lon) centroid for a coarse area name, or None."""


# Coarse centroids for demo coverage — extendable data, not code.
_BD_AREAS: dict[str, tuple[float, float]] = {
    "dhaka": (23.8103, 90.4125), "mirpur": (23.8223, 90.3654),
    "uttara": (23.8759, 90.3795), "dhanmondi": (23.7461, 90.3742),
    "gulshan": (23.7925, 90.4078), "mohammadpur": (23.7574, 90.3593),
    "chattogram": (22.3569, 91.7832), "chittagong": (22.3569, 91.7832),
    "sylhet": (24.8949, 91.8687), "zindabazar": (24.8968, 91.8700),
    "ambarkhana": (24.9046, 91.8664), "shahjalal upazila": (24.9186, 91.8318),
    "kumargaon": (24.9180, 91.8320), "khulna": (22.8456, 89.5403),
    "rajshahi": (24.3745, 88.6042), "barishal": (22.7010, 90.3535),
    "rangpur": (25.7439, 89.2752), "mymensingh": (24.7471, 90.4203),
    "comilla": (23.4607, 91.1809), "cumilla": (23.4607, 91.1809),
    "narayanganj": (23.6238, 90.5000), "gazipur": (23.9999, 90.4203),
    "bogura": (24.8466, 89.3773), "jessore": (23.1667, 89.2167),
    "coxs bazar": (21.4272, 92.0058), "cox's bazar": (21.4272, 92.0058),
}


class OfflineBDGeocoder(Geocoder):
    def __init__(self, table: dict[str, tuple[float, float]] = _BD_AREAS):
        self._table = table

    def locate_area(self, area: str) -> tuple[float, float] | None:
        key = area.strip().lower()
        if key in self._table:
            return self._table[key]
        # tolerate "Mirpur, Dhaka" style input — try each comma part
        for part in (p.strip() for p in key.split(",")):
            if part in self._table:
                return self._table[part]
        return None


class NominatimGeocoder(Geocoder):
    """Live lookup with the offline table as fallback (FR-109 spirit)."""

    def __init__(self, fallback: Geocoder | None = None,
                 user_agent: str = "MediBridgeAI/6.0 (student MVP)"):
        self._fallback = fallback or OfflineBDGeocoder()
        self._user_agent = user_agent

    def locate_area(self, area: str) -> tuple[float, float] | None:
        query = urlparse.urlencode(
            {"q": f"{area}, Bangladesh", "format": "json", "limit": 1})
        req = urlrequest.Request(
            f"https://nominatim.openstreetmap.org/search?{query}",
            headers={"User-Agent": self._user_agent},
        )
        try:
            with urlrequest.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode())
            if data:
                return float(data[0]["lat"]), float(data[0]["lon"])
        except (urlerror.URLError, TimeoutError, KeyError, ValueError, json.JSONDecodeError):
            pass
        return self._fallback.locate_area(area)


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))
