"use client";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";

const QUICK = [
  { label: "Patient",   email: "rahim@demo.bd" },
  { label: "Elder",     email: "ammu@demo.bd" },
  { label: "Doctor",    email: "dr.karim@demo.bd" },
  { label: "Donor",     email: "donor.shahid@demo.bd" },
  { label: "Caregiver", email: "caregiver@demo.bd" },
  { label: "Admin",     email: "admin@demo.bd" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("rahim@demo.bd");
  const [password, setPassword] = useState("demo1234");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setErr("");
    const r = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (r?.error) { setErr("Invalid email or password."); return; }
    const res = await fetch("/api/whoami");
    const j = await res.json();
    router.push(j.dashboard);
    router.refresh();
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-b from-brand-50 to-white p-4">
      <div className="w-full max-w-md card">
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="mt-1 text-sm text-slate-500">Use a demo account to explore each role.</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label className="label">Email</label>
            <input className="input" value={email} onChange={e => setEmail(e.target.value)} required type="email" />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" value={password} onChange={e => setPassword(e.target.value)} required type="password" />
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button className="btn-primary w-full" disabled={loading}>{loading ? "Signing in..." : "Sign in"}</button>
        </form>

        <div className="mt-6">
          <p className="text-xs font-medium text-slate-500">Quick demo logins (password <code>demo1234</code>):</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK.map(q => (
              <button key={q.email} className="btn-outline text-xs"
                onClick={() => { setEmail(q.email); setPassword("demo1234"); }}>
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-sm text-slate-500">
          New here? <Link href="/register" className="text-brand-600 hover:underline">Create an account</Link>
        </p>
      </div>
    </main>
  );
}
