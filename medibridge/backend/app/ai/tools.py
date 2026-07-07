"""Tool registry: the ONLY bridge between an LLM and medical truth (SRS §1, §3).

The same tool set is passed to every provider, so the safety model is
provider-agnostic. Engines are injected (Dependency Inversion) — the registry
depends on their public methods, not on construction details.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from ..domain.collapse_risk import CollapseRiskEngine
from ..domain.drug_reference import DrugReferenceService
from ..domain.lab_urgency import LabUrgencyEngine
from ..domain.triage import TriageEngine


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_schema: dict
    handler: Callable[[dict], dict]

    def run(self, arguments: dict) -> dict:
        return self.handler(arguments or {})


@dataclass(frozen=True)
class ToolCallRecord:
    """One executed tool call — the audit unit behind FR-108."""
    tool_name: str
    arguments: dict
    result: dict


class ToolRegistry:
    def __init__(
        self,
        triage: TriageEngine,
        labs: LabUrgencyEngine,
        collapse: CollapseRiskEngine,
        drugs: DrugReferenceService,
        history_reader: Callable[[str], dict] | None = None,
    ):
        reader = history_reader or (lambda pid: {"patient_id": pid, "history": []})
        self._tools: dict[str, ToolSpec] = {
            t.name: t
            for t in (
                ToolSpec(
                    "calculate_triage",
                    "Deterministic symptom triage. Returns the authoritative Red/Orange/Yellow/Green verdict.",
                    {"type": "object", "properties": {
                        "symptoms": {"type": "array", "items": {"type": "string"}},
                        "age": {"type": "integer"},
                        "history": {"type": "array", "items": {"type": "string"}},
                        "duration_hours": {"type": "number"}},
                     "required": ["symptoms"]},
                    lambda args: triage.calculate_triage(args).to_dict(),
                ),
                ToolSpec(
                    "calculate_lab_urgency",
                    "Deterministic lab-value urgency against vetted reference ranges.",
                    {"type": "object", "properties": {
                        "values": {"type": "object", "additionalProperties": {"type": "number"}}},
                     "required": ["values"]},
                    lambda args: labs.calculate_lab_urgency(args.get("values", {})).to_dict(),
                ),
                ToolSpec(
                    "calculate_collapse_risk",
                    "Deterministic collapse-risk score from vitals. May return clarifying questions to ask.",
                    {"type": "object", "properties": {
                        "spo2": {"type": "number"}, "heart_rate": {"type": "number"},
                        "systolic_bp": {"type": "number"}, "temperature_c": {"type": "number"},
                        "fainted_today": {"type": "boolean"},
                        "history": {"type": "array", "items": {"type": "string"}}}},
                    lambda args: collapse.calculate_collapse_risk(args).to_dict(),
                ),
                ToolSpec(
                    "lookup_drug_indication",
                    "Vetted static reference for what a medicine is commonly used for. Never guess indications.",
                    {"type": "object", "properties": {"medicine_id": {"type": "string"}},
                     "required": ["medicine_id"]},
                    lambda args: drugs.lookup_drug_indication(args.get("medicine_id", "")).to_dict(),
                ),
                ToolSpec(
                    "get_patient_history",
                    "Read-only, permissioned patient history by pseudonymous id.",
                    {"type": "object", "properties": {"patient_id": {"type": "string"}},
                     "required": ["patient_id"]},
                    lambda args: reader(args.get("patient_id", "")),
                ),
            )
        }

    def specs(self) -> list[dict]:
        return [
            {"name": t.name, "description": t.description, "input_schema": t.input_schema}
            for t in self._tools.values()
        ]

    def execute(self, name: str, arguments: dict) -> ToolCallRecord:
        tool = self._tools.get(name)
        if tool is None:
            return ToolCallRecord(name, arguments, {"error": f"unknown tool '{name}'"})
        return ToolCallRecord(name, arguments, tool.run(arguments))
