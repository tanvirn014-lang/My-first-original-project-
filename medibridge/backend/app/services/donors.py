"""Blood-donor matching (SRS v3 feature line, v6 §2 row 6 for geocoding).

Matching happens on coarse area centroids only; a patient searching sees each
donor's area and distance between AREA centroids, never anyone's exact point.
Contact numbers are stored masked — reveal happens out-of-band after mutual
consent (out of MVP scope, noted for launch).
"""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.orm import Session

from ..persistence.db import Donor
from .geocoding import Geocoder, haversine_km

BLOOD_GROUPS = ("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-")

# Who can RECEIVE from whom (recipient -> compatible donor groups). Data, not logic.
COMPATIBILITY: dict[str, tuple[str, ...]] = {
    "O-": ("O-",),
    "O+": ("O-", "O+"),
    "A-": ("O-", "A-"),
    "A+": ("O-", "O+", "A-", "A+"),
    "B-": ("O-", "B-"),
    "B+": ("O-", "O+", "B-", "B+"),
    "AB-": ("O-", "A-", "B-", "AB-"),
    "AB+": BLOOD_GROUPS,
}

_DEMO_DONORS = (
    ("Rafi", "O+", "Zindabazar"), ("Nusrat", "O-", "Ambarkhana"),
    ("Sabbir", "A+", "Sylhet"), ("Mitu", "B+", "Zindabazar"),
    ("Arif", "AB+", "Sylhet"), ("Tania", "O+", "Kumargaon"),
    ("Hasan", "B-", "Dhaka"), ("Farzana", "A-", "Mirpur"),
    ("Rakib", "O+", "Uttara"), ("Shorna", "AB-", "Dhanmondi"),
    ("Imran", "B+", "Chattogram"), ("Priya", "A+", "Khulna"),
)


@dataclass(frozen=True)
class DonorMatch:
    display_name: str
    blood_group: str
    area: str
    distance_km: float
    contact_masked: str


class DonorService:
    def __init__(self, geocoder: Geocoder):
        self._geocoder = geocoder

    def seed_demo(self, session: Session) -> int:
        if session.query(Donor).count() > 0:
            return 0
        count = 0
        for idx, (name, group, area) in enumerate(_DEMO_DONORS):
            centroid = self._geocoder.locate_area(area)
            if centroid is None:
                continue
            session.add(Donor(
                display_name=name, blood_group=group, area=area,
                area_lat=centroid[0], area_lon=centroid[1],
                contact_masked=f"017****{5600 + idx:04d}",
            ))
            count += 1
        session.commit()
        return count

    def register(self, session: Session, *, display_name: str, blood_group: str,
                 area: str, phone: str) -> dict:
        if blood_group not in BLOOD_GROUPS:
            return {"ok": False, "error": f"Blood group must be one of {', '.join(BLOOD_GROUPS)}"}
        centroid = self._geocoder.locate_area(area)
        if centroid is None:
            return {"ok": False,
                    "error": "Area not recognized — use a district or thana name (e.g. Sylhet, Mirpur)."}
        digits = "".join(ch for ch in phone if ch.isdigit())
        masked = f"{digits[:3]}****{digits[-4:]}" if len(digits) >= 7 else "hidden"
        session.add(Donor(display_name=display_name.strip()[:30] or "Anonymous",
                          blood_group=blood_group, area=area.strip().title(),
                          area_lat=centroid[0], area_lon=centroid[1],
                          contact_masked=masked))
        session.commit()
        return {"ok": True, "area_resolved": area.strip().title()}

    def find_matches(self, session: Session, *, blood_group: str, area: str,
                     max_km: float = 60, limit: int = 8) -> dict:
        if blood_group not in COMPATIBILITY:
            return {"ok": False, "error": "Unknown blood group."}
        centroid = self._geocoder.locate_area(area)
        if centroid is None:
            return {"ok": False,
                    "error": "Area not recognized — try a district or thana name."}
        compatible = COMPATIBILITY[blood_group]
        matches: list[DonorMatch] = []
        for donor in session.query(Donor).filter(Donor.available.is_(True)).all():
            if donor.blood_group not in compatible:
                continue
            dist = haversine_km(centroid, (donor.area_lat, donor.area_lon))
            if dist <= max_km:
                matches.append(DonorMatch(donor.display_name, donor.blood_group,
                                          donor.area, round(dist, 1),
                                          donor.contact_masked))
        matches.sort(key=lambda m: m.distance_km)
        return {
            "ok": True,
            "compatible_groups": list(compatible),
            "matches": [m.__dict__ for m in matches[:limit]],
            "privacy_note": "Distances are between area centres only — exact locations are never stored or shared.",
        }
