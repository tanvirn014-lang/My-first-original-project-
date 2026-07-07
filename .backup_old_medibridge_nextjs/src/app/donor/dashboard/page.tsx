import { requireRole } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { DonorClient } from "./DonorClient";

export default async function DonorDashboard() {
  const session = await requireRole("DONOR");
  const donor = await prisma.donor.findUnique({
    where: { userId: session.user.id },
    include: {
      notifications: {
        orderBy: { createdAt: "desc" },
        include: { request: { include: { patient: { include: { user: true } } } } },
      },
    },
  });
  if (!donor) return null;

  const notifications = donor.notifications.map(n => ({
    id: n.id, response: n.response, createdAt: n.createdAt.toISOString(),
    request: {
      bloodGroup: n.request.bloodGroup, location: n.request.location,
      hospital: n.request.hospital, units: n.request.units,
      urgency: n.request.urgency, note: n.request.note,
      patientName: n.request.patient.user.name,
      patientPhone: n.request.patient.user.phone,
    },
  }));

  return (
    <AppShell role="DONOR" name={session.user.name}>
      <h1 className="text-2xl font-bold">Blood donation requests</h1>
      <p className="mt-1 text-sm text-slate-500">You will be notified when a patient matches your blood group ({donor.bloodGroup}) and location ({donor.location}).</p>
      <div className="mt-6"><DonorClient notifications={notifications} /></div>
    </AppShell>
  );
}
