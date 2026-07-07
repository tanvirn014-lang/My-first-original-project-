import Link from "next/link";

export default function Landing() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-brand-50 to-white">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white font-bold">M</div>
            <span className="text-lg font-semibold">MediBridge AI</span>
          </div>
          <div className="flex gap-2">
            <Link href="/login" className="btn-outline">Login</Link>
            <Link href="/register" className="btn-primary">Sign up</Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-16 text-center">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Healthcare that travels with you.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-600">
          Smart medical passport, AI emergency triage in <span className="font-bangla">বাংলা</span>,
          lab report urgency analysis, and blood donor matching — built for Bangladesh, supportive of every clinical decision.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/register" className="btn-primary">Get started</Link>
          <Link href="/login" className="btn-outline">Sign in to demo</Link>
        </div>

        <p className="mt-2 text-xs text-slate-500">Demo accounts use password <code className="rounded bg-slate-100 px-1.5 py-0.5">demo1234</code></p>
      </section>

      <section className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pb-16 md:grid-cols-3">
        <Feature title="Emergency QR + Offline" body="Critical profile, blood group, allergies, contacts — accessible offline and scannable in an emergency." />
        <Feature title="Bangla Voice Triage" body="Speak symptoms in Bangla. AI classifies urgency Red/Orange/Yellow/Green with conservative safety rules." />
        <Feature title="Lab Urgency Analyzer" body="Upload lab values. The system flags critical results and recommends a care pathway with explanations." />
        <Feature title="Doctor Dashboard" body="AI-generated patient summary, allergy warnings, family risk notes and current medicines at a glance." />
        <Feature title="Blood Donor Matching" body="Create a request, matching donors get notified, contact shared only after donor consent." />
        <Feature title="Elder Care + Adherence" body="Caregivers track medicine schedules, missed-dose alerts and vitals for elderly family members." />
      </section>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-sm text-slate-500">
        MediBridge AI · Built for SciBlitz 2.0 · AI is supportive — clinical decisions remain with humans.
      </footer>
    </main>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="card">
      <h3 className="font-semibold text-slate-900">{title}</h3>
      <p className="mt-2 text-sm text-slate-600">{body}</p>
    </div>
  );
}
