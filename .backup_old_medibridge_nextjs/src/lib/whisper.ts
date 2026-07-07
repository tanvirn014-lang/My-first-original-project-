"use client";

// Browser-local Whisper transcription via @xenova/transformers.
// Strategy:
//   1. Prefer locally-hosted model files at /models/{model_id}/  (downloaded via `npm run download-model`)
//   2. Fall back to HuggingFace CDN if local files aren't present
//   3. Also self-host ONNX runtime WASM at /ort/ so CDN issues don't break inference

export type WhisperModelId = "Xenova/whisper-tiny" | "Xenova/whisper-base" | "Xenova/whisper-small";
export type ProgressEvent = { status: string; file?: string; progress?: number; loaded?: number; total?: number };

const DEFAULT_MODEL: WhisperModelId = "Xenova/whisper-base";

let pipelineSingleton: any = null;
let currentModel: WhisperModelId | null = null;
let loadingPromise: Promise<any> | null = null;

async function checkLocalAvailable(model: WhisperModelId): Promise<boolean> {
  try {
    const r = await fetch(`/models/${model}/config.json`, { method: "HEAD", cache: "no-store" });
    return r.ok;
  } catch {
    return false;
  }
}

export async function loadWhisper(
  model: WhisperModelId = DEFAULT_MODEL,
  onProgress?: (e: ProgressEvent) => void,
): Promise<void> {
  if (pipelineSingleton && currentModel === model) return;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const { pipeline, env } = await import("@xenova/transformers");

    // Self-host ONNX WASM if we copied it during postinstall
    try {
      const ortHead = await fetch("/ort/ort-wasm-simd.wasm", { method: "HEAD" });
      if (ortHead.ok) {
        (env.backends as any).onnx.wasm.wasmPaths = "/ort/";
      }
    } catch { /* fall back to CDN */ }

    const localAvailable = await checkLocalAvailable(model);
    if (localAvailable) {
      env.allowLocalModels = true;
      env.allowRemoteModels = false;
      env.localModelPath = "/models/";
      onProgress?.({ status: "Loading model from local files…" });
    } else {
      env.allowLocalModels = false;
      env.allowRemoteModels = true;
      onProgress?.({ status: "Local model not found, downloading from HuggingFace…" });
    }
    env.useBrowserCache = true;

    pipelineSingleton = await pipeline("automatic-speech-recognition", model, {
      progress_callback: onProgress,
      quantized: true,
    });
    currentModel = model;
  })();

  try {
    await loadingPromise;
  } finally {
    loadingPromise = null;
  }
}

export async function transcribeAudio(
  audio: Float32Array,
  language: "bn" | "en",
): Promise<string> {
  if (!pipelineSingleton) throw new Error("Whisper not loaded yet — call loadWhisper() first.");
  const result = await pipelineSingleton(audio, {
    language,
    task: "transcribe",
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: false,
  });
  return (result.text || "").trim();
}

// Record audio from the user's mic and return a 16 kHz mono Float32Array ready for Whisper.
export class AudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    this.chunks = [];
    const mime = pickMime();
    this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.recorder.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.recorder.start();
  }

  async stop(): Promise<Float32Array> {
    if (!this.recorder) throw new Error("Recorder not started");
    const stopped = new Promise<void>(resolve => { this.recorder!.onstop = () => resolve(); });
    this.recorder.stop();
    await stopped;
    this.stream?.getTracks().forEach(t => t.stop());

    const blob = new Blob(this.chunks, { type: this.recorder.mimeType || "audio/webm" });
    return await blobTo16kMono(blob);
  }

  cancel() {
    try { this.recorder?.stop(); } catch {}
    this.stream?.getTracks().forEach(t => t.stop());
  }
}

function pickMime(): string | null {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c)) return c;
  }
  return null;
}

async function blobTo16kMono(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  ctx.close();

  const length = Math.ceil(decoded.duration * 16000);
  const offline = new OfflineAudioContext(1, length, 16000);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}
