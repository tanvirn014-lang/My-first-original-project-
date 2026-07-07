import { requireRole } from "@/lib/guard";
import { AppShell } from "@/components/AppShell";
import { TriageClient } from "./TriageClient";

export default async function TriagePage() {
  const session = await requireRole("PATIENT");
  return (
    <AppShell role="PATIENT" name={session.user.name}>
      <h1 className="text-2xl font-bold">AI Emergency Triage</h1>
      <p className="mt-1 text-sm text-slate-500">
        Describe your symptoms in <span className="font-bangla">বাংলা</span> or English. AI classifies urgency and suggests a care pathway.
        Final clinical decisions belong to your doctor.
      </p>
      <div className="mt-6"><TriageClient /></div>
    </AppShell>
  );
}
