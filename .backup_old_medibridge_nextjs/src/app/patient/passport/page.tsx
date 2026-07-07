import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { PassportForm } from "./PassportForm";

export default async function PassportPage() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({
    where: { userId: session.user.id },
    include: { currentMedicines: true },
  });
  if (!patient) return null;

  const data = {
    bloodGroup: patient.bloodGroup || "",
    age: patient.age || 0, sex: patient.sex || "",
    weight: patient.weight || 0, height: patient.height || 0,
    allergies: parseJsonArray(patient.allergies),
    chronicDiseases: parseJsonArray(patient.chronicDiseases),
    emergencyName: patient.emergencyName || "",
    emergencyContact: patient.emergencyContact || "",
    medicines: patient.currentMedicines,
  };

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <h1 className="text-2xl font-bold">Smart Medical Passport</h1>
      <p className="mt-1 text-sm text-slate-500">This information powers the emergency QR, doctor summary, and AI safety rules.</p>
      <div className="mt-6">
        <PassportForm initial={data} />
      </div>
    </AppShell>
  );
}
