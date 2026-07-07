"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function BloodRequestClient({ defaultBloodGroup, requests }: { defaultBloodGroup: string; requests: any[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ bloodGroup: defaultBloodGroup, location: "Chittagong", hospital: "", units: 1, urgency: "URGENT", note: "" });
  const [creating, setCreating] = useState(false);
  const [matchCount, setMatchCount] = useState<number | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true); setMatchCount(null);
    const r = await fetch("/api/blood-request", { method: "POST", body: JSON.stringify(form) });
    const j = await r.json();
    setCreating(false);
    if (j.ok) {
      setMatchCount(j.matched);
      router.refresh();
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <form onSubmit={submit} className="card space-y-4">
        <h2 className="font-semibold">New blood request</h2>
        <div>
          <label className="label">Blood group</label>
          <select className="input" value={form.bloodGroup} onChange={e => setForm({ ...form, bloodGroup: e.target.value })} required>
            <option value="">--</option>{["A+","A-","B+","B-","O+","O-","AB+","AB-"].map(b => <option key={b}>{b}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Location</label><input className="input" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} required /></div>
          <div><label className="label">Units needed</label><input className="input" type="number" min={1} max={10} value={form.units} onChange={e => setForm({ ...form, units: parseInt(e.target.value) || 1 })} /></div>
        </div>
        <div><label className="label">Hospital (optional)</label><input className="input" value={form.hospital} onChange={e => setForm({ ...form, hospital: e.target.value })} /></div>
        <div><label className="label">Urgency</label>
          <select className="input" value={form.urgency} onChange={e => setForm({ ...form, urgency: e.target.value })}>
            <option>EMERGENCY</option><option>URGENT</option><option>ROUTINE</option>
          </select>
        </div>
        <div><label className="label">Note</label><textarea className="input" rows={2} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
        <button className="btn-primary w-full" disabled={creating}>{creating ? "Sending..." : "Send request to matching donors"}</button>
        {matchCount !== null && (
          <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-sm text-green-900">
            ✓ Request sent. <b>{matchCount}</b> donor{matchCount === 1 ? "" : "s"} matched and notified.
          </div>
        )}
      </form>

      <div className="card">
        <h2 className="font-semibold">My requests</h2>
        {requests.length === 0
          ? <p className="mt-2 text-sm text-slate-500">No requests yet.</p>
          : <ul className="mt-3 space-y-3">
              {requests.map(r => (
                <li key={r.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <div className="font-medium">{r.bloodGroup} · {r.units} unit{r.units > 1 ? "s" : ""} · {r.location}</div>
                    <span className={`badge ${r.urgency === "EMERGENCY" ? "badge-red" : r.urgency === "URGENT" ? "badge-orange" : "badge-yellow"}`}>{r.urgency}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{new Date(r.date).toLocaleString()} · {r.status}</div>

                  {r.notifications.length === 0
                    ? <div className="mt-2 text-xs text-slate-500">No donors notified yet.</div>
                    : <div className="mt-2 space-y-1">
                        {r.notifications.map((n: any, i: number) => (
                          <div key={i} className="flex items-center justify-between text-xs">
                            <span>{n.donor}</span>
                            <span>{n.response === "ACCEPTED"
                              ? <span className="badge-green">✓ Accepted{n.phone ? ` — ${n.phone}` : ""}</span>
                              : n.response === "DECLINED"
                              ? <span className="badge bg-slate-200 text-slate-700">Declined</span>
                              : <span className="badge-yellow">Awaiting response</span>}
                            </span>
                          </div>
                        ))}
                      </div>}
                </li>
              ))}
            </ul>}
      </div>
    </div>
  );
}
