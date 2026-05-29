/**
 * Built-in SAST / DAST result reader and scan trigger.
 *
 * Semgrep writes  → AETHER_RUNTIME_DIR/sast-results.json
 * OWASP ZAP writes → AETHER_RUNTIME_DIR/dast-results.json
 *
 * These files are created by start.sh running the Docker containers in
 * background. The BFF reads them on demand and normalises them into a common
 * Finding shape so the UI can render them without needing a manual connector.
 */
import { execFile } from "node:child_process";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const runtimeRoot = path.resolve(process.env.AETHER_RUNTIME_DIR ?? ".aether-runtime");
const SAST_PATH = path.join(runtimeRoot, "sast-results.json");
const DAST_PATH = path.join(runtimeRoot, "dast-results.json");

export interface SecurityFinding {
  id: string;
  tool: "semgrep" | "owasp-zap" | "gitleaks";
  severity: "critical" | "high" | "medium" | "low" | "info";
  title: string;
  description: string;
  file?: string;
  line?: number;
  url?: string;
  cwe?: string;
  rule?: string;
}

export interface ScanStatus {
  tool: string;
  last_scan?: string;       // ISO timestamp
  findings_count: number;
  status: "never" | "running" | "complete" | "error";
}

// ── Semgrep parser ─────────────────────────────────────────────────────────

function parseSemgrepSeverity(s: string): SecurityFinding["severity"] {
  const u = s.toUpperCase();
  if (u === "ERROR") return "high";
  if (u === "WARNING") return "medium";
  if (u === "INFO") return "info";
  return "info";
}

function parseSemgrepResults(raw: unknown): SecurityFinding[] {
  const d = raw as {
    results?: Array<{
      check_id?: string;
      path?: string;
      start?: { line?: number };
      extra?: {
        message?: string;
        severity?: string;
        metadata?: { cwe?: string | string[]; confidence?: string };
      };
    }>;
  };
  return (d?.results ?? []).map((r, i) => {
    const cwe = r.extra?.metadata?.cwe;
    return {
      id: `semgrep-${i}-${r.check_id?.slice(-16) ?? i}`,
      tool: "semgrep" as const,
      severity: parseSemgrepSeverity(r.extra?.severity ?? "INFO"),
      title: r.check_id?.split(".").pop() ?? "Semgrep finding",
      description: r.extra?.message ?? "",
      file: r.path,
      line: r.start?.line,
      rule: r.check_id,
      cwe: Array.isArray(cwe) ? cwe[0] : cwe,
    };
  });
}

// ── OWASP ZAP parser ───────────────────────────────────────────────────────

function parseZapRisk(code: string | number): SecurityFinding["severity"] {
  const n = typeof code === "string" ? parseInt(code, 10) : code;
  if (n >= 3) return "high";
  if (n === 2) return "medium";
  if (n === 1) return "low";
  return "info";
}

function parseZapResults(raw: unknown): SecurityFinding[] {
  const d = raw as {
    site?: Array<{
      "@name"?: string;
      alerts?: Array<{
        pluginid?: string; alert?: string; name?: string;
        riskcode?: string; riskdesc?: string; desc?: string;
        solution?: string; reference?: string;
        instances?: Array<{ uri?: string }>;
        cweid?: string;
      }>;
    }>;
  };
  const findings: SecurityFinding[] = [];
  for (const site of d?.site ?? []) {
    for (const alert of site?.alerts ?? []) {
      findings.push({
        id: `zap-${alert.pluginid ?? Math.random().toString(36).slice(2)}`,
        tool: "owasp-zap" as const,
        severity: parseZapRisk(alert.riskcode ?? "0"),
        title: alert.name ?? alert.alert ?? "ZAP finding",
        description: alert.desc?.replace(/<[^>]+>/g, " ").trim() ?? "",
        url: alert.instances?.[0]?.uri,
        cwe: alert.cweid ? `CWE-${alert.cweid}` : undefined,
        rule: alert.pluginid,
      });
    }
  }
  return findings;
}

// ── Readers ────────────────────────────────────────────────────────────────

async function readJsonFile(filePath: string): Promise<unknown | null> {
  try {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function fileModTime(filePath: string): Promise<string | undefined> {
  try {
    const s = await stat(filePath);
    return s.mtime.toISOString();
  } catch {
    return undefined;
  }
}

export async function getSastFindings(): Promise<{ findings: SecurityFinding[]; status: ScanStatus }> {
  const raw = await readJsonFile(SAST_PATH);
  const lastScan = await fileModTime(SAST_PATH);
  if (!raw) {
    return { findings: [], status: { tool: "Semgrep", findings_count: 0, status: "never" } };
  }
  const findings = parseSemgrepResults(raw);
  return {
    findings,
    status: { tool: "Semgrep OSS", last_scan: lastScan, findings_count: findings.length, status: "complete" },
  };
}

export async function getDastFindings(): Promise<{ findings: SecurityFinding[]; status: ScanStatus }> {
  const raw = await readJsonFile(DAST_PATH);
  const lastScan = await fileModTime(DAST_PATH);
  if (!raw) {
    return { findings: [], status: { tool: "OWASP ZAP", findings_count: 0, status: "never" } };
  }
  const findings = parseZapResults(raw);
  return {
    findings,
    status: { tool: "OWASP ZAP", last_scan: lastScan, findings_count: findings.length, status: "complete" },
  };
}

// ── On-demand scan triggers ────────────────────────────────────────────────

async function dockerAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("docker", ["info"], { timeout: 5_000 }, (err) => resolve(!err));
  });
}

async function runDockerScan(args: string[]): Promise<void> {
  await mkdir(runtimeRoot, { recursive: true });
  return new Promise((resolve) => {
    const child = execFile("docker", args, { timeout: 300_000 });
    child.on("close", () => resolve());
    child.on("error", () => resolve());
  });
}

export async function triggerSastScan(): Promise<{ started: boolean; message: string }> {
  if (!(await dockerAvailable())) return { started: false, message: "Docker not available" };
  await mkdir(runtimeRoot, { recursive: true });
  const srcPath = path.resolve(process.env.REPO_ROOT ?? ".", "ui", "aether-server", "src");
  // Write a "running" marker
  await writeFile(SAST_PATH + ".running", new Date().toISOString(), "utf8").catch(() => undefined);
  setImmediate(async () => {
    await runDockerScan([
      "run", "--rm",
      "--user", `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`,
      "-v", `${srcPath}:/src:ro`,
      "-v", `${runtimeRoot}:/output`,
      "semgrep/semgrep:latest",
      "semgrep", "scan",
      "--config=auto",
      "--json",
      "--output=/output/sast-results.json",
      "--metrics=off",
      "--quiet",
      "/src",
    ]);
  });
  return { started: true, message: "Semgrep SAST scan started in background" };
}

export async function triggerDastScan(target?: string): Promise<{ started: boolean; message: string }> {
  if (!(await dockerAvailable())) return { started: false, message: "Docker not available" };
  await mkdir(runtimeRoot, { recursive: true });
  const zapTarget = target ?? process.env.ZAP_TARGET ?? "http://host.docker.internal:4317";
  const outFile = path.basename(DAST_PATH);
  setImmediate(async () => {
    await runDockerScan([
      "run", "--rm",
      "--add-host=host.docker.internal:host-gateway",
      "-v", `${runtimeRoot}:/zap/wrk`,
      "ghcr.io/zaproxy/zaproxy:stable",
      "zap-baseline.py",
      "-t", zapTarget,
      "-J", outFile,
      "-I",
      "-m", "1",
      "-d",
    ]);
  });
  return { started: true, message: `OWASP ZAP DAST scan started against ${zapTarget}` };
}
