// Downloads a Whisper model from HuggingFace into public/models/
// so the browser can load it from the same origin (no CDN dependency at runtime).
//
// Usage:
//   npm run download-model              # default = Xenova/whisper-base
//   MODEL=Xenova/whisper-small npm run download-model
//
// Notes:
//   - Files are ~150 MB for base, ~500 MB for small. Cached on disk; only run once.
//   - If huggingface.co is blocked on your network, set MIRROR=https://hf-mirror.com
//   - You can also pre-download on another machine and copy public/models/ over.

import { mkdir, writeFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");

const MODEL = process.env.MODEL || "Xenova/whisper-base";
const MIRROR = process.env.MIRROR || "https://huggingface.co";
const BASE = `${MIRROR}/${MODEL}/resolve/main`;
const ROOT = join(projectRoot, "public", "models", MODEL);

// Required files for ASR with quantized weights
const FILES = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "generation_config.json",
  "preprocessor_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
];

async function fileExists(p) {
  try { await stat(p); return true; } catch { return false; }
}

function fmt(bytes) { return (bytes / 1024 / 1024).toFixed(1) + " MB"; }

async function download(relPath) {
  const dest = join(ROOT, relPath);
  if (await fileExists(dest)) {
    console.log(`  ✓ already downloaded: ${relPath}`);
    return;
  }
  const url = `${BASE}/${relPath}`;
  console.log(`  ↓ downloading: ${relPath}`);
  await mkdir(dirname(dest), { recursive: true });

  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error(`Network error reaching ${url}: ${e.message}\n` +
      `→ If huggingface.co is blocked, retry with: MIRROR=https://hf-mirror.com npm run download-model`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPath}`);

  const total = Number(res.headers.get("content-length") || 0);
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  let lastLog = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (total && Date.now() - lastLog > 250) {
      const pct = ((received / total) * 100).toFixed(1);
      process.stdout.write(`\r    ${pct.padStart(5)} %  ${fmt(received).padStart(8)} / ${fmt(total)}`);
      lastLog = Date.now();
    }
  }
  if (total) process.stdout.write("\n");

  const buffer = Buffer.concat(chunks.map(c => Buffer.from(c)));
  await writeFile(dest, buffer);
  console.log(`    saved (${fmt(buffer.length)})`);
}

console.log(`\nDownloading model: ${MODEL}`);
console.log(`From:   ${MIRROR}`);
console.log(`To:     public/models/${MODEL}/`);
console.log();

let failed = false;
for (const f of FILES) {
  try {
    await download(f);
  } catch (e) {
    console.error(`  ✗ ${f} — ${e.message}`);
    failed = true;
    break;
  }
}

if (failed) {
  console.error("\n✗ Download failed. See message above. The browser will fall back to remote loading.");
  process.exit(1);
} else {
  console.log("\n✓ Model files ready. The browser will now load Whisper from /models/ (no network needed).");
}
