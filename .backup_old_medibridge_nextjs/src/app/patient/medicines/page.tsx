import { requireRole } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";

export default async function MedicinesPage() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({ where: { userId: session.user.id } });
  if (!patient) return null;
  const schedules = await prisma.medicineSchedule.findMany({
    where: { patientId: patient.id },
    include: { doseLogs: { orderBy: { scheduledAt: "desc" }, take: 14 } },
  });
  const generics = await prisma.medicineGeneric.findMany({ include: { brands: true } });

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <h1 className="text-2xl font-bold">Medicines</h1>
      <p className="mt-1 text-sm text-slate-500">Course progress, dose logs, and generic-medicine price comparison.</p>

      <div className="card mt-6">
        <h2 className="font-semibold">Active schedules</h2>
        {schedules.length === 0 ? <p className="mt-2 text-sm text-slate-500">No schedules.</p>
          : <ul className="mt-4 space-y-4">
              {schedules.map(s => {
                const total = s.doseLogs.length;
                const taken = s.doseLogs.filter(d => d.status === "TAKEN").length;
                const missed = s.doseLogs.filter(d => d.status === "MISSED").length;
                const pct = total ? Math.round((taken / total) * 100) : 0;
                return (
                  <li key={s.id}>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium">{s.medicine}</div>
                        <div className="text-xs text-slate-500">{s.dosage} · {JSON.parse(s.times).join(", ")}</div>
                      </div>
                      <span className="text-sm">{pct}% taken</span>
                    </div>
                    <div className="mt-2 h-2 w-full rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
                    </div>
                    {missed >= 2 && (
                      <div className="mt-2 rounded bg-amber-50 border border-amber-200 p-2 text-xs text-amber-900">
                        ⚠ {missed} missed doses recently. Caregiver has been alerted (if assigned).
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>}
      </div>

      <div className="card mt-6">
        <h2 className="font-semibold">Generic medicine finder</h2>
        <p className="text-xs text-slate-500">Same generic, strength, dosage form & route. Always verify with your pharmacist/doctor before switching.</p>
        <div className="mt-4 space-y-4">
          {generics.map(g => (
            <div key={g.id} className="rounded-lg border border-slate-200 p-3">
              <div className="font-medium">{g.genericName} {g.strength} <span className="text-xs text-slate-500">({g.dosageForm}, {g.route})</span></div>
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-xs text-slate-500"><th className="text-left">Brand</th><th className="text-left">Manufacturer</th><th className="text-right">Price (BDT)</th></tr></thead>
                <tbody>
                  {[...g.brands].sort((a, b) => a.price - b.price).map((b, i) => (
                    <tr key={b.id} className="border-t border-slate-100">
                      <td className="py-1.5">{b.brandName} {i === 0 && <span className="badge-green ml-1 text-[10px]">Cheapest</span>}</td>
                      <td className="text-slate-600">{b.manufacturer}</td>
                      <td className="text-right font-mono">{b.price.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          ⚠ Substitution must be verified by a qualified pharmacist or doctor. This tool is informational.
        </div>
      </div>
    </AppShell>
  );
}
