import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { EmergencyView } from "./EmergencyView";

export default async function EmergencyPage() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({
    where: { userId: session.user.id },
    include: { user: true, currentMedicines: true },
  });
  if (!patient) return null;

  const emergencyData = {
    code: patient.emergencyCode,
    name: patient.user.name,
    age: patient.age,
    sex: patient.sex,
    bloodGroup: patient.bloodGroup,
    allergies: parseJsonArray(patient.allergies),
    chronicDiseases: parseJsonArray(patient.chronicDiseases),
    medicines: patient.currentMedicines.map(m => ({ name: m.name, dosage: m.dosage, frequency: m.frequency })),
    emergencyName: patient.emergencyName,
    emergencyContact: patient.emergencyContact,
  };

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <EmergencyView data={emergencyData} />
    </AppShell>
  );
}
