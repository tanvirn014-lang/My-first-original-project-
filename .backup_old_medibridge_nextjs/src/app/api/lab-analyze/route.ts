import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { analyzeLabValues } from "@/lib/ai/lab-analyzer";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { reportName, values, rawText } = await req.json();
  const out = analyzeLabValues(values || [], rawText || "");

  if (session.user.role === "PATIENT") {
    const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
    if (patient) {
      await prisma.labReport.create({
        data: {
          patientId: patient.id,
          reportName: reportName || "Lab Report",
          values: JSON.stringify(values || []),
          urgency: out.urgency,
          reason: out.reason,
          rawText: rawText || null,
        },
      });
    }
  }
  return NextResponse.json(out);
}
