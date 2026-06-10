/* ───────────────────────────────────────────────────────────────────────────
 * Autonomous Executor — verify-and-heal command execution.
 * ───────────────────────────────────────────────────────────────────────────
 * Three autonomy primitives the rest of the product builds on:
 *
 *   1. ensureClusterContext()  — HEAL kubectl connectivity. When a command
 *      fails with "connection refused" / "no configuration"/"context", we
 *      detect a local OpenShift Local (CRC) or kubeconfig and repair the
 *      environment so the next attempt actually reaches the cluster.
 *
 *   2. ensureTool(name)        — SELF-MANAGED tooling. Checks whether a
 *      required binary (kube-linter, checkov, trivy, …) is on PATH and, if
 *      not, fetches it into a product-local bin dir — no human setup step.
 *
 *   3. executeWithHeal()       — run a command, and on failure diagnose +
 *      heal + retry. For mutations it VERIFIES the outcome by re-reading
 *      state, so "done" means actually-done, not just exit-0.
 *
 * Everything degrades safely: if healing can't help, the real error is
 * surfaced verbatim — we never pretend success.
 * ─────────────────────────────────────────────────────────────────────────── */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const pexec = promisify(execFile);

export interface ExecResult { stdout: string; stderr: string; exit_code: number; healed?: string; }

const LOCAL_BIN = path.join(os.homedir(), ".indrajala", "bin");

/** Run a shell command via bash -lc, capturing output (never throws). */
async function sh(command: string, timeoutMs = 60_000, extraEnv: Record<string, string> = {}): Promise<ExecResult> {
  try {
    const { stdout, stderr } = await pexec("bash", ["-lc", command], {
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, PATH: `${LOCAL_BIN}:${process.env.PATH ?? ""}`, ...extraEnv },
    });
    return { stdout, stderr, exit_code: 0 };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; code?: number; message?: string };
    return { stdout: err.stdout ?? "", stderr: err.stderr ?? err.message ?? "error", exit_code: typeof err.code === "number" ? err.code : 1 };
  }
}

/* ── 1. HEAL: cluster context ─────────────────────────────────────────────── */

const CONN_FAIL = /connection refused|was refused|no configuration has been provided|context .*does not exist|couldn't get current server|unable to connect|did you specify the right host|Unauthorized|no such host|i\/o timeout/i;

/** Is this error a recoverable cluster-connectivity problem? */
export function isClusterConnError(text: string): boolean {
  return CONN_FAIL.test(text);
}

let _contextHealed = false;
let _crcEnv: Record<string, string> = {};

/**
 * Attempt to repair kubectl/oc connectivity. Returns the env overrides that
 * make subsequent commands reach the cluster (or {} if nothing could be done).
 * Strategy, in order:
 *   - reuse a previously-discovered CRC env (cached)
 *   - `crc oc-env` (OpenShift Local) → export the KUBECONFIG/PATH it prints
 *   - an existing ~/.kube/config (just ensure KUBECONFIG points at it)
 */
export async function ensureClusterContext(force = false): Promise<{ env: Record<string, string>; note: string }> {
  if (_contextHealed && !force) return { env: _crcEnv, note: "context already healed" };

  // CRC (OpenShift Local): `crc oc-env` prints `export KUBECONFIG=...` lines.
  const crc = await sh("command -v crc >/dev/null 2>&1 && crc status 2>/dev/null | grep -qi running && crc oc-env 2>/dev/null", 20_000);
  if (crc.exit_code === 0 && /KUBECONFIG|PATH=/.test(crc.stdout)) {
    const env: Record<string, string> = {};
    for (const m of crc.stdout.matchAll(/export\s+([A-Z_]+)=["']?([^"'\n]+)["']?/g)) {
      const key = m[1]; const val = m[2];
      if (key && val) env[key] = val;
    }
    if (Object.keys(env).length) {
      _crcEnv = env; _contextHealed = true;
      return { env, note: "healed via `crc oc-env` (OpenShift Local detected)" };
    }
  }

  // Fallback: a kubeconfig exists → make sure KUBECONFIG points at it.
  const kubeconfig = process.env.KUBECONFIG || path.join(os.homedir(), ".kube", "config");
  try {
    await fs.access(kubeconfig);
    const env = { KUBECONFIG: kubeconfig };
    // Verify it actually reaches a server before claiming success.
    const probe = await sh("kubectl version --request-timeout=8s -o json 2>&1 | head -c 200 || oc whoami 2>&1 | head -c 200", 15_000, env);
    if (probe.exit_code === 0 && !isClusterConnError(probe.stdout + probe.stderr)) {
      _crcEnv = env; _contextHealed = true;
      return { env, note: `healed via existing kubeconfig (${kubeconfig})` };
    }
  } catch { /* no kubeconfig */ }

  return { env: {}, note: "no recoverable cluster context found (is CRC running? `crc start`)" };
}

/* ── 2. SELF-MANAGED tooling ──────────────────────────────────────────────── */

interface ToolSpec { bin: string; url: (platform: string, arch: string) => string; archive?: "tar.gz" | "raw"; inner?: string; }

const TOOLS: Record<string, ToolSpec> = {
  "kube-linter": {
    bin: "kube-linter",
    url: (p, a) => `https://github.com/stackrox/kube-linter/releases/latest/download/kube-linter-${p === "darwin" ? "darwin" : "linux"}${a === "arm64" ? "_arm64" : ""}.tar.gz`,
    archive: "tar.gz", inner: "kube-linter",
  },
  "checkov": { bin: "checkov", url: () => "", archive: "raw" }, // pip-installed; handled specially
  "trivy": {
    // Trivy release assets embed the version (trivy_<ver>_Linux-64bit.tar.gz),
    // so the URL is resolved at fetch time — see the special case in ensureTool.
    bin: "trivy",
    url: () => "",
    archive: "tar.gz", inner: "trivy",
  },
};

/**
 * Ensure a tool is available, fetching it into ~/.indrajala/bin if missing.
 * Returns the absolute path to the binary, or throws with a clear reason.
 */
export async function ensureTool(name: string): Promise<{ path: string; note: string }> {
  const spec = TOOLS[name];
  if (!spec) throw new Error(`unknown tool: ${name}`);

  // Already on PATH (incl. our local bin)?
  const which = await sh(`command -v ${spec.bin} 2>/dev/null`, 8_000);
  if (which.exit_code === 0 && which.stdout.trim()) {
    return { path: which.stdout.trim(), note: `${name} already installed` };
  }

  await fs.mkdir(LOCAL_BIN, { recursive: true });

  // checkov is a Python package — install via pip if possible.
  if (name === "checkov") {
    const pip = await sh(`python3 -m pip install --quiet --user checkov && python3 -c "import checkov; print('ok')"`, 180_000);
    if (pip.exit_code === 0) return { path: "checkov", note: "checkov installed via pip --user" };
    throw new Error(`checkov install failed: ${pip.stderr.slice(0, 200)}`);
  }

  const platform = os.platform(); // 'linux' | 'darwin'
  const arch = os.arch() === "arm64" ? "arm64" : "amd64";
  let url = spec.url(platform, arch);

  // trivy embeds its version in the asset name → resolve the latest tag first.
  if (name === "trivy") {
    const ver = await sh(`curl -fsSL https://api.github.com/repos/aquasecurity/trivy/releases/latest | grep -m1 '"tag_name"' | sed -E 's/.*"v?([^"]+)".*/\\1/'`, 20_000);
    const v = ver.stdout.trim();
    if (!v) throw new Error("trivy: could not resolve latest version");
    const oss = platform === "darwin" ? "macOS" : "Linux";
    const cpu = arch === "arm64" ? "ARM64" : "64bit";
    url = `https://github.com/aquasecurity/trivy/releases/latest/download/trivy_${v}_${oss}-${cpu}.tar.gz`;
  }
  if (!url) throw new Error(`${name}: no download URL for ${platform}/${arch}`);

  const dest = path.join(LOCAL_BIN, spec.bin);
  // Download + extract using curl + tar (ubiquitous, no extra deps).
  const cmd = spec.archive === "tar.gz"
    ? `curl -fsSL "${url}" -o /tmp/${name}.tgz && tar -xzf /tmp/${name}.tgz -C "${LOCAL_BIN}" ${spec.inner ?? spec.bin} && chmod +x "${dest}"`
    : `curl -fsSL "${url}" -o "${dest}" && chmod +x "${dest}"`;
  const dl = await sh(cmd, 180_000);
  if (dl.exit_code !== 0) throw new Error(`${name} fetch failed: ${(dl.stderr || dl.stdout).slice(0, 200)}`);

  return { path: dest, note: `${name} fetched into ${LOCAL_BIN}` };
}

/* ── 3. VERIFY-and-HEAL execution ─────────────────────────────────────────── */

export interface HealOptions {
  /** A read-only command that proves the goal — exit 0 = verified done. */
  verify?: string;
  /** Stream incremental status lines (live terminal). */
  onLog?: (line: string) => void;
  timeoutMs?: number;
  maxHeals?: number;
}

/**
 * Run a command with autonomous verify-and-heal:
 *   1. run it (healing cluster context first if a prior call needed it)
 *   2. if it fails with a connectivity error, heal the context and retry
 *   3. if a `verify` command is given, run it — the goal is only "done" when
 *      verify exits 0. On verify failure, surface that honestly.
 */
export async function executeWithHeal(command: string, opts: HealOptions = {}): Promise<ExecResult & { verified?: boolean }> {
  const { verify, onLog, timeoutMs = 90_000, maxHeals = 2 } = opts;
  let env = _contextHealed ? _crcEnv : {};
  let healedNote = "";

  for (let attempt = 0; attempt <= maxHeals; attempt++) {
    onLog?.(attempt === 0 ? `$ ${command}` : `↻ retry ${attempt} after heal: ${healedNote}`);
    const r = await sh(command, timeoutMs, env);

    const combined = r.stdout + "\n" + r.stderr;
    if (r.exit_code === 0 && !isClusterConnError(combined)) {
      // Optionally verify the real-world outcome.
      if (verify) {
        onLog?.(`✓ verifying: ${verify}`);
        const v = await sh(verify, 30_000, env);
        const verified = v.exit_code === 0 && !isClusterConnError(v.stdout + v.stderr);
        return { ...r, healed: healedNote || undefined, verified };
      }
      return { ...r, healed: healedNote || undefined };
    }

    // Failure — try to heal cluster connectivity, then retry.
    if (attempt < maxHeals && isClusterConnError(combined)) {
      onLog?.("⚠ cluster unreachable — attempting self-heal…");
      const h = await ensureClusterContext(true);
      if (Object.keys(h.env).length) {
        env = { ...env, ...h.env };
        healedNote = h.note;
        onLog?.(`🔧 ${h.note}`);
        continue;
      }
      onLog?.(`✗ ${h.note}`);
      return { ...r, healed: h.note };
    }
    // Non-connectivity failure (or out of heals) — return as-is.
    return { ...r, healed: healedNote || undefined };
  }
  return { stdout: "", stderr: "exhausted heal attempts", exit_code: 1 };
}
