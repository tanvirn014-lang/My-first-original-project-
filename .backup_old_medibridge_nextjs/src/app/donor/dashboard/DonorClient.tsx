"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function DonorClient({ notifications }: { notifications: any[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function respond(id: string, response: "ACCEPTED" | "DECLINED") {
    setBusy(id);
    await fetch("/api/donor-respond", { method: "POST", body: JSON.stringify({ id, response }) });
    setBusy(null); router.refresh();
  }

  if (!notifications.length) return <div className="card">No matching requests yet. You'll be notified when there's a match.</div>;

  return (
    <ul className="space-y-3">
      {notifications.map(n => (
        <li key={n.id} className="card">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold text-red-700">{n.request.bloodGroup}</span>
                <span className={`badge ${n.request.urgency === "EMERGENCY" ? "badge-red" : n.request.urgency === "URGENT" ? "badge-orange" : "badge-yellow"}`}>{n.request.urgency}</span>
              </div>
              <div className="mt-1 text-sm">
                <b>{n.request.units}</b> unit{n.request.units > 1 ? "s" : ""} needed at <b>{n.request.hospital || "—"}</b>, {n.request.location}
              </div>
              {n.request.note && <p className="mt-1 text-xs text-slate-500">"{n.request.note}"</p>}
              <p className="mt-1 text-xs text-slate-500">Requested {new Date(n.createdAt).toLocaleString()}</p>

              {n.response === "ACCEPTED" && (
                <div className="mt-3 rounded-lg bg-green-50 border border-green-200 p-3 text-sm">
                  ✓ You accepted. Patient contact: <b>{n.request.patientName}</b>
                  {n.request.patientPhone && <> · <a className="text-brand-700 underline" href={`tel:${n.request.patientPhone}`}>{n.request.patientPhone}</a></>}
                </div>
              )}
              {n.response === "DECLINED" && <div className="mt-3 text-xs text-slate-500">You declined this request.</div>}
            </div>
            {n.response === "PENDING" && (
              <div className="flex gap-2">
                <button className="btn-primary text-sm" disabled={busy === n.id} onClick={() => respond(n.id, "ACCEPTED")}>Accept</button>
                <button className="btn-outline text-sm" disabled={busy === n.id} onClick={() => respond(n.id, "DECLINED")}>Decline</button>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
