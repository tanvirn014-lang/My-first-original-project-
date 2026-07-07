// Copies ONNX Runtime WASM files from node_modules into public/ort/
// so the browser loads them from the same origin instead of jsdelivr CDN.
//
// Run automatically by `postinstall`. Safe to re-run.

import { mkdir, copyFile, readdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");

const candidates = [
  join(projectRoot, "node_modules", "@xenova", "transformers", "dist"),
  join(projectRoot, "node_modules", "onnxruntime-web", "dist"),
];

const destDir = join(projectRoot, "public", "ort");

async function exists(p) { try { await stat(p); return true; } catch { return false; } }

async function copyWasmFrom(src) {
  if (!(await exists(src))) return 0;
  await mkdir(destDir, { recursive: true });
  const files = await readdir(src);
  let copied = 0;
  for (const f of files) {
    if (!f.endsWith(".wasm") && !f.endsWith(".mjs")) continue;
    const from = join(src, f);
    const to = join(destDir, f);
    if (await exists(to)) continue;
    await copyFile(from, to);
    copied += 1;
  }
  return copied;
}

let total = 0;
for (const src of candidates) {
  total += await copyWasmFrom(src);
}
if (total > 0) {
  console.log(`✓ Copied ${total} ONNX runtime file(s) to public/ort/`);
} else {
  console.log("• ONNX runtime files already in public/ort/ (or no source found).");
}
