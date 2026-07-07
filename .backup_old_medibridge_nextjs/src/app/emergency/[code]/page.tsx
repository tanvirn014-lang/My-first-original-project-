import { prisma } from "@/lib/db";
import { parseJsonArray } from "@/lib/guard";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function EmergencyPublicView({ params }: { params: { code: string } }) {
  const patient = await prisma.patient.findUnique({
    where: { emergencyCode: params.code },
    include: { user: true, currentMedicines: true },
  });
  if (!patient) notFound();

  const allergies = parseJsonArray(patient.allergies);
  const chronics  = parseJsonArray(patient.chronicDiseases);

  await prisma.auditLog.create({ data: { action: "EMERGENCY_QR_SCAN", detail: `code=${params.code}` } });

  return (
    <main className="min-h-screen bg-red-50 p-4">
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl border-4 border-red-600 bg-white p-5 shadow-xl">
          <div className="flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-red-600 text-xl font-bold text-white">!</span>
            <div>
              <div className="text-xs font-bold uppercase text-red-700">Emergency Medical Profile</div>
              <div className="text-lg font-bold">{patient.user.name}</div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <Item label="Blood group" value={patient.bloodGroup || "—"} big />
            <Item label="Age / Sex" value={`${patient.age || "?"} / ${patient.sex || "?"}`} />
          </div>

          <Section title="⚠ Allergies">
            {allergies.length ? allergies.map(a => <span key={a} className="badge-red mr-1 mb-1 inline-block">{a}</span>) : <span className="text-slate-500 text-sm">None recorded</span>}
          </Section>
          <Section title="Chronic conditions">
            {chronics.length ? chronics.map(c => <span key={c} className="badge-yellow mr-1 mb-1 inline-block">{c}</span>) : <span className="text-slate-500 text-sm">None recorded</span>}
          </Section>
          <Section title="Current medicines">
            {patient.currentMedicines.length === 0
              ? <span className="text-slate-500 text-sm">None recorded</span>
              : <ul className="text-sm space-y-1">{patient.currentMedicines.map(m => <li key={m.id}>• <span className="font-medium">{m.name}</span> {m.dosage}, {m.frequency}</li>)}</ul>}
          </Section>
          <Section title="Emergency contact">
            <div className="text-sm">{patient.emergencyName || "Not set"}</div>
            {patient.emergencyContact && (
              <a href={`tel:${patient.emergencyContact}`} className="btn-danger mt-2 w-full">📞 Call {patient.emergencyContact}</a>
            )}
          </Section>

          <Section title="First-aid guidance">
            <ul className="text-xs text-slate-600 space-y-1">
              <li>1. Ensure scene safety before approaching the patient.</li>
              <li>2. Check responsiveness, breathing, pulse.</li>
              <li>3. Call emergency services (999 in Bangladesh).</li>
              <li>4. Do not give medicines the patient is allergic to (see above).</li>
              <li>5. Do not give food/water if patient is unconscious.</li>
            </ul>
          </Section>

          <div className="mt-4 rounded-lg bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900">
            This is a supportive emergency profile. Full diagnosis requires a qualified medical professional.
          </div>
        </div>
      </div>
    </main>
  );
}

function Item({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={big ? "text-2xl font-bold text-red-700" : "text-base font-semibold"}>{value}</div>
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-700">{title}</div>
      <div className="mt-2">{children}</div>
    </div>
  );
}
