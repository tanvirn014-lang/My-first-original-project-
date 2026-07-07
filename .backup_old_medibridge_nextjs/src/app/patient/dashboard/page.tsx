import Link from "next/link";
import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { UrgencyBadge } from "@/components/UrgencyBadge";

export default async function PatientHome() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({
    where: { userId: session.user.id },
    include: {
      currentMedicines: true,
      labReports: { take: 3, orderBy: { createdAt: "desc" } },
      triageResults: { take: 3, orderBy: { createdAt: "desc" } },
      appointments: { take: 3, orderBy: { scheduledAt: "asc" }, include: { doctor: { include: { user: true } } } },
    },
  });
  if (!patient) return <div>Profile not set up.</div>;

  const allergies = parseJsonArray(patient.allergies);
  const chronics  = parseJsonArray(patient.chronicDiseases);

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="card md:col-span-2">
          <h2 className="text-lg font-semibold">Welcome, {session.user.name.split(" ")[0]}</h2>
          <p className="mt-1 text-sm text-slate-500">Your medical passport, voice triage and lab analyzer are one tap away.</p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <QuickTile href="/patient/triage" title="Bangla Triage" sub="Speak symptoms" />
            <QuickTile href="/patient/emergency" title="Emergency QR" sub="Show to medic" />
            <QuickTile href="/patient/lab-report" title="Lab Report" sub="Check urgency" />
            <QuickTile href="/patient/blood-request" title="Blood Request" sub="Find donors" />
          </div>
        </div>
        <div className="card">
          <h3 className="font-semibold">Critical info</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <Row label="Blood group" value={patient.bloodGroup || "—"} />
            <Row label="Age" value={patient.age?.toString() || "—"} />
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Allergies</dt>
              <dd className="mt-1">{allergies.length ? allergies.map(a => <span key={a} className="badge-red mr-1">{a}</span>) : "None recorded"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Chronic</dt>
              <dd className="mt-1">{chronics.length ? chronics.map(c => <span key={c} className="badge-yellow mr-1">{c}</span>) : "None recorded"}</dd>
            </div>
          </dl>
          <Link href="/patient/passport" className="btn-outline mt-4 w-full text-sm">Edit passport →</Link>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="font-semibold">Recent lab reports</h3>
          {patient.labReports.length === 0
            ? <p className="mt-2 text-sm text-slate-500">No reports yet. <Link href="/patient/lab-report" className="text-brand-600">Upload one →</Link></p>
            : <ul className="mt-3 space-y-2 text-sm">
                {patient.labReports.map(r => (
                  <li key={r.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span>{r.reportName}</span>
                    <UrgencyBadge level={r.urgency} />
                  </li>
                ))}
              </ul>}
        </div>
        <div className="card">
          <h3 className="font-semibold">Recent triage</h3>
          {patient.triageResults.length === 0
            ? <p className="mt-2 text-sm text-slate-500">No triage results yet.</p>
            : <ul className="mt-3 space-y-2 text-sm">
                {patient.triageResults.map(r => (
                  <li key={r.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="truncate">{r.inputText.slice(0, 50)}</span>
                    <UrgencyBadge level={r.urgency} />
                  </li>
                ))}
              </ul>}
        </div>
      </div>

      <div className="card mt-6">
        <h3 className="font-semibold">Upcoming appointments</h3>
        {patient.appointments.length === 0
          ? <p className="mt-2 text-sm text-slate-500">No appointments scheduled.</p>
          : <ul className="mt-3 space-y-2 text-sm">
              {patient.appointments.map(a => (
                <li key={a.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <div className="font-medium">{a.doctor.user.name} <span className="text-slate-500 font-normal">— {a.doctor.specialty}</span></div>
                    <div className="text-xs text-slate-500">{new Date(a.scheduledAt).toLocaleString()}</div>
                  </div>
                  <span className="badge-green">Serial #{a.serial}</span>
                </li>
              ))}
            </ul>}
      </div>
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <dt className="text-slate-500">{label}</dt><dd className="font-medium">{value}</dd>
    </div>
  );
}
function QuickTile({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <Link href={href} className="rounded-lg border border-slate-200 bg-white p-3 hover:border-brand-400 hover:shadow-sm">
      <div className="font-medium text-sm">{title}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </Link>
  );
}
