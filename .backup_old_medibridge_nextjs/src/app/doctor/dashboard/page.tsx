import Link from "next/link";
import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { UrgencyBadge } from "@/components/UrgencyBadge";

export default async function DoctorHome() {
  const session = await requireRole("DOCTOR");
  const doctor = await prisma.doctor.findUnique({
    where: { userId: session.user.id },
    include: {
      appointments: {
        orderBy: { scheduledAt: "asc" },
        include: { patient: { include: { user: true, labReports: { take: 1, orderBy: { createdAt: "desc" } } } } },
      },
    },
  });
  if (!doctor) return null;

  return (
    <AppShell role="DOCTOR" name={session.user.name}>
      <h1 className="text-2xl font-bold">Dr. {session.user.name} <span className="text-base font-normal text-slate-500">— {doctor.specialty}</span></h1>
      <p className="mt-1 text-sm text-slate-500">Patients in your queue. Click any to see the full AI-generated summary.</p>

      <div className="card mt-6">
        <h2 className="font-semibold">Patient queue</h2>
        {doctor.appointments.length === 0
          ? <p className="mt-2 text-sm text-slate-500">No appointments yet.</p>
          : <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="pb-2">Serial</th><th>Patient</th><th>Age</th><th>Allergies</th><th>Latest lab</th><th>Status</th><th></th>
                </tr>
              </thead>
              <tbody>
                {doctor.appointments.map(a => {
                  const allergies = parseJsonArray(a.patient.allergies);
                  const lab = a.patient.labReports[0];
                  return (
                    <tr key={a.id} className="border-b border-slate-100">
                      <td className="py-3 font-mono">#{a.serial}</td>
                      <td>
                        <div className="font-medium">{a.patient.user.name}</div>
                        <div className="text-xs text-slate-500">{new Date(a.scheduledAt).toLocaleString()}</div>
                      </td>
                      <td>{a.patient.age || "?"}</td>
                      <td className="space-x-1">
                        {allergies.length === 0 ? <span className="text-slate-400">—</span> : allergies.slice(0, 2).map(x => <span key={x} className="badge-red">{x}</span>)}
                      </td>
                      <td>{lab ? <UrgencyBadge level={lab.urgency} /> : <span className="text-slate-400">—</span>}</td>
                      <td>{a.status}</td>
                      <td className="text-right">
                        <Link href={`/doctor/patient/${a.patient.id}`} className="btn-outline text-xs">Open chart →</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>}
      </div>
    </AppShell>
  );
}
