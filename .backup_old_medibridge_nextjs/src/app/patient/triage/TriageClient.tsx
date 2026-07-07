"use client";
import { useEffect, useRef, useState } from "react";
import { UrgencyBadge } from "@/components/UrgencyBadge";
import { AudioRecorder, loadWhisper, transcribeAudio, type WhisperModelId } from "@/lib/whisper";

type TriageResult = {
  symptoms: string[];
  urgency: "RED" | "ORANGE" | "YELLOW" | "GREEN";
  carePathway: string;
  doctorCategory: string;
  reason: string;
  disclaimer: string;
};

const SAMPLES = [
  { label: "বুকে ব্যথা ও শ্বাসকষ্ট", text: "আমার বুকে প্রচন্ড ব্যথা হচ্ছে এবং শ্বাস নিতে কষ্ট হচ্ছে" },
  { label: "জ্বর ও কাশি", text: "তিন দিন ধরে আমার জ্বর এবং কাশি হচ্ছে" },
  { label: "Headache (English)", text: "I have a mild headache for two days, no fever" },
  { label: "Severe bleeding", text: "There is severe bleeding from a head injury" },
];

type Stage = "idle" | "loading-model" | "ready" | "recording" | "transcribing" | "error";

export function TriageClient() {
  const [text, setText] = useState("");
  const [lang, setLang] = useState<"bn" | "en">("bn");
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [model, setModel] = useState<WhisperModelId>("Xenova/whisper-base");
  const [recordSeconds, setRecordSeconds] = useState(0);

  const recorderRef = useRef<AudioRecorder | null>(null);
  const timerRef = useRef<any>(null);

  // Auto-load the Whisper model when the page mounts. Cached after first run.
  useEffect(() => {
    let cancelled = false;
    setStage("loading-model");
    setProgressLabel("Preparing Bangla voice model…");

    loadWhisper(model, evt => {
      if (cancelled) return;
      const pct = typeof evt.progress === "number" ? Math.min(99, Math.round(evt.progress)) : 0;
      setProgress(pct);
      setProgressLabel(`${evt.status || "Loading"}${evt.file ? ` ${evt.file}` : ""} ${pct}%`);
    })
      .then(() => {
        if (cancelled) return;
        setProgress(100);
        setProgressLabel("");
        setStage("ready");
      })
      .catch(err => {
        if (cancelled) return;
        setStage("error");
        setErrorMsg(`Voice model failed to load: ${err?.message || err}. You can still type your symptoms below.`);
      });

    return () => {
      cancelled = true;
      try { recorderRef.current?.cancel(); } catch {}
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  async function startRecording() {
    if (stage !== "ready" && stage !== "idle") return;
    setErrorMsg("");
    setText("");
    try {
      const rec = new AudioRecorder();
      await rec.start();
      recorderRef.current = rec;
      setStage("recording");
      setRecordSeconds(0);
      timerRef.current = setInterval(() => setRecordSeconds(s => s + 1), 1000);
    } catch (err: any) {
      setStage("ready");
      setErrorMsg(
        err?.name === "NotAllowedError"
          ? "Microphone permission denied. Click the 🔒 lock in the address bar → Site settings → Microphone → Allow → reload."
          : err?.name === "NotFoundError"
          ? "No microphone detected. Check your audio devices."
          : `Mic error: ${err?.message || err?.name || err}`,
      );
    }
  }

  async function stopRecording() {
    if (!recorderRef.current || stage !== "recording") return;
    if (timerRef.current) clearInterval(timerRef.current);
    setStage("transcribing");
    try {
      const audio = await recorderRef.current.stop();
      recorderRef.current = null;
      if (audio.length < 16000 * 0.4) {
        setErrorMsg("Recording too short. Hold the button down and speak for at least 1 second.");
        setStage("ready");
        return;
      }
      const transcribed = await transcribeAudio(audio, lang);
      setText(transcribed);
      setStage("ready");
    } catch (err: any) {
      setErrorMsg(`Transcription failed: ${err?.message || err}. You can type your symptoms below instead.`);
      setStage("ready");
    }
  }

  async function analyze() {
    if (!text.trim()) return;
    setLoading(true); setResult(null);
    const r = await fetch("/api/triage", { method: "POST", body: JSON.stringify({ text, lang }) });
    setLoading(false);
    setResult(await r.json());
  }

  const micDisabled = stage === "loading-model" || stage === "transcribing";

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card">
        <h2 className="font-semibold">Describe symptoms</h2>

        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <button className={`btn ${lang === "bn" ? "btn-primary" : "btn-outline"}`} onClick={() => setLang("bn")}>বাংলা</button>
          <button className={`btn ${lang === "en" ? "btn-primary" : "btn-outline"}`} onClick={() => setLang("en")}>English</button>
          <select
            className="ml-auto rounded-md border border-slate-300 px-2 text-xs"
            value={model}
            disabled={stage === "recording" || stage === "transcribing"}
            onChange={e => setModel(e.target.value as WhisperModelId)}>
            <option value="Xenova/whisper-tiny">tiny (40 MB, fast)</option>
            <option value="Xenova/whisper-base">base (150 MB, balanced)</option>
            <option value="Xenova/whisper-small">small (500 MB, best Bangla)</option>
          </select>
        </div>

        {/* Loading state */}
        {stage === "loading-model" && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Loading voice model (first time only, then cached)…</span>
              <span className="font-mono">{progress}%</span>
            </div>
            <div className="mt-2 h-2 w-full rounded-full bg-slate-200">
              <div className="h-2 rounded-full bg-brand-500 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-2 text-[11px] text-slate-500 truncate">{progressLabel}</p>
          </div>
        )}

        {/* Mic button */}
        {stage !== "loading-model" && (
          <div className="mt-4">
            <button
              onClick={stage === "recording" ? stopRecording : startRecording}
              disabled={micDisabled}
              className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 font-semibold transition disabled:opacity-50 ${
                stage === "recording" ? "bg-red-600 text-white animate-pulse"
                : stage === "transcribing" ? "bg-amber-500 text-white"
                : "bg-brand-600 text-white hover:bg-brand-700"
              }`}>
              {stage === "recording" ? `🔴 Recording… ${recordSeconds}s — tap to stop`
                : stage === "transcribing" ? "✨ Transcribing…"
                : "🎤 Tap to speak"}
            </button>
            <p className="mt-2 text-[11px] text-slate-500">
              ✓ Whisper runs entirely in your browser — no internet needed after first load.
            </p>
          </div>
        )}

        {errorMsg && (
          <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-900">⚠ {errorMsg}</p>
        )}

        <textarea
          className="input mt-4 min-h-[120px] font-bangla"
          placeholder={lang === "bn" ? "এখানে আপনার উপসর্গ লিখুন বা বলুন…" : "Describe your symptoms…"}
          value={text}
          onChange={e => setText(e.target.value)}
        />

        <div className="mt-3">
          <div className="text-xs text-slate-500 mb-1">Sample inputs:</div>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map(s => (
              <button key={s.label} className="rounded-full bg-slate-100 px-3 py-1 text-xs hover:bg-slate-200"
                onClick={() => setText(s.text)}>{s.label}</button>
            ))}
          </div>
        </div>

        <button className="btn-primary mt-4 w-full" onClick={analyze} disabled={!text.trim() || loading}>
          {loading ? "Analyzing…" : "Analyze symptoms"}
        </button>
      </div>

      <div className="card">
        <h2 className="font-semibold">AI urgency result</h2>
        {!result && !loading && <p className="mt-2 text-sm text-slate-500">Result appears here after analysis.</p>}
        {loading && <p className="mt-2 text-sm text-slate-500">Analyzing…</p>}
        {result && (
          <div className="mt-4 space-y-4">
            <div className={`rounded-lg p-4 ${urgencyBg(result.urgency)}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider">Urgency</span>
                <UrgencyBadge level={result.urgency} />
              </div>
              <p className="mt-2 text-sm font-medium">{result.reason}</p>
            </div>

            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Recommended care pathway</div>
              <p className="mt-1 text-sm">{result.carePathway}</p>
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Suggested doctor</div>
              <p className="mt-1 text-sm font-medium">{result.doctorCategory}</p>
            </div>
            {result.symptoms.length > 0 && (
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Detected symptoms</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {result.symptoms.map(s => <span key={s} className="badge bg-slate-100 text-slate-700">{s}</span>)}
                </div>
              </div>
            )}
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">⚠ {result.disclaimer}</div>
          </div>
        )}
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
