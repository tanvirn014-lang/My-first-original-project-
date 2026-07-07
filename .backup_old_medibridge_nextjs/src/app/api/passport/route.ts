import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "PATIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const allergies = String(body.allergies || "").split(",").map((s: string) => s.trim()).filter(Boolean);
  const chronics  = String(body.chronicDiseases || "").split(",").map((s: string) => s.trim()).filter(Boolean);

  await prisma.patient.update({
    where: { userId: session.user.id },
    data: {
      bloodGroup: body.bloodGroup || null,
      age: body.age || null,
      sex: body.sex || null,
      weight: body.weight || null,
      height: body.height || null,
      allergies: JSON.stringify(allergies),
      chronicDiseases: JSON.stringify(chronics),
      emergencyName: body.emergencyName || null,
      emergencyContact: body.emergencyContact || null,
    },
  });

  const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
  if (!patient) return NextResponse.json({ error: "Patient missing" }, { status: 404 });

  await prisma.currentMedicine.deleteMany({ where: { patientId: patient.id } });
  if (Array.isArray(body.medicines) && body.medicines.length) {
    await prisma.currentMedicine.createMany({
      data: body.medicines
        .filter((m: any) => m.name)
        .map((m: any) => ({ patientId: patient.id, name: m.name, dosage: m.dosage || "", frequency: m.frequency || "" })),
    });
  }
  return NextResponse.json({ ok: true });
}
