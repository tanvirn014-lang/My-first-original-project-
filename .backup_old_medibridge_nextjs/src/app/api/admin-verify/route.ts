import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, approve } = await req.json();
  if (approve) {
    await prisma.user.update({ where: { id }, data: { verified: true } });
    await prisma.auditLog.create({ data: { userId: session.user.id, action: "ADMIN_VERIFY", detail: `user=${id}` } });
  } else {
    await prisma.user.delete({ where: { id } });
    await prisma.auditLog.create({ data: { userId: session.user.id, action: "ADMIN_REJECT", detail: `user=${id}` } });
  }
  return NextResponse.json({ ok: true });
}
