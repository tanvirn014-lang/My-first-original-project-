import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "DONOR") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, response } = await req.json();
  if (!["ACCEPTED", "DECLINED"].includes(response)) return NextResponse.json({ error: "bad response" }, { status: 400 });

  const donor = await prisma.donor.findUnique({ where: { userId: session.user.id } });
  if (!donor) return NextResponse.json({ error: "no donor" }, { status: 400 });

  const notif = await prisma.donorNotification.findUnique({ where: { id } });
  if (!notif || notif.donorId !== donor.id) return NextResponse.json({ error: "not yours" }, { status: 403 });

  await prisma.donorNotification.update({ where: { id }, data: { response } });

  if (response === "ACCEPTED") {
    await prisma.bloodRequest.update({ where: { id: notif.requestId }, data: { status: "MATCHED" } });
  }
  await prisma.auditLog.create({ data: { userId: session.user.id, action: "DONOR_RESPOND", detail: response } });
  return NextResponse.json({ ok: true });
}
