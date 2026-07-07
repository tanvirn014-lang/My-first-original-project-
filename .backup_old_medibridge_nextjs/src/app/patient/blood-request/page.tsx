import { requireRole } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { BloodRequestClient } from "./BloodRequestClient";

export default async function BloodRequestPage() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
  const requests = patient ? await prisma.bloodRequest.findMany({
    where: { patientId: patient.id }, orderBy: { createdAt: "desc" },
    include: { notifications: { include: { donor: { include: { user: true } } } } },
  }) : [];

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <h1 className="text-2xl font-bold">Blood Donor Request</h1>
      <p className="mt-1 text-sm text-slate-500">Matching donors get notified instantly. Their contact is shared only after they accept.</p>
      <div className="mt-6">
        <BloodRequestClient defaultBloodGroup={patient?.bloodGroup || ""} requests={requests.map(r => ({
          id: r.id, bloodGroup: r.bloodGroup, location: r.location, units: r.units, urgency: r.urgency, status: r.status, date: r.createdAt.toISOString(),
          notifications: r.notifications.map(n => ({ donor: n.donor.user.name, phone: n.donor.user.phone, response: n.response })),
        }))} />
      </div>
    </AppShell>
  );
}
