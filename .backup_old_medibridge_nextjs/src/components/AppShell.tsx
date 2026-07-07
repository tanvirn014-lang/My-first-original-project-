"use client";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function AppShell({
  role, name, children,
}: {
  role: string; name: string; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const links = NAV[role] || NAV.PATIENT;
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white font-bold">M</div>
            <div>
              <div className="font-semibold leading-tight">MediBridge AI</div>
              <div className="text-xs text-slate-500">{roleLabel(role)} · {name}</div>
            </div>
          </Link>
          <button className="btn-outline text-sm" onClick={() => signOut({ callbackUrl: "/" })}>Sign out</button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {links.map(l => {
            const active = pathname === l.href || pathname.startsWith(l.href + "/");
            return (
              <Link key={l.href} href={l.href}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${active ? "bg-brand-100 text-brand-700" : "text-slate-600 hover:bg-slate-100"}`}>
                {l.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}

const NAV: Record<string, { href: string; label: string }[]> = {
  PATIENT: [
    { href: "/patient/dashboard", label: "Home" },
    { href: "/patient/passport", label: "Medical Passport" },
    { href: "/patient/emergency", label: "Emergency QR" },
    { href: "/patient/triage", label: "Bangla Triage" },
    { href: "/patient/lab-report", label: "Lab Report" },
    { href: "/patient/medicines", label: "Medicines" },
    { href: "/patient/blood-request", label: "Blood Request" },
    { href: "/patient/family", label: "Family History" },
  ],
  DOCTOR: [
    { href: "/doctor/dashboard", label: "Patients" },
  ],
  DONOR: [
    { href: "/donor/dashboard", label: "Requests" },
  ],
  CAREGIVER: [
    { href: "/caregiver/dashboard", label: "Elder Care" },
  ],
  ADMIN: [
    { href: "/admin/dashboard", label: "Verifications" },
  ],
};

function roleLabel(r: string) {
  return ({ PATIENT: "Patient", DOCTOR: "Doctor", DONOR: "Blood Donor", CAREGIVER: "Caregiver", ADMIN: "Admin" } as Record<string, string>)[r] || r;
}
