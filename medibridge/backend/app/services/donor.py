"""Blood-donor matching (SRS §2 row 6; privacy rule from v3 §3.2 / v6 §5.2).

Privacy by construction: DonorProfile has no exact-address column, and the
match API returns only blood group + coarse area + an in-app contact flag.
The patient's own address is never read by this service.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..persistence.db import DonorProfile, Patient
from .geocoding import Geocoder, OfflineBDGeocoder, haversine_km

BLOOD_GROUPS = ("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-")

# Who can receive from whom (recipient -> compatible donor groups)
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


class DonorService:
    def __init__(self, geocoder: Geocoder | None = None):
        # Offline centroid table by default; NominatimGeocoder in deployment.
        self._geocoder = geocoder or OfflineBDGeocoder()

    def register(self, db: Session, patient: Patient, *, blood_group: str,
                 area: str, available: bool = True) -> dict:
        blood_group = blood_group.strip().upper()
        if blood_group not in BLOOD_GROUPS:
            raise ValueError(f"Blood group must be one of {', '.join(BLOOD_GROUPS)}")
        profile = db.query(DonorProfile).filter_by(patient_id=patient.id).first()
        if profile is None:
            profile = DonorProfile(patient_id=patient.id, blood_group=blood_group,
                                   area=area.strip(), available=available)
            db.add(profile)
        else:
            profile.blood_group, profile.area, profile.available = blood_group, area.strip(), available
        db.commit()
        return self._public(profile, own=True)

    def my_profile(self, db: Session, patient: Patient) -> dict | None:
        profile = db.query(DonorProfile).filter_by(patient_id=patient.id).first()
        return self._public(profile, own=True) if profile else None

    def match(self, db: Session, *, needed_group: str, area: str | None = None) -> list[dict]:
        needed_group = needed_group.strip().upper()
        compatible = COMPATIBILITY.get(needed_group)
        if compatible is None:
            raise ValueError(f"Blood group must be one of {', '.join(BLOOD_GROUPS)}")
        query = db.query(DonorProfile).filter(
            DonorProfile.available.is_(True),
            DonorProfile.blood_group.in_(compatible))
        donors = query.all()
        origin = self._geocoder.locate_area(area) if area else None
        results = []
        for d in donors:
            entry = self._public(d)
            if origin:
                dest = self._geocoder.locate_area(d.area)
                if dest:
                    entry["distance_km"] = round(haversine_km(origin, dest), 1)
            results.append(entry)
        if area:
            needle = area.strip().lower()
            in_area = [r for r, d in zip(results, donors) if needle in d.area.lower()]
            if in_area:
                results = in_area
        # nearest first when distances known (area centroids only — v3 §3.2)
        results.sort(key=lambda r: r.get("distance_km", 9e9))
        return results[:20]

    @staticmethod
    def _public(profile: DonorProfile, own: bool = False) -> dict:
        # Deliberately excludes any identity or exact location.
        data = {"blood_group": profile.blood_group, "area": profile.area,
                "available": profile.available, "contact": "via in-app request"}
        if own:
            data["id"] = profile.id
        return data
