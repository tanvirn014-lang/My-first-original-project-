import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { UrgencyBadge } from "@/components/UrgencyBadge";

export default async function CaregiverDashboard() {
  const session = await requireRole("CAREGIVER");
  const perms = await prisma.caregiverPermission.findMany({
    where: { caregiverId: session.user.id, approved: true },
    include: {
      patient: {
        include: {
          patient: {
            include: {
              currentMedicines: true,
              labReports: { take: 2, orderBy: { createdAt: "desc" } },
              medicineSchedules: { include: { doseLogs: { take: 10, orderBy: { scheduledAt: "desc" } } } },
            },
          },
        },
      },
    },
  });

  return (
    <AppShell role="CAREGIVER" name={session.user.name}>
      <h1 className="text-2xl font-bold">Elder care dashboard</h1>
      <p className="mt-1 text-sm text-slate-500">Family members who granted you caregiver access.</p>

      {perms.length === 0 && <div className="card mt-6">No patients have approved your caregiver access yet.</div>}

      <div className="mt-6 space-y-6">
        {perms.map(p => {
          const patient = p.patient.patient!;
          const allergies = parseJsonArray(patient.allergies);
          const chronics  = parseJsonArray(patient.chronicDiseases);
          const allDoses = patient.medicineSchedules.flatMap(s => s.doseLogs);
          const missed = allDoses.filter(d => d.status === "MISSED").length;

          return (
            <div key={p.id} className="card">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">{p.patient.name}</h2>
                  <p className="text-xs text-slate-500">{patient.age || "?"} y · {patient.sex || "?"} · {patient.bloodGroup || "—"}</p>
                </div>
                {missed >= 2 && <span className="badge-red">⚠ {missed} missed doses</span>}
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3 text-sm">
                <div>
                  <div className="text-xs font-medium uppercase text-slate-500">Allergies</div>
                  <div className="mt-1">{allergies.length ? allergies.map(a => <span key={a} className="badge-red mr-1 mb-1 inline-block">{a}</span>) : "—"}</div>
                </div>
                <div>
                  <div className="text-xs font-medium uppercase text-slate-500">Chronic</div>
                  <div className="mt-1">{chronics.length ? chronics.map(c => <span key={c} className="badge-yellow mr-1 mb-1 inline-block">{c}</span>) : "—"}</div>
                </div>
                <div>
                  <div className="text-xs font-medium uppercase text-slate-500">Recent lab</div>
                  <div className="mt-1">{patient.labReports[0] ? <><UrgencyBadge level={patient.labReports[0].urgency} /> <span className="ml-2 text-xs">{patient.labReports[0].reportName}</span></> : "—"}</div>
                </div>
              </div>

              <div className="mt-4">
                <div className="text-xs font-medium uppercase text-slate-500">Current medicines</div>
                {patient.currentMedicines.length === 0 ? <p className="text-sm text-slate-500">None</p>
                  : <ul className="mt-1 space-y-0.5 text-sm">{patient.currentMedicines.map(m => <li key={m.id}>• {m.name} {m.dosage} — {m.frequency}</li>)}</ul>}
              </div>

              <div className="mt-4">
                <div className="text-xs font-medium uppercase text-slate-500">Medicine schedule</div>
                {patient.medicineSchedules.length === 0 ? <p className="text-sm text-slate-500">No schedules</p>
                  : patient.medicineSchedules.map(s => {
                      const total = s.doseLogs.length;
                      const taken = s.doseLogs.filter(d => d.status === "TAKEN").length;
                      const pct = total ? Math.round((taken / total) * 100) : 0;
                      return (
                        <div key={s.id} className="mt-2">
                          <div className="flex justify-between text-sm"><span>{s.medicine}</span><span>{pct}%</span></div>
                          <div className="mt-1 h-2 w-full rounded-full bg-slate-100">
                            <div className={`h-2 rounded-full ${pct >= 80 ? "bg-brand-500" : pct >= 50 ? "bg-yellow-500" : "bg-red-500"}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
