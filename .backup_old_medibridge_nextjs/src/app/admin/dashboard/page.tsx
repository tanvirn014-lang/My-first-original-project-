import { requireRole } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { AdminClient } from "./AdminClient";

export default async function AdminDashboard() {
  const session = await requireRole("ADMIN");

  const pendingUsers = await prisma.user.findMany({
    where: { verified: false, role: { in: ["DOCTOR", "DONOR", "PHARMACY"] } },
    include: { doctor: true, donor: true },
    orderBy: { createdAt: "desc" },
  });

  const stats = {
    patients: await prisma.user.count({ where: { role: "PATIENT" } }),
    doctors:  await prisma.user.count({ where: { role: "DOCTOR", verified: true } }),
    donors:   await prisma.user.count({ where: { role: "DONOR", verified: true } }),
    requests: await prisma.bloodRequest.count(),
    reports:  await prisma.labReport.count(),
    triage:   await prisma.triageResult.count(),
  };

  const recentLogs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { user: true } });

  return (
    <AppShell role="ADMIN" name={session.user.name}>
      <h1 className="text-2xl font-bold">Platform admin</h1>
      <p className="mt-1 text-sm text-slate-500">Verifications, audit logs, and platform statistics.</p>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        {Object.entries(stats).map(([k, v]) => (
          <div key={k} className="card text-center">
            <div className="text-2xl font-bold">{v}</div>
            <div className="text-xs uppercase tracking-wide text-slate-500">{k}</div>
          </div>
        ))}
      </div>

      <div className="card mt-6">
        <h2 className="font-semibold">Pending verifications</h2>
        {pendingUsers.length === 0
          ? <p className="mt-2 text-sm text-slate-500">No pending verifications.</p>
          : <AdminClient users={pendingUsers.map(u => ({
              id: u.id, name: u.name, email: u.email, role: u.role,
              detail: u.doctor ? `${u.doctor.specialty} · BMDC ${u.doctor.bmdc || "—"} · ${u.doctor.location || "—"}` :
                      u.donor ? `${u.donor.bloodGroup} · ${u.donor.location}` : "",
            }))} />}
      </div>

      <div className="card mt-6">
        <h2 className="font-semibold">Recent audit log</h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {recentLogs.map(l => (
            <li key={l.id} className="flex justify-between py-2">
              <div><span className="font-mono text-xs text-slate-500">{new Date(l.createdAt).toLocaleString()}</span> · <b>{l.action}</b> {l.detail && <span className="text-slate-600">— {l.detail}</span>}</div>
              <span className="text-xs text-slate-500">{l.user?.name || "system"}</span>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}
