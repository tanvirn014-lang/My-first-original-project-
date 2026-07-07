import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { runTriage } from "@/lib/ai/triage";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { text, lang } = await req.json();
  if (!text || typeof text !== "string") return NextResponse.json({ error: "text required" }, { status: 400 });

  const result = await runTriage(text);

  if (session.user.role === "PATIENT") {
    const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
    if (patient) {
      await prisma.triageResult.create({
        data: {
          patientId: patient.id,
          inputText: text,
          inputLang: lang || "bn",
          symptoms: JSON.stringify(result.symptoms),
          urgency: result.urgency,
          carePathway: result.carePathway,
          doctorCategory: result.doctorCategory,
        },
      });
    }
  }

  return NextResponse.json(result);
}
