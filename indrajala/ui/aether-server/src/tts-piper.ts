/**
 * INDRAJĀLA · AETHER — Local Neural TTS (Piper)
 *
 * Fully self-hosted, offline neural TTS using rhasspy/piper (ONNX inference).
 * This is the product's CANONICAL voice — no network call, no cloud key, no
 * third-party dependency. Models live on disk inside the deployment image.
 *
 * Environment:
 *   PIPER_BIN          path to the piper executable (default: ./bin/piper or `piper` on PATH)
 *   PIPER_MODELS_DIR   directory containing *.onnx + *.onnx.json model pairs
 *                      (default: ./models/piper)
 *
 * Model files are downloaded once via `scripts/install-piper-voices.sh`.
 *
 * Output: 22 050 Hz mono WAV (Piper default). Returned as a Buffer; the HTTP
 * layer wraps it with Content-Type `audio/wav`.
 */

import { execFile } from "node:child_process";
import { readFile, unlink, mkdtemp, rmdir, access } from "node:fs/promises";
import { constants as FS } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// ── Resolution ──────────────────────────────────────────────────────────────

const _here = dirname(fileURLToPath(import.meta.url));
const _repoRoot = resolve(_here, "..", "..", "..", "..");

function envBinary(): string {
  return process.env.PIPER_BIN
    ?? resolve(_repoRoot, "ui", "aether-server", "bin", "piper")
    ?? "piper";
}

function envModelsDir(): string {
  return process.env.PIPER_MODELS_DIR
    ?? resolve(_repoRoot, "ui", "aether-server", "models", "piper");
}

// ── Availability probe (cached) ─────────────────────────────────────────────

let _availabilityCache: { value: boolean; checkedAt: number } | null = null;
const _AVAILABILITY_TTL_MS = 30_000;

async function _exists(path: string): Promise<boolean> {
  try { await access(path, FS.F_OK); return true; } catch { return false; }
}

export async function piperAvailable(): Promise<boolean> {
  const now = Date.now();
  if (_availabilityCache && now - _availabilityCache.checkedAt < _AVAILABILITY_TTL_MS) {
    return _availabilityCache.value;
  }
  const bin = envBinary();
  const models = envModelsDir();
  const ok = (await _exists(bin)) && (await _exists(models));
  _availabilityCache = { value: ok, checkedAt: now };
  return ok;
}

// ── Synthesis ───────────────────────────────────────────────────────────────

export interface PiperSynthesisOptions {
  text: string;
  /** Piper voice basename without `.onnx`, e.g. `en_US-amy-medium`. */
  piperVoice: string;
  /**
   * Speaking rate in the locked-catalogue 0–2 scale (1 = normal). Internally
   * mapped to Piper's `--length-scale` (lower = faster, higher = slower):
   *   length_scale ≈ 2 − rate, clamped to [0.6, 1.6]
   */
  speakingRate?: number;
}

export async function synthesizeViaPiper(opts: PiperSynthesisOptions): Promise<Buffer | null> {
  const text = (opts.text || "").trim();
  if (!text) return null;
  if (!(await piperAvailable())) return null;

  const bin = envBinary();
  const modelsDir = envModelsDir();
  const modelPath = join(modelsDir, `${opts.piperVoice}.onnx`);
  const configPath = `${modelPath}.json`;

  if (!(await _exists(modelPath)) || !(await _exists(configPath))) {
    // Voice not installed — surface as unavailable rather than throwing.
    return null;
  }

  const rate = clamp(opts.speakingRate ?? 0.95, 0.5, 1.5);
  const lengthScale = clamp(2 - rate, 0.6, 1.6); // 0.94 → 1.06, 0.88 → 1.12, etc.

  let dir: string;
  try {
    dir = await mkdtemp(join(tmpdir(), "aether-piper-"));
  } catch {
    return null;
  }
  const outFile = join(dir, "speech.wav");

  try {
    await new Promise<void>((resolveP, rejectP) => {
      const proc = execFile(
        bin,
        [
          "--model", modelPath,
          "--config", configPath,
          "--output_file", outFile,
          "--length_scale", String(lengthScale),
        ],
        { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
        (err) => (err ? rejectP(err) : resolveP()),
      );
      proc.stdin?.write(text.slice(0, 5_000));
      proc.stdin?.end();
    });
    const buf = await readFile(outFile);
    return buf.length > 1024 ? buf : null;
  } catch (err) {
    console.error("[Piper] synthesis failed:", err);
    return null;
  } finally {
    try { await unlink(outFile); } catch { /* ok */ }
    try { await rmdir(dir); } catch { /* ok */ }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
