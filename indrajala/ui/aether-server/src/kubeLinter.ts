// ui/aether-server/src/kubeLinter.ts — SNE §1.5 static policy gate.
//
// Auto-fetches the kube-linter binary on first use and runs it against
// every manifest the agentic loop is about to apply. Lint findings are
// added to the SNE admission output so the operator (and the LLM) see
// the issues before the cluster does.
//
// Air-gap behavior: if the binary isn't on disk AND the network is
// unreachable, kube-linter is silently skipped — the deterministic
// admission layer in sne.rs still enforces the constitutional invariants.

import { exec as execCb } from "node:child_process";
import { promisify } from "node:util";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir, platform as osPlatform, arch as osArch } from "node:os";

const exec = promisify(execCb);

const DATA_DIR = resolve(
  process.env.INDRAJALA_DATA_DIR ?? `${process.env.HOME ?? ""}/.local/share/indrajala`,
);
const BIN_DIR = join(DATA_DIR, "bin");
const BIN_PATH = join(BIN_DIR, "kube-linter");
const VERSION = "0.7.4";

let _bootstrapPromise: Promise<boolean> | null = null;

function inferAssetName(): string | null {
  const p = osPlatform();
  const a = osArch();
  if (p === "linux" && a === "x64") return `kube-linter-linux-x86_64.tar.gz`;
  if (p === "linux" && a === "arm64") return `kube-linter-linux-arm64.tar.gz`;
  if (p === "darwin" && a === "x64") return `kube-linter-darwin-x86_64.tar.gz`;
  if (p === "darwin" && a === "arm64") return `kube-linter-darwin-arm64.tar.gz`;
  if (p === "win32") return `kube-linter-windows-x86_64.zip`;
  return null;
}

/**
 * Ensure the kube-linter binary is available at BIN_PATH. Returns true if
 * it's now usable, false if we couldn't acquire it (air-gapped + not
 * pre-installed). Never throws — the caller treats `false` as "skip lint".
 */
export async function ensureKubeLinter(): Promise<boolean> {
  if (existsSync(BIN_PATH) && isExecutable(BIN_PATH)) return true;
  if (_bootstrapPromise) return _bootstrapPromise;
  _bootstrapPromise = bootstrap();
  const result = await _bootstrapPromise;
  _bootstrapPromise = null;
  return result;
}

function isExecutable(path: string): boolean {
  try {
    const s = statSync(path);
    return s.isFile() && (s.mode & 0o111) !== 0;
  } catch { return false; }
}

async function bootstrap(): Promise<boolean> {
  await mkdir(BIN_DIR, { recursive: true });
  const asset = inferAssetName();
  if (!asset) return false;
  const url = `https://github.com/stackrox/kube-linter/releases/download/v${VERSION}/${asset}`;
  // Use curl to avoid an extra npm dep; tolerate non-existence (air-gap).
  const tmp = join(tmpdir(), `kube-linter-${Date.now()}.${asset.endsWith(".zip") ? "zip" : "tar.gz"}`);
  try {
    await exec(`curl --fail --silent --show-error --location --connect-timeout 8 --max-time 60 -o ${JSON.stringify(tmp)} ${JSON.stringify(url)}`);
    if (asset.endsWith(".tar.gz")) {
      await exec(`tar -xzf ${JSON.stringify(tmp)} -C ${JSON.stringify(BIN_DIR)} kube-linter`);
    } else {
      // .zip — Windows; unzip might or might not exist. Best-effort.
      await exec(`unzip -o ${JSON.stringify(tmp)} -d ${JSON.stringify(BIN_DIR)} kube-linter.exe`).catch(() => undefined);
    }
    if (existsSync(BIN_PATH)) {
      await chmod(BIN_PATH, 0o755);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface LintFinding {
  rule: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  resource: string;
  message: string;
}

export interface LintResult {
  available: boolean;
  reason?: string;
  findings: LintFinding[];
  raw_count: number;
}

/**
 * Lint a YAML manifest (single or multi-doc) and return structured findings.
 * Quiet failure mode: returns `available:false` and an empty findings array
 * when the binary isn't available, so the apply path proceeds unchanged.
 */
export async function lintManifest(manifestYaml: string): Promise<LintResult> {
  const ok = await ensureKubeLinter();
  if (!ok) return { available: false, reason: "binary_unavailable", findings: [], raw_count: 0 };

  // Write manifest to a temp file kube-linter can read.
  const tmpFile = join(tmpdir(), `indrajala-lint-${Date.now()}.yaml`);
  await writeFile(tmpFile, manifestYaml, { mode: 0o600 });
  try {
    const { stdout } = await exec(
      `${JSON.stringify(BIN_PATH)} lint --format json ${JSON.stringify(tmpFile)}`,
      { maxBuffer: 8 * 1024 * 1024 },
    ).catch((err: { stdout?: Buffer | string; code?: number }) => ({
      stdout: typeof err.stdout === "string" ? err.stdout : err.stdout?.toString() ?? "",
    }));
    // kube-linter exits non-zero when findings exist; capture stdout regardless.
    const text = typeof stdout === "string" ? stdout : "";
    if (!text.trim()) return { available: true, findings: [], raw_count: 0 };
    let parsed: { Reports?: Array<{
      Check?: string;
      Diagnostic?: { Message?: string };
      Object?: { K8sObject?: { Name?: string; Kind?: string; Namespace?: string } };
      Remediation?: string;
    }> };
    try { parsed = JSON.parse(text); } catch { return { available: true, findings: [], raw_count: 0 }; }
    const reports = parsed.Reports ?? [];
    const findings: LintFinding[] = reports.slice(0, 40).map((r) => {
      const obj = r.Object?.K8sObject;
      const resource = obj ? `${obj.Kind ?? "?"}/${obj.Name ?? "?"}${obj.Namespace ? `@${obj.Namespace}` : ""}` : "(unknown)";
      const rule = r.Check ?? "unknown_rule";
      return {
        rule,
        severity: classifySeverity(rule),
        resource,
        message: r.Diagnostic?.Message ?? "",
      };
    });
    return { available: true, findings, raw_count: reports.length };
  } catch {
    return { available: true, findings: [], raw_count: 0 };
  }
}

function classifySeverity(rule: string): LintFinding["severity"] {
  const r = rule.toLowerCase();
  if (/(privileged|run-as-non-root|host-(network|pid|ipc)|host-mounts|sensitive-host-mounts|wildcard-in-rules)/.test(r))
    return "critical";
  if (/(no-(read-only|liveness|readiness|startup)|writable-host-mount|latest-tag|no-resource-(requests|limits))/.test(r))
    return "high";
  if (/(no-anti-affinity|deprecated-(service-account)?|cluster-admin)/.test(r))
    return "medium";
  return "low";
}

export async function kubeLinterStatus(): Promise<{ installed: boolean; path: string; version: string }> {
  const installed = existsSync(BIN_PATH) && isExecutable(BIN_PATH);
  return { installed, path: BIN_PATH, version: VERSION };
}
