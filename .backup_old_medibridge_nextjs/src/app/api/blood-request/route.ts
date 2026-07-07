import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "PATIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
  if (!patient) return NextResponse.json({ error: "No patient profile" }, { status: 400 });

  const { bloodGroup, location, hospital, units, urgency, note } = await req.json();
  if (!bloodGroup || !location) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

  const request = await prisma.bloodRequest.create({
    data: { patientId: patient.id, bloodGroup, location, hospital: hospital || null, units: units || 1, urgency: urgency || "URGENT", note: note || null },
  });

  // Match donors: same blood group + same location (case-insensitive)
  const matched = await prisma.donor.findMany({
    where: { bloodGroup, available: true, location: { contains: location } },
  });

  if (matched.length) {
    await prisma.donorNotification.createMany({
      data: matched.map(d => ({ donorId: d.id, requestId: request.id })),
    });
  }

  await prisma.auditLog.create({
    data: { userId: session.user.id, action: "BLOOD_REQUEST", detail: `${bloodGroup} ${location} matched=${matched.length}` },
  });

  return NextResponse.json({ ok: true, matched: matched.length, requestId: request.id });
}
