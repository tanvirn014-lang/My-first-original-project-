import { requireRole, parseJsonArray } from "@/lib/guard";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/AppShell";

export default async function FamilyPage() {
  const session = await requireRole("PATIENT");
  const patient = await prisma.patient.findUnique({ where: { userId: session.user.id }, include: { familyMembers: true } });
  if (!patient) return null;

  const all = patient.familyMembers.flatMap(f => parseJsonArray(f.diseases));
  const count: Record<string, number> = {};
  for (const d of all) count[d] = (count[d] || 0) + 1;
  const patterns = Object.entries(count).filter(([_, c]) => c >= 2);

  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <h1 className="text-2xl font-bold">Family Disease Tracking</h1>
      <p className="mt-1 text-sm text-slate-500">Repeating diseases across generations may suggest genetic risk. This is awareness only — not a diagnosis.</p>

      <div className="card mt-6">
        <h2 className="font-semibold">Family health tree</h2>
        {patient.familyMembers.length === 0
          ? <p className="mt-2 text-sm text-slate-500">No family members added yet.</p>
          : <ul className="mt-4 space-y-3">
              {patient.familyMembers.map(f => (
                <li key={f.id} className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <div className="font-medium capitalize">{f.relation} — {f.name}</div>
                    <div className="mt-1 flex flex-wrap gap-1">{parseJsonArray(f.diseases).map(d => <span key={d} className="badge bg-slate-100 text-slate-700">{d}</span>)}</div>
                  </div>
                </li>
              ))}
            </ul>}
      </div>

      {patterns.length > 0 && (
        <div className="card mt-6 border-amber-200 bg-amber-50">
          <h2 className="font-semibold text-amber-900">⚠ Repeated disease patterns detected</h2>
          <p className="mt-1 text-xs text-amber-800">These diseases appear in 2+ family members. Consider preventive screening with your doctor.</p>
          <ul className="mt-3 space-y-1 text-sm">
            {patterns.map(([d, c]) => (
              <li key={d}>• <b>{d}</b> — appears in {c} relatives</li>
            ))}
          </ul>
        </div>
      )}
    </AppShell>
  );
}
