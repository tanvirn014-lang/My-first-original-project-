import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { UrgencyBadge } from "@/components/UrgencyBadge";
import { generateDoctorSummary } from "@/lib/ai/summary";
import { notFound } from "next/navigation";
import Link from "next/link";

export default async function DoctorPatientChart({ params }: { params: { id: string } }) {
  const session = await requireRole("DOCTOR");
  const patient = await prisma.patient.findUnique({
    where: { id: params.id },
    include: {
      user: true,
      currentMedicines: true,
      familyMembers: true,
      labReports: { orderBy: { createdAt: "desc" }, take: 5 },
      triageResults: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!patient) notFound();

  const allergies = parseJsonArray(patient.allergies);
  const chronics  = parseJsonArray(patient.chronicDiseases);
  const familyDiseases = Array.from(new Set(patient.familyMembers.flatMap(f => parseJsonArray(f.diseases))));
  const summary = generateDoctorSummary({
    name: patient.user.name,
    age: patient.age, sex: patient.sex, bloodGroup: patient.bloodGroup,
    allergies, chronicDiseases: chronics,
    currentMedicines: patient.currentMedicines,
    recentLabUrgencies: patient.labReports.map(r => r.urgency),
    recentTriageUrgencies: patient.triageResults.map(t => t.urgency),
    familyDiseases,
  });

  return (
    <AppShell role="DOCTOR" name={session.user.name}>
      <Link href="/doctor/dashboard" className="text-sm text-brand-600">← Back to queue</Link>
      <h1 className="mt-2 text-2xl font-bold">{patient.user.name}</h1>
      <p className="text-sm text-slate-500">Age {patient.age || "?"} · {patient.sex || "?"} · Blood {patient.bloodGroup || "—"}</p>

      <div className="card mt-6 border-brand-200 bg-brand-50">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-brand-900">AI Patient Summary</h2>
          <span className="text-xs text-brand-700">Generated — verify before clinical use</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed">{summary}</p>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="font-semibold">Allergies & chronic conditions</h3>
          <div className="mt-3 space-y-2 text-sm">
            <div><span className="text-slate-500 text-xs">Allergies: </span>{allergies.length ? allergies.map(a => <span key={a} className="badge-red mr-1">{a}</span>) : "None"}</div>
            <div><span className="text-slate-500 text-xs">Chronic: </span>{chronics.length ? chronics.map(c => <span key={c} className="badge-yellow mr-1">{c}</span>) : "None"}</div>
          </div>
        </div>
        <div className="card">
          <h3 className="font-semibold">Current medicines</h3>
          {patient.currentMedicines.length === 0
            ? <p className="mt-2 text-sm text-slate-500">None</p>
            : <ul className="mt-3 space-y-1 text-sm">
                {patient.currentMedicines.map(m => <li key={m.id}>• <span className="font-medium">{m.name}</span> {m.dosage} — {m.frequency}</li>)}
              </ul>}
        </div>
        <div className="card">
          <h3 className="font-semibold">Family history</h3>
          {patient.familyMembers.length === 0
            ? <p className="mt-2 text-sm text-slate-500">No family records</p>
            : <ul className="mt-3 space-y-2 text-sm">
                {patient.familyMembers.map(f => (
                  <li key={f.id}><span className="font-medium capitalize">{f.relation}</span> — {f.name}: <span className="text-slate-600">{parseJsonArray(f.diseases).join(", ") || "—"}</span></li>
                ))}
              </ul>}
        </div>
        <div className="card">
          <h3 className="font-semibold">Recent lab reports</h3>
          {patient.labReports.length === 0
            ? <p className="mt-2 text-sm text-slate-500">None</p>
            : <ul className="mt-3 space-y-2 text-sm">
                {patient.labReports.map(r => (
                  <li key={r.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <div className="font-medium">{r.reportName}</div>
                      <div className="text-xs text-slate-500">{r.reason}</div>
                    </div>
                    <UrgencyBadge level={r.urgency} />
                  </li>
                ))}
              </ul>}
        </div>
        <div className="card md:col-span-2">
          <h3 className="font-semibold">Recent triage results</h3>
          {patient.triageResults.length === 0
            ? <p className="mt-2 text-sm text-slate-500">None</p>
            : <ul className="mt-3 space-y-2 text-sm">
                {patient.triageResults.map(t => (
                  <li key={t.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <div className="font-medium">"{t.inputText.slice(0, 80)}"</div>
                      <div className="text-xs text-slate-500">{t.carePathway}</div>
                    </div>
                    <UrgencyBadge level={t.urgency} />
                  </li>
                ))}
              </ul>}
        </div>
      </div>
    </AppShell>
  );
}
