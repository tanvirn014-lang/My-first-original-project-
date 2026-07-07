"use client";
import { useState } from "react";
import { UrgencyBadge } from "@/components/UrgencyBadge";

type Value = { name: string; value: number | string; unit: string; reference: string };
type Result = {
  urgency: "RED" | "ORANGE" | "YELLOW" | "GREEN";
  reason: string;
  flaggedValues: { name: string; value: number; reference: string; severity: string }[];
  pathway: string;
  disclaimer: string;
};

const SAMPLES: Record<string, Value[]> = {
  "Cardiac (high risk)": [
    { name: "Troponin I", value: 1.2, unit: "ng/mL", reference: "<0.04" },
    { name: "CRP", value: 45, unit: "mg/L", reference: "<10" },
  ],
  "Diabetes (uncontrolled)": [
    { name: "Fasting Glucose", value: 185, unit: "mg/dL", reference: "70-100" },
    { name: "HbA1c", value: 8.4, unit: "%", reference: "<5.7" },
  ],
  "Routine CBC": [
    { name: "Hemoglobin", value: 13.2, unit: "g/dL", reference: "12-16" },
    { name: "WBC", value: 7.5, unit: "K/uL", reference: "4-11" },
    { name: "Platelet", value: 250, unit: "K/uL", reference: "150-450" },
  ],
  "Anemia": [
    { name: "Hemoglobin", value: 7.5, unit: "g/dL", reference: "12-16" },
  ],
};

export function LabClient({ previous }: { previous: { id: string; name: string; urgency: string; reason: string; date: string }[] }) {
  const [reportName, setReportName] = useState("Lab Report");
  const [rows, setRows] = useState<Value[]>([{ name: "", value: "", unit: "", reference: "" }]);
  const [rawText, setRawText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  function setRow(i: number, k: keyof Value, v: any) {
    const r = [...rows]; (r[i] as any)[k] = v; setRows(r);
  }
  function addRow() { setRows([...rows, { name: "", value: "", unit: "", reference: "" }]); }
  function rmRow(i: number) { setRows(rows.filter((_, ix) => ix !== i)); }
  function loadSample(k: string) { setRows(SAMPLES[k]); setReportName(k); }

  async function analyze() {
    setLoading(true); setResult(null);
    const values = rows
      .filter(r => r.name && r.value !== "")
      .map(r => ({ name: r.name, value: typeof r.value === "string" ? parseFloat(r.value) : r.value, unit: r.unit, reference: r.reference }));
    const r = await fetch("/api/lab-analyze", { method: "POST", body: JSON.stringify({ reportName, values, rawText }) });
    setResult(await r.json());
    setLoading(false);
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="space-y-4">
        <div className="card">
          <h2 className="font-semibold">Report values</h2>
          <input className="input mt-3" placeholder="Report name (e.g. Cardiac Panel)" value={reportName} onChange={e => setReportName(e.target.value)} />

          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="text-slate-500">Quick samples:</span>
            {Object.keys(SAMPLES).map(k => (
              <button key={k} className="rounded-full bg-slate-100 px-2 py-1 hover:bg-slate-200" onClick={() => loadSample(k)}>{k}</button>
            ))}
          </div>

          <div className="mt-4 space-y-2">
            <div className="grid grid-cols-12 gap-2 text-xs font-medium text-slate-500">
              <span className="col-span-4">Test name</span>
              <span className="col-span-2">Value</span>
              <span className="col-span-2">Unit</span>
              <span className="col-span-3">Reference</span>
              <span></span>
            </div>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                <input className="input col-span-4" placeholder="e.g. Troponin I" value={r.name} onChange={e => setRow(i, "name", e.target.value)} />
                <input className="input col-span-2" type="number" step="0.01" value={r.value} onChange={e => setRow(i, "value", e.target.value)} />
                <input className="input col-span-2" placeholder="ng/mL" value={r.unit} onChange={e => setRow(i, "unit", e.target.value)} />
                <input className="input col-span-3" placeholder="<0.04" value={r.reference} onChange={e => setRow(i, "reference", e.target.value)} />
                <button className="btn-outline col-span-1 text-xs" onClick={() => rmRow(i)}>✕</button>
              </div>
            ))}
            <button className="btn-outline w-full text-sm" onClick={addRow}>+ Add row</button>
          </div>
        </div>

        <div className="card">
          <h2 className="font-semibold">Or paste report text</h2>
          <p className="text-xs text-slate-500">Critical keywords like "stroke", "bleeding", "myocardial infarction" auto-flag the report as RED.</p>
          <textarea className="input mt-3 min-h-[80px]" placeholder="Paste any report comment text here..." value={rawText} onChange={e => setRawText(e.target.value)} />
        </div>

        <button className="btn-primary w-full" disabled={loading} onClick={analyze}>{loading ? "Analyzing..." : "Analyze urgency"}</button>
      </div>

      <div className="space-y-4">
        <div className="card">
          <h2 className="font-semibold">Urgency assessment</h2>
          {!result && <p className="mt-2 text-sm text-slate-500">Add values, then click Analyze.</p>}
          {result && (
            <div className="mt-3 space-y-4">
              <div className={`rounded-lg p-4 ${urgencyBg(result.urgency)}`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider">Overall urgency</span>
                  <UrgencyBadge level={result.urgency} />
                </div>
                <p className="mt-2 text-sm">{result.reason}</p>
              </div>
              {result.flaggedValues.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Flagged values</div>
                  <ul className="mt-2 space-y-2 text-sm">
                    {result.flaggedValues.map((f, i) => (
                      <li key={i} className="flex items-center justify-between rounded border border-slate-200 p-2">
                        <span><span className="font-medium">{f.name}</span> <span className="text-slate-500 text-xs">(ref {f.reference})</span></span>
                        <span className="flex items-center gap-2"><span className="font-mono">{f.value || ""}</span><UrgencyBadge level={f.severity} /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Care pathway</div>
                <p className="mt-1 text-sm">{result.pathway}</p>
              </div>
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">⚠ {result.disclaimer}</div>
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="font-semibold">Previous reports</h2>
          {previous.length === 0
            ? <p className="mt-2 text-sm text-slate-500">No saved reports yet.</p>
            : <ul className="mt-3 space-y-2 text-sm">
                {previous.map(r => (
                  <li key={r.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-slate-500">{new Date(r.date).toLocaleDateString()}</div>
                    </div>
                    <UrgencyBadge level={r.urgency} />
                  </li>
                ))}
              </ul>}
        </div>
      </div>
    </div>
  );
}

function urgencyBg(u: string) {
  return u === "RED" ? "bg-red-50 border border-red-300"
    : u === "ORANGE" ? "bg-orange-50 border border-orange-300"
    : u === "YELLOW" ? "bg-yellow-50 border border-yellow-300"
    : "bg-green-50 border border-green-300";
}
