export type Urgency = "RED" | "ORANGE" | "YELLOW" | "GREEN";

export interface TriageOutput {
  symptoms: string[];
  urgency: Urgency;
  carePathway: string;
  doctorCategory: string;
  reason: string;
  disclaimer: string;
}

// Conservative rule-based triage that follows the SRS safety logic.
// Bilingual: English + Bangla keywords. Red flag terms always win.
const RED_FLAGS_EN = [
  "chest pain","crushing chest","cant breathe","can't breathe","short of breath","gasping",
  "stroke","face droop","slurred speech","one side weakness","sudden weakness",
  "severe bleeding","blood vomit","vomiting blood","coughing blood","black stool","bloody stool",
  "unconscious","unresponsive","passed out","fainted","seizure","convulsion","fit",
  "severe head injury","head trauma","skull",
  "anaphylaxis","throat swelling","tongue swelling",
  "suicidal","kill myself",
];
const RED_FLAGS_BN = [
  "বুকে ব্যথা","বুকে ব্যাথা","বুক ব্যথা","বুক ব্যাথা","বুকে চাপ",
  "শ্বাস কষ্ট","শ্বাসকষ্ট","শ্বাস নিতে কষ্ট","শ্বাস বন্ধ","দম বন্ধ",
  "স্ট্রোক","মুখ বাঁকা","অবশ","হাত পা অবশ",
  "অজ্ঞান","সংজ্ঞাহীন","জ্ঞান হারিয়ে",
  "প্রচুর রক্ত","রক্ত বমি","কাশিতে রক্ত","কালো পায়খানা",
  "খিঁচুনি","হার্ট অ্যাটাক",
  "মাথায় আঘাত","গুরুতর আঘাত",
];

const ORANGE_FLAGS_EN = [
  "high fever","105","104","fever 103","severe pain","intense pain",
  "vomiting repeatedly","cant keep food","dehydrated",
  "severe headache","worst headache",
  "abdominal pain severe","kidney stone","unable to urinate",
  "broken bone","compound fracture",
];
const ORANGE_FLAGS_BN = [
  "প্রচন্ড জ্বর","তীব্র ব্যথা","তীব্র মাথা ব্যথা",
  "বারবার বমি","পানিশূন্যতা",
  "প্রচন্ড পেট ব্যথা","প্রস্রাব হচ্ছে না",
  "হাড় ভাঙা","ফ্র্যাকচার",
];

const YELLOW_FLAGS_EN = [
  "fever","cough","cold","sore throat","headache","body ache","weakness",
  "diarrhea","loose motion","stomach pain","gastric","acidity","vomit",
  "rash","skin","itching","allergy","sneezing",
  "back pain","knee pain","joint pain",
];
const YELLOW_FLAGS_BN = [
  "জ্বর","কাশি","ঠান্ডা","গলা ব্যথা","মাথা ব্যথা","শরীর ব্যথা","দুর্বলতা",
  "ডায়রিয়া","পাতলা পায়খানা","পেট ব্যথা","গ্যাস","বমি বমি",
  "চুলকানি","অ্যালার্জি","হাঁচি","ঘা",
  "কোমর ব্যথা","হাঁটু ব্যথা","জয়েন্ট ব্যথা",
];

// Doctor specialty inference from symptoms
const SPECIALTY_RULES: Array<{ match: RegExp; specialty: string }> = [
  { match: /chest|breath|heart|cardiac|বুক|হৃদ|শ্বাস/i, specialty: "Cardiology" },
  { match: /stroke|face droop|slurred|seizure|head|স্ট্রোক|মাথা|খিঁচুনি/i, specialty: "Neurology" },
  { match: /bleeding|trauma|injury|fracture|broken|রক্ত|আঘাত|ভাঙা/i, specialty: "Emergency Medicine" },
  { match: /fever|cough|cold|throat|জ্বর|কাশি|গলা/i, specialty: "General Medicine" },
  { match: /stomach|abdomen|diarrhea|vomit|gastric|পেট|বমি|গ্যাস/i, specialty: "Gastroenterology" },
  { match: /skin|rash|itch|allergy|চামড়া|চুলকানি|অ্যালার্জি/i, specialty: "Dermatology" },
  { match: /back|knee|joint|bone|কোমর|হাঁটু|জয়েন্ট/i, specialty: "Orthopedics" },
  { match: /child|baby|শিশু|বাচ্চা/i, specialty: "Pediatrics" },
  { match: /pregnant|periods|গর্ভবতী/i, specialty: "Gynecology" },
  { match: /eye|vision|চোখ/i, specialty: "Ophthalmology" },
  { match: /ear|hearing|nose|কান|নাক/i, specialty: "ENT" },
  { match: /anxiety|depression|sad|suicid|মন/i, specialty: "Psychiatry" },
];

// Multi-token matcher: a keyword like "chest pain" matches if BOTH "chest" and "pain"
// appear in the input (in any order, with other words in between).
// Single-word keywords just need to appear. Works for Bangla and English.
function matches(keyword: string, lowerText: string): boolean {
  const tokens = keyword.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every(t => lowerText.includes(t));
}

function extractSymptoms(text: string): string[] {
  const lower = text.toLowerCase();
  const allKeywords = [
    ...RED_FLAGS_EN, ...ORANGE_FLAGS_EN, ...YELLOW_FLAGS_EN,
    ...RED_FLAGS_BN, ...ORANGE_FLAGS_BN, ...YELLOW_FLAGS_BN,
  ];
  const found = new Set<string>();
  for (const kw of allKeywords) {
    if (matches(kw, lower)) found.add(kw);
  }
  if (found.size === 0) {
    text.split(/[।,.;]/).map(s => s.trim()).filter(s => s.length > 3 && s.length < 60)
      .slice(0, 5).forEach(s => found.add(s));
  }
  return Array.from(found);
}

function classifyUrgency(text: string): { urgency: Urgency; reason: string } {
  const lower = text.toLowerCase();
  const hit = (list: string[]) => list.find(k => matches(k, lower));

  let h = hit([...RED_FLAGS_EN, ...RED_FLAGS_BN]);
  if (h) return { urgency: "RED", reason: `Emergency red flag detected: "${h}". Immediate medical attention required.` };

  h = hit([...ORANGE_FLAGS_EN, ...ORANGE_FLAGS_BN]);
  if (h) return { urgency: "ORANGE", reason: `Urgent symptom: "${h}". Doctor consultation needed within a few hours.` };

  h = hit([...YELLOW_FLAGS_EN, ...YELLOW_FLAGS_BN]);
  if (h) return { urgency: "YELLOW", reason: `Moderate symptom: "${h}". Consult a doctor within 1-2 days.` };

  return { urgency: "GREEN", reason: "No emergency or urgent indicators detected. Monitor and consult if symptoms persist." };
}

function inferSpecialty(text: string, urgency: Urgency): string {
  for (const r of SPECIALTY_RULES) {
    if (r.match.test(text)) {
      // Only append "/ Emergency" if the urgency is actually RED.
      const isEmergency = urgency === "RED" && r.specialty !== "Emergency Medicine";
      return isEmergency ? `${r.specialty} / Emergency` : r.specialty;
    }
  }
  return "General Medicine";
}

const PATHWAY: Record<Urgency, string> = {
  RED: "Go to the nearest emergency department NOW or call emergency services. Do not wait.",
  ORANGE: "Visit a hospital or urgent-care doctor within the next few hours.",
  YELLOW: "Book a doctor appointment within 1–2 days.",
  GREEN: "Routine care. Self-monitor for 24–48 hours; consult if symptoms worsen.",
};

const DISCLAIMER =
  "MediBridge AI provides supportive guidance only. It does not give a final diagnosis. " +
  "Final decisions belong to a qualified medical professional.";

export async function runTriage(inputText: string): Promise<TriageOutput> {
  // Optional Claude API enrichment — falls back to rules silently.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const rule = classifyUrgency(inputText);
  const symptoms = extractSymptoms(inputText);
  const specialty = inferSpecialty(inputText, rule.urgency);

  let enriched: Partial<TriageOutput> = {};
  if (apiKey) {
    try {
      enriched = await claudeEnrich(inputText, rule.urgency, apiKey);
    } catch { /* silent fallback */ }
  }

  return {
    symptoms: enriched.symptoms?.length ? enriched.symptoms : symptoms,
    urgency: rule.urgency, // safety: never let AI downgrade rule-based urgency
    carePathway: PATHWAY[rule.urgency],
    doctorCategory: enriched.doctorCategory || specialty,
    reason: enriched.reason || rule.reason,
    disclaimer: DISCLAIMER,
  };
}

async function claudeEnrich(text: string, ruleUrgency: Urgency, apiKey: string): Promise<Partial<TriageOutput>> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey });

  const prompt = `You are a clinical triage assistant. Patient described (may be Bangla or English): "${text}"

Rule-based system already flagged urgency as ${ruleUrgency}. Do NOT downgrade. Return STRICT JSON:
{"symptoms": ["..."], "doctorCategory": "...", "reason": "one sentence explaining the flag"}`;

  const resp = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 400,
    messages: [{ role: "user", content: prompt }],
  });
  const block = resp.content[0];
  if (block.type !== "text") return {};
  const match = block.text.match(/\{[\s\S]*\}/);
  if (!match) return {};
  return JSON.parse(match[0]);
}
