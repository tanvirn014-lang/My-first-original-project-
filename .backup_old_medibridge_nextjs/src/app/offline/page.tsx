"use client";
import { useEffect, useState } from "react";

export default function OfflinePage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("medibridge.emergency");
      if (raw) setData(JSON.parse(raw));
    } catch {}
  }, []);

  return (
    <main className="min-h-screen bg-red-50 p-4">
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl border-4 border-red-600 bg-white p-5 shadow-xl">
          <div className="text-center">
            <div className="text-xs font-bold uppercase text-red-700">Offline emergency mode</div>
            <h1 className="mt-1 text-xl font-bold">You're offline</h1>
            <p className="mt-1 text-xs text-slate-500">Showing your cached emergency profile.</p>
          </div>

          {!data && (
            <p className="mt-6 text-center text-sm text-slate-500">
              No cached profile. Visit the Emergency QR page once while online to enable offline mode.
            </p>
          )}

          {data && (
            <div className="mt-5">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Item label="Name" value={data.name} />
                <Item label="Blood" value={data.bloodGroup || "—"} big />
              </div>
              <Section title="⚠ Allergies">
                {(data.allergies || []).length ? data.allergies.map((a: string) => <span key={a} className="badge-red mr-1 mb-1 inline-block">{a}</span>) : <span className="text-slate-500 text-sm">None</span>}
              </Section>
              <Section title="Chronic">
                {(data.chronicDiseases || []).length ? data.chronicDiseases.map((c: string) => <span key={c} className="badge-yellow mr-1 mb-1 inline-block">{c}</span>) : <span className="text-slate-500 text-sm">None</span>}
              </Section>
              <Section title="Medicines">
                {(data.medicines || []).length === 0 ? <span className="text-slate-500 text-sm">None</span>
                  : <ul className="text-sm space-y-1">{data.medicines.map((m: any, i: number) => <li key={i}>• {m.name} {m.dosage}</li>)}</ul>}
              </Section>
              {data.emergencyContact && (
                <a href={`tel:${data.emergencyContact}`} className="btn-danger mt-4 w-full">📞 Call {data.emergencyName} — {data.emergencyContact}</a>
              )}
              <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900">
                Cached locally on this device. Reconnect to sync.
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function Item({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={big ? "text-2xl font-bold text-red-700" : "font-semibold"}>{value}</div>
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-700">{title}</div>
      <div className="mt-2">{children}</div>
    </div>
  );
}
