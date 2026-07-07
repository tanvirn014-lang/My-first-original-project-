"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";

export function EmergencyView({ data }: { data: any }) {
  const [origin, setOrigin] = useState("");
  const [cached, setCached] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      localStorage.setItem("medibridge.emergency", JSON.stringify(data));
      setCached(true);
    } catch {}
  }, [data]);

  const url = origin ? `${origin}/emergency/${data.code}` : "";

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card text-center">
        <h2 className="font-semibold">Emergency QR Code</h2>
        <p className="mt-1 text-xs text-slate-500">Show this QR to a medic, hospital, or family member.</p>
        <div className="mt-6 flex flex-col items-center">
          {url ? (
            <div className="rounded-lg border-4 border-red-500 bg-white p-4">
              <QRCodeSVG value={url} size={220} level="M" />
            </div>
          ) : <div className="h-[220px] w-[220px] animate-pulse bg-slate-100" />}
          <p className="mt-3 text-sm font-medium">Code: <code className="rounded bg-slate-100 px-2 py-0.5">{data.code.slice(0, 8)}…</code></p>
          {cached && <p className="mt-2 text-xs text-green-600">✓ Cached offline — works without internet on this device.</p>}
        </div>
        <div className="mt-4 flex gap-2">
          <a href={url} target="_blank" rel="noreferrer" className="btn-outline flex-1 text-sm">Open view</a>
          <button className="btn-primary flex-1 text-sm" onClick={() => navigator.clipboard.writeText(url)}>Copy link</button>
        </div>
      </div>

      <div className="card">
        <h2 className="font-semibold">What medics will see</h2>
        <p className="mt-1 text-xs text-slate-500">A limited emergency profile — not the full medical record.</p>
        <dl className="mt-4 space-y-3 text-sm">
          <Row label="Name" value={data.name} />
          <Row label="Age / Sex" value={`${data.age || "?"} / ${data.sex || "?"}`} />
          <Row label="Blood group" value={data.bloodGroup || "—"} bold />
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Allergies</dt>
            <dd className="mt-1">{data.allergies.length ? data.allergies.map((a: string) => <span key={a} className="badge-red mr-1 mb-1 inline-block">{a}</span>) : "None recorded"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Chronic conditions</dt>
            <dd className="mt-1">{data.chronicDiseases.length ? data.chronicDiseases.map((c: string) => <span key={c} className="badge-yellow mr-1 mb-1 inline-block">{c}</span>) : "None recorded"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Current medicines</dt>
            <dd className="mt-1 space-y-1">
              {data.medicines.length === 0 && <span className="text-slate-500">None</span>}
              {data.medicines.map((m: any, i: number) => (
                <div key={i} className="text-xs">• {m.name} <span className="text-slate-500">{m.dosage} — {m.frequency}</span></div>
              ))}
            </dd>
          </div>
          <Row label="Emergency contact" value={data.emergencyName ? `${data.emergencyName} (${data.emergencyContact || "no phone"})` : "Not set"} />
        </dl>

        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          ⚠ For emergency responders only. Full medical history requires patient or caregiver consent.
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className={bold ? "font-bold text-red-700" : "font-medium"}>{value}</dd>
    </div>
  );
}
