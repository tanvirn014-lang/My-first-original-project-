import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions, dashboardPathForRole } from "@/lib/auth";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401 });
  return NextResponse.json({
    authenticated: true,
    user: session.user,
    dashboard: dashboardPathForRole(session.user.role),
  });
}
