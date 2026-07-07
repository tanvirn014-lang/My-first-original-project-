# MediBridge AI

Smart medical passport, emergency triage in Bangla, lab report urgency analyzer, doctor dashboard, blood donor matching and elder care — built for **SciBlitz 2.0 Project Showcasing Competition (IEEE CUET, 17–18 July 2026)**.

> **Beginner-friendly stack:** Next.js 14 (TypeScript) + Prisma + SQLite + Tailwind. Single language. Zero external services required for the core demo.

---

## Quick start (Windows PowerShell)

### 1. Install Node.js 18 or higher
Already installed if `node --version` prints a version. Otherwise download from <https://nodejs.org>.

### 2. Open this folder and install dependencies
```powershell
cd C:\Users\HP\Documents\demoProject\medibridge
npm install
```
This takes 2–5 minutes the first time.

### 3. Create your environment file
```powershell
Copy-Item .env.example .env
```
Then open `.env` in any text editor and change `NEXTAUTH_SECRET` to any long random string (32+ characters).

Optional: paste your Anthropic API key into `ANTHROPIC_API_KEY=` if you want the optional AI enrichment. **The demo works fully without it** — the rule-based fallback is intentionally identical-or-safer.

### 4. Create the database and seed demo data
```powershell
npm run db:push
npm run db:seed
```

You'll see seed output listing all 6 demo accounts.

### 5. Start the dev server
```powershell
npm run dev
```
Open <http://localhost:3000>.

---

## Demo accounts (password = `demo1234`)

| Role | Email |
|---|---|
| Patient (Rahim, 58, diabetes + HTN) | `rahim@demo.bd` |
| Elder patient (Salma, 71) | `ammu@demo.bd` |
| Doctor (Dr. Karim, Cardiology) | `dr.karim@demo.bd` |
| Blood donor (Shahid, B+) | `donor.shahid@demo.bd` |
| Caregiver | `caregiver@demo.bd` |
| Admin | `admin@demo.bd` |

Login page has one-click buttons for each — just hit "Sign in".

---

## Demo script for the live 5–8 minute presentation

A judge-friendly walkthrough that hits every killer feature in ~6 minutes. Open two browser windows side-by-side for maximum impact.

### Setup (before stage)
- Window 1: Logged in as **Rahim** (patient).
- Window 2: Logged in as **Dr. Karim** (doctor).
- Phone open to <http://localhost:3000> on the same Wi-Fi (use your laptop IP, e.g. `http://192.168.1.5:3000`) — for the QR scan demo.

### Minute 0–1 — The hook
> "In Bangladesh, every minute counts in a medical emergency. But patients can't remember every allergy, doctors can't see family history, and a critical lab value can go unnoticed for days. **MediBridge AI** is the bridge."

Open **landing page**. Show the six feature cards. Click "Sign in to demo".

### Minute 1–2 — Emergency QR + Offline mode (Patient → Phone)
1. As Rahim, open **Emergency QR** page.
2. **Scan the QR with your phone**. Judges see the red emergency screen pop up instantly — blood group, allergies (Penicillin!), current medicines, "Call son" button.
3. Turn off Wi-Fi on the phone. Open `/offline` — the cached profile still works.

> "Even offline, every responder has what they need."

### Minute 2–3 — Bangla Voice Triage
1. Go to **Bangla Triage**. Click the mic.
2. Say: *"আমার বুকে প্রচন্ড ব্যথা হচ্ছে এবং শ্বাস নিতে কষ্ট হচ্ছে"* ("chest pain and breathing difficulty").
3. Hit **Analyze**. The card flashes **RED — Emergency now**, suggests Cardiology / Emergency, explains the flag, and shows the safety disclaimer.

> "Speech in Bangla. AI urgency in two seconds. Conservative red-flag rules — it never downgrades a critical symptom."

### Minute 3–4 — Lab Report Urgency Analyzer
1. Go to **Lab Report**. Click sample **"Cardiac (high risk)"**.
2. Analyze. **RED — Troponin I 1.2** (critical), with the exact reason. Show how it would never let a critical cardiac marker slip past.
3. Click **"Diabetes (uncontrolled)"** — shows **ORANGE** with HbA1c flag.

### Minute 4–5 — Doctor Dashboard with AI Summary
1. Switch to Dr. Karim's window. Show the patient queue with Rahim.
2. Click "Open chart". The **AI Patient Summary** card writes one paragraph: name, allergies, chronic conditions, current medicines, recent triage flag, family history risk.

> "What used to take 10 minutes of chart-reading takes 5 seconds."

### Minute 5–6 — Blood Donor + Elder Care
1. Back to Rahim. Open **Blood Request**, blood group B+, Chittagong, send. Toast: "**2 donors matched and notified**".
2. Logout, login as **donor.shahid@demo.bd** — accept. Patient now sees the donor's name + phone.
3. Login as **caregiver@demo.bd**. Show Salma's dashboard: ⚠ missed-dose alert, allergy warning, lab urgency, medicine adherence bars.

### Minute 6–7 — Family Disease + Admin
1. As Rahim: **Family History** page shows ⚠ Diabetes appears in 3 relatives.
2. As Admin: pending verifications + audit log shows the emergency QR scan event.

### Closing 30 seconds
> "AI assists, humans decide. Every critical action is logged. Built for offline rural India and modern Dhaka clinics alike. MediBridge AI."

---

## Architecture

```
medibridge/
├── prisma/
│   ├── schema.prisma          # Full data model (16 tables from the SRS)
│   └── seed.ts                # Synthetic demo data
├── public/
│   ├── manifest.json          # PWA manifest
│   ├── sw.js                  # Service worker (offline)
│   └── icons/                 # PWA icons
├── src/
│   ├── app/
│   │   ├── page.tsx           # Landing
│   │   ├── login, register
│   │   ├── patient/           # 7 patient screens
│   │   ├── doctor/            # Queue + chart
│   │   ├── donor/, caregiver/, admin/
│   │   ├── emergency/[code]/  # Public QR landing page
│   │   ├── offline/           # PWA offline fallback
│   │   └── api/               # Auth, triage, lab, blood, passport, admin
│   ├── components/            # AppShell, UrgencyBadge
│   ├── lib/
│   │   ├── ai/triage.ts       # Rule-based + optional Claude
│   │   ├── ai/lab-analyzer.ts # Lab thresholds
│   │   ├── ai/summary.ts      # Doctor summary
│   │   ├── auth.ts, db.ts, guard.ts
│   │   └── ...
│   └── types/
└── ...config files
```

### AI safety model
- **Rule-based first.** Red-flag keywords (English + Bangla) always classify urgency. The optional Claude enrichment can refine *symptoms* and *doctor category* but **cannot downgrade the urgency level** the rules already chose.
- **No final diagnosis.** Every output includes a disclaimer.
- **Lab thresholds** are conservative — anything outside narrow safety bands is flagged.

This satisfies SRS section 3.1 (Human-Control Principle) and section 11 (Lab Report Safety Rules).

---

## Common commands

| Task | Command |
|---|---|
| Start dev server | `npm run dev` |
| Reset & re-seed DB | `npm run db:push; npm run db:seed` |
| Open Prisma Studio (visual DB) | `npm run db:studio` |
| Production build | `npm run build` then `npm start` |

---

## Troubleshooting

**Q: `npm install` is slow / hangs.**
Switch to a faster registry once: `npm config set registry https://registry.npmjs.org/`

**Q: "Cannot find module @prisma/client"**
Run `npx prisma generate` once.

**Q: Voice mic doesn't work on iPhone / Safari.**
Web Speech API needs Chrome / Edge / Samsung Internet on Android. Use the keyboard sample buttons as fallback during the demo.

**Q: QR scanned but emergency page doesn't open on phone.**
The phone must reach the laptop. Find your laptop's IP (`ipconfig`), and the URL inside the QR uses that origin — open from the patient's emergency page on a laptop that's on the same Wi-Fi.

**Q: Demo crashes during presentation.**
The rule-based AI works without internet and without an API key. Have a backup screen recording on your phone as insurance.

---

## What's intentionally out of scope for the competition MVP

These belong to the longer roadmap (SRS section 15, Phases 6–8):
- Real OCR for lab report images (manual entry works).
- Real teleconsultation video calls (Doctor dashboard exists, video integration would use Daily.co / Twilio).
- Live SMS notifications (in-app + audit log work; SMS provider integration is a wiring task).
- Hospital integrations / FHIR export.
- Mobile-native app — the PWA installs to home-screen on Android (and iOS Safari "Add to Home Screen") which covers the same demo surface.

---

## License & ethics

This is a student project for **SciBlitz 2.0**. It is not medically certified. Clinical use requires regulatory review (DGHS Bangladesh), medical-expert validation and privacy compliance. AI is supportive only — final clinical decisions are made by humans.

References: WHO AI-for-health ethics, FDA CDS guidance, NICE troponin guidance, CDC family-history, DGHS Bangladesh.
