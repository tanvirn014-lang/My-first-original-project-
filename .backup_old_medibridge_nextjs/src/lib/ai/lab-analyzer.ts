import type { Urgency } from "./triage";

export interface LabValue {
  name: string;
  value: number;
  unit: string;
  reference: string; // e.g. "70-100"
}

export interface LabAnalysisOutput {
  urgency: Urgency;
  reason: string;
  flaggedValues: { name: string; value: number; reference: string; severity: Urgency }[];
  pathway: string;
  disclaimer: string;
}

// Critical thresholds based on common Bangladesh lab panels.
// Conservative: anything outside critical band = RED.
const CRITICAL_RULES: Record<string, (v: number) => Urgency | null> = {
  "troponin":      v => v > 0.5 ? "RED" : v > 0.04 ? "ORANGE" : null,
  "troponin i":    v => v > 0.5 ? "RED" : v > 0.04 ? "ORANGE" : null,
  "troponin t":    v => v > 0.1 ? "RED" : v > 0.04 ? "ORANGE" : null,
  "hemoglobin":    v => v < 6 || v > 20 ? "RED" : v < 9 || v > 18 ? "ORANGE" : v < 11 ? "YELLOW" : null,
  "hb":            v => v < 6 || v > 20 ? "RED" : v < 9 || v > 18 ? "ORANGE" : v < 11 ? "YELLOW" : null,
  "platelet":      v => v < 20 ? "RED" : v < 50 ? "ORANGE" : v < 150 || v > 450 ? "YELLOW" : null,
  "wbc":           v => v < 2 || v > 30 ? "RED" : v < 4 || v > 15 ? "ORANGE" : v > 11 ? "YELLOW" : null,
  "glucose":       v => v < 50 || v > 400 ? "RED" : v < 70 || v > 250 ? "ORANGE" : v < 100 || v > 140 ? "YELLOW" : null,
  "fasting glucose": v => v < 50 || v > 400 ? "RED" : v < 70 || v > 200 ? "ORANGE" : v < 100 || v > 126 ? "YELLOW" : null,
  "creatinine":    v => v > 5 ? "RED" : v > 2 ? "ORANGE" : v > 1.3 ? "YELLOW" : null,
  "potassium":     v => v < 2.5 || v > 6.5 ? "RED" : v < 3.5 || v > 5.5 ? "ORANGE" : null,
  "sodium":        v => v < 120 || v > 160 ? "RED" : v < 135 || v > 145 ? "YELLOW" : null,
  "alt":           v => v > 500 ? "RED" : v > 100 ? "ORANGE" : v > 40 ? "YELLOW" : null,
  "ast":           v => v > 500 ? "RED" : v > 100 ? "ORANGE" : v > 40 ? "YELLOW" : null,
  "bilirubin":     v => v > 10 ? "RED" : v > 3 ? "ORANGE" : v > 1.2 ? "YELLOW" : null,
  "crp":           v => v > 100 ? "ORANGE" : v > 10 ? "YELLOW" : null,
  "d-dimer":       v => v > 5 ? "RED" : v > 0.5 ? "ORANGE" : null,
  "esr":           v => v > 100 ? "ORANGE" : v > 30 ? "YELLOW" : null,
};

const RED_KEYWORDS = ["stroke","bleeding","hemorrhage","myocardial infarction","mi","heart attack","sepsis","critical"];

function rank(u: Urgency): number {
  return { GREEN: 0, YELLOW: 1, ORANGE: 2, RED: 3 }[u];
}

export function analyzeLabValues(values: LabValue[], rawText = ""): LabAnalysisOutput {
  const flagged: LabAnalysisOutput["flaggedValues"] = [];
  let highest: Urgency = "GREEN";

  for (const v of values) {
    const key = v.name.trim().toLowerCase();
    const ruleKey = Object.keys(CRITICAL_RULES).find(k => key.includes(k));
    if (!ruleKey) continue;
    const sev = CRITICAL_RULES[ruleKey](v.value);
    if (sev) {
      flagged.push({ name: v.name, value: v.value, reference: v.reference, severity: sev });
      if (rank(sev) > rank(highest)) highest = sev;
    }
  }

  // Raw text scan for keywords (catches OCR/paste of report comments)
  const lower = rawText.toLowerCase();
  for (const kw of RED_KEYWORDS) {
    if (lower.includes(kw)) {
      highest = "RED";
      flagged.push({ name: `Report text: "${kw}"`, value: 0, reference: "-", severity: "RED" });
      break;
    }
  }

  const reason = flagged.length === 0
    ? "All provided values are within normal ranges and no critical keywords found in report text."
    : `Flagged ${flagged.length} value(s); highest severity: ${highest}. Primary concern: ${flagged[0].name}.`;

  const pathway: Record<Urgency, string> = {
    RED: "Seek emergency care immediately. Show this report to a doctor or hospital now.",
    ORANGE: "Visit a doctor today. Do not delay beyond a few hours.",
    YELLOW: "Schedule a doctor consultation within 1–2 days.",
    GREEN: "No urgent action. Discuss results with your doctor at next routine visit.",
  };

  return {
    urgency: highest,
    reason,
    flaggedValues: flagged,
    pathway: pathway[highest],
    disclaimer:
      "Automated lab analysis is supportive only. A qualified doctor must interpret the full report in clinical context.",
  };
}
