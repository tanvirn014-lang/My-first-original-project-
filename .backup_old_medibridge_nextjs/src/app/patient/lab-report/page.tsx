import { requireRole } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { LabClient } from "./LabClient";

export default async function LabPage() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
  const reports = patient ? await prisma.labReport.findMany({
    where: { patientId: patient.id }, orderBy: { createdAt: "desc" }, take: 5,
  }) : [];

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <h1 className="text-2xl font-bold">Lab Report Urgency Analyzer</h1>
      <p className="mt-1 text-sm text-slate-500">Enter lab values manually or paste report text. AI flags critical values and explains the urgency.</p>
      <div className="mt-6"><LabClient previous={reports.map(r => ({ id: r.id, name: r.reportName, urgency: r.urgency, reason: r.reason, date: r.createdAt.toISOString() }))} /></div>
    </AppShell>
  );
}
