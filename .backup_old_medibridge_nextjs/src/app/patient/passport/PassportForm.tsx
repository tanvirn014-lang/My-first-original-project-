"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Med = { id?: string; name: string; dosage: string; frequency: string };

export function PassportForm({ initial }: { initial: any }) {
  const router = useRouter();
  const [state, setState] = useState({
    bloodGroup: initial.bloodGroup,
    age: initial.age,
    sex: initial.sex,
    weight: initial.weight,
    height: initial.height,
    emergencyName: initial.emergencyName,
    emergencyContact: initial.emergencyContact,
    allergies: initial.allergies.join(", "),
    chronicDiseases: initial.chronicDiseases.join(", "),
    medicines: initial.medicines as Med[],
  });
  const [saving, setSaving] = useState(false);

  function set(k: string, v: any) { setState(s => ({ ...s, [k]: v })); }
  function setMed(i: number, k: keyof Med, v: string) {
    const meds = [...state.medicines]; (meds[i] as any)[k] = v; setState(s => ({ ...s, medicines: meds }));
  }
  function addMed() { setState(s => ({ ...s, medicines: [...s.medicines, { name: "", dosage: "", frequency: "" }] })); }
  function rmMed(i: number) { setState(s => ({ ...s, medicines: s.medicines.filter((_, ix) => ix !== i) })); }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    await fetch("/api/passport", { method: "POST", body: JSON.stringify(state) });
    setSaving(false);
    router.refresh();
    alert("Passport saved.");
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <section className="card">
        <h2 className="font-semibold">Basic information</h2>
        <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Field label="Blood group">
            <select className="input" value={state.bloodGroup} onChange={e => set("bloodGroup", e.target.value)}>
              <option value="">--</option>{["A+","A-","B+","B-","O+","O-","AB+","AB-"].map(b => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Age"><input className="input" type="number" value={state.age || ""} onChange={e => set("age", parseInt(e.target.value) || 0)} /></Field>
          <Field label="Sex">
            <select className="input" value={state.sex} onChange={e => set("sex", e.target.value)}>
              <option value="">--</option><option>M</option><option>F</option><option>Other</option>
            </select>
          </Field>
          <Field label="Weight (kg)"><input className="input" type="number" step="0.1" value={state.weight || ""} onChange={e => set("weight", parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Height (cm)"><input className="input" type="number" step="0.1" value={state.height || ""} onChange={e => set("height", parseFloat(e.target.value) || 0)} /></Field>
        </div>
      </section>

      <section className="card">
        <h2 className="font-semibold">Allergies & chronic conditions</h2>
        <p className="text-xs text-slate-500">Comma-separated list. These appear with warnings on the doctor dashboard.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Allergies"><input className="input" value={state.allergies} onChange={e => set("allergies", e.target.value)} placeholder="Penicillin, Sulfa" /></Field>
          <Field label="Chronic diseases"><input className="input" value={state.chronicDiseases} onChange={e => set("chronicDiseases", e.target.value)} placeholder="Hypertension, Diabetes" /></Field>
        </div>
      </section>

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Current medicines</h2>
          <button type="button" className="btn-outline text-sm" onClick={addMed}>+ Add medicine</button>
        </div>
        <div className="mt-4 space-y-3">
          {state.medicines.length === 0 && <p className="text-sm text-slate-500">No medicines added.</p>}
          {state.medicines.map((m, i) => (
            <div key={i} className="grid grid-cols-12 gap-2">
              <input className="input col-span-4" placeholder="Name" value={m.name} onChange={e => setMed(i, "name", e.target.value)} />
              <input className="input col-span-3" placeholder="Dosage" value={m.dosage} onChange={e => setMed(i, "dosage", e.target.value)} />
              <input className="input col-span-4" placeholder="Frequency" value={m.frequency} onChange={e => setMed(i, "frequency", e.target.value)} />
              <button type="button" className="btn-outline col-span-1 text-sm" onClick={() => rmMed(i)}>✕</button>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="font-semibold">Emergency contact</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Name"><input className="input" value={state.emergencyName} onChange={e => set("emergencyName", e.target.value)} /></Field>
          <Field label="Phone"><input className="input" value={state.emergencyContact} onChange={e => set("emergencyContact", e.target.value)} /></Field>
        </div>
      </section>

      <button className="btn-primary" disabled={saving}>{saving ? "Saving..." : "Save passport"}</button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="label">{label}</label>{children}</div>;
}
