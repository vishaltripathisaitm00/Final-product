/**
 * INDRAJĀLA · AETHER — Piper TTS auto-bootstrap.
 *
 * Called once on aether-server start. Behaviour:
 *   • If PIPER_BIN + every voice ONNX is already on disk → no-op (cheap probe).
 *   • Otherwise downloads what's missing in the BACKGROUND so the HTTP server
 *     can start immediately. Voice requests fall through to Edge TTS while the
 *     download runs; once complete, Piper takes over without a restart.
 *   • Idempotent + resumable — partial files are re-fetched, completed ones
 *     are skipped. Safe to run on every boot.
 *   • Opt out: set `PIPER_AUTO_INSTALL=0` (e.g. fully air-gapped deployments
 *     that pre-bake the binary + models into the deployment image).
 *
 * No npm dependencies — uses only `node:https`, `node:fs`, and `child_process`
 * (for `tar -xzf`, which is universally available on Linux + macOS).
 */

import { execFile } from "node:child_process";
import {
  access, mkdir, mkdtemp, readFile, rename, rm, stat,
} from "node:fs/promises";
import { constants as FS, createWriteStream } from "node:fs";
import https from "node:https";
import http from "node:http";
import { tmpdir, arch, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { logger } from "./logger.js";

const _here = dirname(fileURLToPath(import.meta.url));
const _serverRoot = resolve(_here, "..");
const _binDir    = process.env.PIPER_BIN
  ? dirname(process.env.PIPER_BIN)
  : join(_serverRoot, "bin");
const _modelsDir = process.env.PIPER_MODELS_DIR ?? join(_serverRoot, "models", "piper");
const _piperBin  = process.env.PIPER_BIN ?? join(_binDir, "piper");

const PIPER_VERSION = process.env.PIPER_VERSION ?? "2023.11.14-2";
const PIPER_BASE = `https://github.com/rhasspy/piper/releases/download/${PIPER_VERSION}`;
const VOICES_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main";

// ── Voice catalogue (must mirror voice-config.ts) ──────────────────────────

interface VoiceSpec {
  basename: string;
  /** Path relative to VOICES_BASE (excluding `.onnx` / `.onnx.json` suffix) */
  relpath: string;
}

const VOICES: readonly VoiceSpec[] = [
  { basename: "en_GB-jenny_dioco-medium", relpath: "en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium" },
  { basename: "en_GB-alan-low",           relpath: "en/en_GB/alan/low/en_GB-alan-low" },
  { basename: "hi_IN-priyamvada-medium",  relpath: "hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium" },
  { basename: "hi_IN-pratham-medium",     relpath: "hi/hi_IN/pratham/medium/hi_IN-pratham-medium" },
  { basename: "en_US-amy-medium",         relpath: "en/en_US/amy/medium/en_US-amy-medium" },
  { basename: "en_US-ryan-high",          relpath: "en/en_US/ryan/high/en_US-ryan-high" },
];

// ── Public install state ───────────────────────────────────────────────────

export interface PiperInstallProgress {
  /** Phase: idle | installing | ready | disabled | error */
  phase: "idle" | "installing" | "ready" | "disabled" | "error";
  step?: string;
  voicesTotal: number;
  voicesReady: number;
  binaryReady: boolean;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

const _state: PiperInstallProgress = {
  phase: "idle",
  voicesTotal: VOICES.length,
  voicesReady: 0,
  binaryReady: false,
};

export function piperInstallProgress(): PiperInstallProgress {
  return { ..._state };
}

// ── Entry point ────────────────────────────────────────────────────────────

/**
 * Probe + (re-)install Piper in the background. Resolves immediately so the
 * server boot is not blocked. Subsequent calls are de-duplicated.
 */
let _running: Promise<void> | null = null;
export function bootstrapPiper(): Promise<void> {
  if (_running) return _running;
  _running = _run().catch((err) => {
    _state.phase = "error";
    _state.error = (err as Error).message;
    _state.finishedAt = new Date().toISOString();
    logger.error({ err }, "piper bootstrap failed");
  });
  return _running;
}

async function _run(): Promise<void> {
  if (process.env.PIPER_AUTO_INSTALL === "0") {
    _state.phase = "disabled";
    logger.info("piper auto-install disabled (PIPER_AUTO_INSTALL=0)");
    return;
  }

  _state.phase = "installing";
  _state.startedAt = new Date().toISOString();

  await mkdir(_binDir,    { recursive: true });
  await mkdir(_modelsDir, { recursive: true });

  // ── 0. Probe disk first. If binary + at least one voice are already
  //       present, we're done — works in fully air-gapped deployments that
  //       pre-bake the artifacts into /opt/indrajala/piper or similar.
  const haveBin = await _exists(_piperBin);
  let installedVoices = 0;
  for (const v of VOICES) if (await _voiceReady(v)) installedVoices++;
  _state.binaryReady = haveBin;
  _state.voicesReady = installedVoices;

  if (haveBin && installedVoices === VOICES.length) {
    _state.phase = "ready";
    _state.finishedAt = new Date().toISOString();
    logger.info("piper: fully installed on disk, skipping bootstrap");
    return;
  }

  // ── 0.5. Online probe. In disconnected environments we MUST NOT block on
  //         download retries — fail fast, log, and let voice use whatever is
  //         already on disk (or fall through to Edge if it can reach the net).
  _state.step = "probing network";
  const online = await _probeOnline();
  if (!online) {
    _state.phase = haveBin && installedVoices > 0 ? "ready" : "disabled";
    _state.error = haveBin && installedVoices > 0
      ? undefined
      : "offline and no Piper artifacts present; pre-install for air-gapped use";
    _state.step = undefined;
    _state.finishedAt = new Date().toISOString();
    logger.info(
      { binary: haveBin, voices: `${installedVoices}/${VOICES.length}` },
      "piper: running in air-gapped mode (network probe failed)",
    );
    return;
  }

  // ── 1. Binary
  _state.step = "checking binary";
  if (haveBin) {
    _state.binaryReady = true;
  } else {
    _state.step = "downloading piper binary";
    logger.info("piper: installing binary…");
    try {
      await _installBinary();
      _state.binaryReady = true;
    } catch (err) {
      _state.phase = "error";
      _state.error = `binary install failed: ${(err as Error).message}`;
      _state.finishedAt = new Date().toISOString();
      logger.warn({ err }, "piper binary install failed; falling back to Edge TTS");
      return;
    }
  }

  // ── 2. Voices (parallel, 2 at a time to be polite to HF)
  const maxParallel = 2;
  const queue = VOICES.slice();

  for (const v of VOICES) {
    if (await _voiceReady(v)) _state.voicesReady++;
  }

  const workers = Array(maxParallel).fill(0).map(async () => {
    while (queue.length) {
      const v = queue.shift()!;
      if (await _voiceReady(v)) continue;
      _state.step = `downloading ${v.basename}`;
      logger.info({ voice: v.basename }, "piper: fetching voice");
      try {
        await _installVoice(v);
        _state.voicesReady++;
        logger.info({ voice: v.basename, ready: _state.voicesReady, total: _state.voicesTotal }, "piper: voice ready");
      } catch (err) {
        logger.warn({ err, voice: v.basename }, "piper: voice download failed (will retry next boot)");
      }
    }
  });
  await Promise.allSettled(workers);

  _state.phase = _state.binaryReady && _state.voicesReady > 0 ? "ready" : "error";
  _state.step = undefined;
  _state.finishedAt = new Date().toISOString();
  logger.info(
    { binary: _state.binaryReady, voices: `${_state.voicesReady}/${_state.voicesTotal}` },
    "piper bootstrap complete",
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────

async function _exists(path: string): Promise<boolean> {
  try { await access(path, FS.F_OK); return true; } catch { return false; }
}

async function _sizedOk(path: string, minBytes: number): Promise<boolean> {
  try {
    const s = await stat(path);
    return s.size >= minBytes;
  } catch {
    return false;
  }
}

async function _voiceReady(v: VoiceSpec): Promise<boolean> {
  const onnx = join(_modelsDir, `${v.basename}.onnx`);
  const cfg = `${onnx}.json`;
  return (await _sizedOk(onnx, 1_000_000)) && (await _sizedOk(cfg, 100));
}

async function _installVoice(v: VoiceSpec): Promise<void> {
  const onnxUrl = `${VOICES_BASE}/${v.relpath}.onnx`;
  const cfgUrl  = `${VOICES_BASE}/${v.relpath}.onnx.json`;
  const onnxOut = join(_modelsDir, `${v.basename}.onnx`);
  const cfgOut  = `${onnxOut}.json`;
  if (!(await _sizedOk(cfgOut, 100)))    await _downloadAtomic(cfgUrl, cfgOut);
  if (!(await _sizedOk(onnxOut, 1_000_000))) await _downloadAtomic(onnxUrl, onnxOut);
}

async function _installBinary(): Promise<void> {
  const pkg = _packageNameForHost();
  if (!pkg) {
    throw new Error(`unsupported host: ${platform()}-${arch()}`);
  }
  const url = `${PIPER_BASE}/${pkg}`;
  const tmp = await mkdtemp(join(tmpdir(), "aether-piper-"));
  try {
    const archive = join(tmp, "piper.tar.gz");
    await _downloadAtomic(url, archive);
    await _exec("tar", ["-xzf", archive, "-C", tmp]);
    const innerDir = join(tmp, "piper");
    if (!(await _exists(innerDir))) throw new Error("piper archive missing expected layout");

    // Copy every binary + shared library next to the piper executable so
    // the runtime loader resolves them without LD_LIBRARY_PATH heroics.
    const entries = await import("node:fs").then(m => m.promises.readdir(innerDir));
    for (const name of entries) {
      const src = join(innerDir, name);
      const dst = join(_binDir, name);
      await _exec("cp", ["-rf", src, dst]);
    }
    await _exec("chmod", ["+x", _piperBin]);
  } finally {
    try { await rm(tmp, { recursive: true, force: true }); } catch { /* ok */ }
  }
}

function _packageNameForHost(): string | null {
  const p = platform();
  const a = arch();
  if (p === "linux"  && a === "x64")    return "piper_linux_x86_64.tar.gz";
  if (p === "linux"  && a === "arm64")  return "piper_linux_aarch64.tar.gz";
  if (p === "linux"  && a === "arm")    return "piper_linux_armv7l.tar.gz";
  if (p === "darwin" && a === "x64")    return "piper_macos_x64.tar.gz";
  if (p === "darwin" && a === "arm64")  return "piper_macos_aarch64.tar.gz";
  return null;
}

function _exec(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolveP, rejectP) => {
    execFile(cmd, args, { timeout: 60_000 }, (err) => {
      if (err) rejectP(err);
      else resolveP();
    });
  });
}

/**
 * Download `url` → `outPath` atomically. Follows redirects (HF + GitHub both
 * use 302s heavily). Writes to `${outPath}.partial` then renames so partial
 * downloads never appear as valid voice files.
 */
function _downloadAtomic(url: string, outPath: string, redirectsLeft = 5): Promise<void> {
  return new Promise((resolveP, rejectP) => {
    const partial = `${outPath}.partial`;
    const protocol = url.startsWith("https:") ? https : http;
    const req = protocol.get(url, { headers: { "User-Agent": "indrajala-aether-server" } }, (res) => {
      if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode)) {
        const loc = res.headers.location;
        res.resume();
        if (!loc || redirectsLeft <= 0) {
          rejectP(new Error(`redirect loop or missing Location at ${url}`));
          return;
        }
        let nextUrl = loc;
        if (!nextUrl.startsWith("http")) {
          nextUrl = new URL(loc, url).href;
        }
        _downloadAtomic(nextUrl, outPath, redirectsLeft - 1).then(resolveP, rejectP);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        rejectP(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      const out = createWriteStream(partial);
      res.pipe(out);
      out.on("finish", () => {
        out.close(async () => {
          try {
            await rename(partial, outPath);
            resolveP();
          } catch (err) {
            rejectP(err as Error);
          }
        });
      });
      out.on("error", (err) => {
        rejectP(err);
      });
    });
    req.on("error", rejectP);
    req.setTimeout(60_000, () => {
      req.destroy(new Error(`download timeout: ${url}`));
    });
  });
}

/**
 * Cheap reachability probe. 2-second hard timeout — never blocks server boot
 * for more than that. Returns true only if HEAD https://github.com responds.
 */
function _probeOnline(): Promise<boolean> {
  return new Promise((resolveP) => {
    const done = (ok: boolean) => { try { req.destroy(); } catch { /* ok */ } resolveP(ok); };
    const req = https.request(
      { host: "github.com", path: "/", method: "HEAD", timeout: 2000 },
      (res) => { res.resume(); done(!!res.statusCode && res.statusCode < 500); },
    );
    req.on("error",   () => done(false));
    req.on("timeout", () => done(false));
    req.end();
  });
}

// Suppress unused-warning for readFile import (used in extended versions).
void readFile;
