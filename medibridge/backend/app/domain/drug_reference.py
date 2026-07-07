"""Static, maintained drug-indication reference (SRS v4 §6.2, v6 §4.4 / row 5).

The LLM must call lookup_drug_indication(); it never generates indications from
training data. A miss returns an explicit not-found result — never a guess.
"""
from __future__ import annotations

from .models import DrugIndication

_TABLE: dict[str, DrugIndication] = {
    d.medicine_id: d
    for d in (
        DrugIndication("paracetamol", "Paracetamol (Acetaminophen)",
                       ("Fever", "Mild to moderate pain"),
                       ("Do not exceed 4 g/day in adults", "Caution with liver disease")),
        DrugIndication("omeprazole", "Omeprazole",
                       ("Acid reflux / GERD", "Gastric and duodenal ulcers"),
                       ("Usually taken before meals", "Long-term use should be doctor-reviewed")),
        DrugIndication("metformin", "Metformin",
                       ("Type 2 diabetes blood-sugar control",),
                       ("Take with food to reduce stomach upset", "Doctor review needed with kidney problems")),
        DrugIndication("amoxicillin", "Amoxicillin",
                       ("Bacterial infections (respiratory, ear, urinary)",),
                       ("Complete the full prescribed course", "Tell your doctor about penicillin allergy")),
        DrugIndication("cetirizine", "Cetirizine",
                       ("Allergic rhinitis", "Urticaria / hives"),
                       ("May cause drowsiness in some people",)),
        DrugIndication("amlodipine", "Amlodipine",
                       ("High blood pressure", "Angina"),
                       ("Do not stop suddenly without doctor advice", "Ankle swelling is a known side effect")),
        DrugIndication("salbutamol", "Salbutamol (Albuterol)",
                       ("Asthma relief", "Bronchospasm in COPD"),
                       ("Seek urgent care if reliever use is increasing rapidly",)),
        DrugIndication("ors", "Oral Rehydration Salts (ORS)",
                       ("Dehydration from diarrhoea or vomiting",),
                       ("Prepare with clean water exactly as directed",)),
    )
}


class DrugReferenceService:
    def __init__(self, table: dict[str, DrugIndication] = _TABLE):
        self._table = table

    def lookup_drug_indication(self, medicine_id: str) -> DrugIndication:
        key = str(medicine_id).strip().lower()
        hit = self._table.get(key)
        if hit is not None:
            return hit
        return DrugIndication(
            medicine_id=key,
            generic_name=medicine_id,
            commonly_used_for=(),
            common_cautions=("Not found in the vetted reference table — ask a pharmacist or doctor.",),
            found=False,
        )
