"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", role: "PATIENT", bloodGroup: "", specialty: "", location: "" });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  function set<K extends keyof typeof form>(k: K, v: string) { setForm({ ...form, [k]: v }); }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setErr("");
    const r = await fetch("/api/register", { method: "POST", body: JSON.stringify(form) });
    if (!r.ok) { setErr((await r.json()).error || "Registration failed"); setLoading(false); return; }
    await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    const me = await fetch("/api/whoami").then(r => r.json());
    router.push(me.dashboard);
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-b from-brand-50 to-white p-4">
      <div className="w-full max-w-lg card">
        <h1 className="text-2xl font-bold">Create your account</h1>
        <form onSubmit={onSubmit} className="mt-6 grid grid-cols-2 gap-4">
          <div className="col-span-2"><label className="label">I am a</label>
            <select className="input" value={form.role} onChange={e => set("role", e.target.value)}>
              <option value="PATIENT">Patient</option>
              <option value="DOCTOR">Doctor</option>
              <option value="DONOR">Blood donor</option>
              <option value="CAREGIVER">Family caregiver</option>
            </select>
          </div>
          <div><label className="label">Name</label><input className="input" value={form.name} onChange={e => set("name", e.target.value)} required /></div>
          <div><label className="label">Phone</label><input className="input" value={form.phone} onChange={e => set("phone", e.target.value)} /></div>
          <div className="col-span-2"><label className="label">Email</label><input className="input" type="email" value={form.email} onChange={e => set("email", e.target.value)} required /></div>
          <div className="col-span-2"><label className="label">Password</label><input className="input" type="password" value={form.password} onChange={e => set("password", e.target.value)} required minLength={6} /></div>

          {form.role === "PATIENT" && (
            <div><label className="label">Blood group</label>
              <select className="input" value={form.bloodGroup} onChange={e => set("bloodGroup", e.target.value)}>
                <option value="">--</option>{["A+","A-","B+","B-","O+","O-","AB+","AB-"].map(b => <option key={b}>{b}</option>)}
              </select>
            </div>
          )}
          {form.role === "DOCTOR" && (
            <>
              <div><label className="label">Specialty</label><input className="input" value={form.specialty} onChange={e => set("specialty", e.target.value)} required /></div>
              <div><label className="label">Location</label><input className="input" value={form.location} onChange={e => set("location", e.target.value)} /></div>
            </>
          )}
          {form.role === "DONOR" && (
            <>
              <div><label className="label">Blood group</label>
                <select className="input" value={form.bloodGroup} onChange={e => set("bloodGroup", e.target.value)} required>
                  <option value="">--</option>{["A+","A-","B+","B-","O+","O-","AB+","AB-"].map(b => <option key={b}>{b}</option>)}
                </select>
              </div>
              <div><label className="label">Location</label><input className="input" value={form.location} onChange={e => set("location", e.target.value)} required /></div>
            </>
          )}

          {err && <p className="col-span-2 text-sm text-red-600">{err}</p>}
          <button className="btn-primary col-span-2" disabled={loading}>{loading ? "Creating..." : "Create account"}</button>
        </form>
        <p className="mt-6 text-sm text-slate-500">Already have one? <Link href="/login" className="text-brand-600 hover:underline">Sign in</Link></p>
      </div>
    </main>
  );
}
