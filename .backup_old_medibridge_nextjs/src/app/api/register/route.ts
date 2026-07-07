import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";

export async function POST(req: Request) {
  const body = await req.json();
  const { name, email, phone, password, role, bloodGroup, specialty, location } = body;
  if (!name || !email || !password || !role) return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return NextResponse.json({ error: "Email already in use" }, { status: 400 });

  const hashed = await bcrypt.hash(password, 10);
  try {
    await prisma.user.create({
      data: {
        email, phone, password: hashed, name, role,
        verified: role === "PATIENT" || role === "CAREGIVER", // doctors/donors require admin verify
        ...(role === "PATIENT" && { patient: { create: { bloodGroup: bloodGroup || null } } }),
        ...(role === "DOCTOR"  && { doctor:  { create: { specialty: specialty || "General Medicine", location: location || null } } }),
        ...(role === "DONOR"   && { donor:   { create: { bloodGroup: bloodGroup || "O+", location: location || "" } } }),
      },
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
