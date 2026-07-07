import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, dashboardPathForRole } from "./auth";

export async function requireRole(role: string) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role !== role) redirect(dashboardPathForRole(session.user.role));
  return session;
}

export async function requireAnyRole(roles: string[]) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!roles.includes(session.user.role)) redirect(dashboardPathForRole(session.user.role));
  return session;
}

export function parseJsonArray(s: string | null | undefined): string[] {
  if (!s) return [];
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; }
}
