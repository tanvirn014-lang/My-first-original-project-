"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminClient({ users }: { users: { id: string; name: string; email: string; role: string; detail: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function verify(id: string, approve: boolean) {
    setBusy(id);
    await fetch("/api/admin-verify", { method: "POST", body: JSON.stringify({ id, approve }) });
    setBusy(null);
    router.refresh();
  }

  return (
    <ul className="mt-3 divide-y divide-slate-100">
      {users.map(u => (
        <li key={u.id} className="flex items-center justify-between py-3">
          <div>
            <div className="font-medium">{u.name} <span className="badge bg-slate-100 text-slate-700">{u.role}</span></div>
            <div className="text-xs text-slate-500">{u.email}</div>
            <div className="text-xs">{u.detail}</div>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary text-sm" disabled={busy === u.id} onClick={() => verify(u.id, true)}>Verify</button>
            <button className="btn-outline text-sm" disabled={busy === u.id} onClick={() => verify(u.id, false)}>Reject</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
