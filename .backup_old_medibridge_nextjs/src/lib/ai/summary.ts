interface SummaryInput {
  name: string;
  age?: number | null;
  sex?: string | null;
  bloodGroup?: string | null;
  allergies?: string[];
  chronicDiseases?: string[];
  currentMedicines?: { name: string; dosage: string; frequency: string }[];
  recentLabUrgencies?: string[];
  recentTriageUrgencies?: string[];
  familyDiseases?: string[];
}

export function generateDoctorSummary(p: SummaryInput): string {
  const lines: string[] = [];

  lines.push(`${p.name}${p.age ? `, ${p.age}` : ""}${p.sex ? `, ${p.sex}` : ""}${p.bloodGroup ? ` — blood ${p.bloodGroup}` : ""}.`);

  if (p.allergies?.length)         lines.push(`⚠ Allergies: ${p.allergies.join(", ")}.`);
  if (p.chronicDiseases?.length)   lines.push(`Chronic conditions: ${p.chronicDiseases.join(", ")}.`);
  if (p.currentMedicines?.length) {
    const meds = p.currentMedicines.map(m => `${m.name} ${m.dosage} ${m.frequency}`).join("; ");
    lines.push(`Current medicines: ${meds}.`);
  }
  if (p.recentLabUrgencies?.includes("RED"))    lines.push("🔴 Critical lab values flagged recently — review lab report.");
  else if (p.recentLabUrgencies?.includes("ORANGE")) lines.push("🟠 Urgent lab abnormalities recently — review lab report.");

  if (p.recentTriageUrgencies?.includes("RED"))    lines.push("🔴 Recent emergency triage result — verify symptoms now.");
  else if (p.recentTriageUrgencies?.includes("ORANGE")) lines.push("🟠 Recent urgent triage result.");

  if (p.familyDiseases?.length) lines.push(`Family history: ${p.familyDiseases.join(", ")}.`);

  if (lines.length === 1) lines.push("No significant flags. Standard consultation indicated.");

  return lines.join(" ");
}
