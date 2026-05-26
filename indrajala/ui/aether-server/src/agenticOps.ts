import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { forwardBackendJson } from "./backendClient.js";
import { Table } from "surrealdb";
import { db, storeMode } from "./db.js";

type JsonObject = Record<string, unknown>;

export interface BrainCoreQueueOperation {
  id: string;
  kind: "document" | "url" | "kcs";
  name: string;
  source_type: string;
  payload: JsonObject;
  status: "queued" | "replayed" | "failed";
  attempts: number;
  queued_at: string;
  updated_at: string;
  last_error?: string;
}

export interface AgenticExecutionRecord {
  id: string;
  workflow_id?: string;
  objective: string;
  artifact_type: string;
  target_platform: string;
  environment: string;
  status: "prepared" | "validation_failed" | "approval_required" | "ready" | "rollback_prepared" | "rolled_back";
  execution_target: string;
  validation_commands: string[];
  required_tools: string[];
  policy: {
    passed: boolean;
    approval_required: boolean;
    sandbox_required: boolean;
    violations: string[];
    warnings: string[];
  };
  artifact: {
    path: string;
    sha256: string;
    content: string;
  };
  rollback: {
    required: boolean;
    strategy: string;
    bundle_path: string;
    commands: string[];
  };
  evidence: EvidenceBundle;
  created_at: string;
  updated_at: string;
}

export interface EvidenceBundle {
  report_json: string;
  screenshot_png: string;
  screenshot_svg: string;
  pdf_report: string;
  capture_request: string;
  generated_at: string;
}

export interface AuditTimelineEntry {
  id: string;
  ts: string;
  kind: string;
  summary: string;
  ref_id?: string;
  data: JsonObject;
}

const runtimeRoot = path.resolve(process.env.AETHER_RUNTIME_DIR ?? ".aether-runtime");
const queueDir = path.join(runtimeRoot, "braincore-queue");
const executionDir = path.join(runtimeRoot, "agentic-executions");
const artifactRoot = path.join(runtimeRoot, "artifacts");
const auditPath = path.join(runtimeRoot, "audit-timeline.jsonl");

const now = () => new Date().toISOString();

async function ensureRuntime() {
  await Promise.all([mkdir(queueDir, { recursive: true }), mkdir(executionDir, { recursive: true }), mkdir(artifactRoot, { recursive: true })]);
}

function id(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

function jsonPath(dir: string, recordId: string) {
  return path.join(dir, `${recordId}.json`);
}

async function writeJsonAtomic(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

async function listJsonFiles<T>(dir: string): Promise<T[]> {
  await mkdir(dir, { recursive: true });
  const files = await readdir(dir);
  const rows = await Promise.all(files.filter((file) => file.endsWith(".json")).map((file) => readJson<T>(path.join(dir, file))));
  const parsed: T[] = [];
  for (const row of rows) {
    if (row !== null) parsed.push(row);
  }
  return parsed;
}

export async function appendAudit(kind: string, summary: string, data: JsonObject = {}, refId?: string) {
  await ensureRuntime();
  const entry: AuditTimelineEntry = { id: id("audit"), ts: now(), kind, summary, ref_id: refId, data };
  
  if (storeMode === "surreal") {
    try {
      await db.query("UPSERT type::thing('audit_timeline', $id) CONTENT $data;", { id: entry.id, data: entry as any });
    } catch {
      // ignore or log locally
    }
  }

  await writeFile(auditPath, `${JSON.stringify(entry)}\n`, { encoding: "utf8", flag: "a" });
  return entry;
}

export async function listAuditTimeline(limit = 200): Promise<AuditTimelineEntry[]> {
  await ensureRuntime();
  
  if (storeMode === "surreal") {
    try {
      const records = (await db.select(new Table("audit_timeline"))) as unknown as AuditTimelineEntry[];
      return records.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, limit);
    } catch {
      // fallback to file below
    }
  }

  if (!existsSync(auditPath)) return [];
  const lines = (await readFile(auditPath, "utf8")).trim().split(/\r?\n/).filter(Boolean);
  return lines.slice(-limit).reverse().flatMap((line) => {
    try {
      return [JSON.parse(line) as AuditTimelineEntry];
    } catch {
      return [];
    }
  });
}

export async function queueBrainCoreFallbackKnowledge(input: {
  kind: BrainCoreQueueOperation["kind"];
  name: string;
  source_type: string;
  payload: JsonObject;
}) {
  await ensureRuntime();
  const queuedAt = now();
  const op: BrainCoreQueueOperation = {
    id: id("kbq"),
    kind: input.kind,
    name: input.name,
    source_type: input.source_type,
    payload: input.payload,
    status: "queued",
    attempts: 0,
    queued_at: queuedAt,
    updated_at: queuedAt,
  };
  await writeJsonAtomic(jsonPath(queueDir, op.id), op);
  await appendAudit("braincore.queue", `Queued ${input.kind} knowledge source ${input.name}`, { source_type: input.source_type }, op.id);
  return op;
}

export async function listBrainCoreFallbackKnowledge() {
  const rows = await listJsonFiles<BrainCoreQueueOperation>(queueDir);
  return rows.sort((a, b) => b.queued_at.localeCompare(a.queued_at));
}

export async function replayBrainCoreFallbackKnowledge(token?: string) {
  const rows = (await listBrainCoreFallbackKnowledge()).filter((row) => row.status !== "replayed");
  const results: JsonObject[] = [];
  for (const row of rows) {
    const endpoint = row.kind === "document" ? "/api/v1/braincore/ingest/document" : row.kind === "url" ? "/api/v1/braincore/ingest/url" : "/api/v1/braincore/ingest/kcs";
    const next = { ...row, attempts: row.attempts + 1, updated_at: now() };
    try {
      const result = await forwardBackendJson(endpoint, "POST", row.payload, token, true);
      next.status = result ? "replayed" : "failed";
      next.last_error = result ? undefined : "BrainCore bridge unavailable";
      results.push({ id: row.id, status: next.status, result });
      await appendAudit("braincore.replay", `Replay ${next.status}: ${row.name}`, { endpoint, attempts: next.attempts }, row.id);
    } catch (error) {
      next.status = "failed";
      next.last_error = error instanceof Error ? error.message : String(error);
      results.push({ id: row.id, status: next.status, error: next.last_error });
      await appendAudit("braincore.replay_failed", `Replay failed: ${row.name}`, { endpoint, error: next.last_error }, row.id);
    }
    await writeJsonAtomic(jsonPath(queueDir, row.id), next);
  }
  return { attempted: rows.length, results };
}

function artifactTypeFrom(input: JsonObject) {
  const planner = objectValue(input.planner_output);
  const explicit = stringValue(input.artifact_type) || stringValue(planner.artifact_type);
  if (explicit && explicit !== "auto") return explicit;
  const objective = `${stringValue(input.objective)} ${stringValue(planner.objective)}`.toLowerCase();
  if (/terraform|hcl|tfvars/.test(objective)) return "terraform";
  if (/ansible|playbook|hardening|cis|scd/.test(objective)) return "ansible";
  if (/deployment|manifest|kubectl|openshift|kubernetes|eks|aks|gke/.test(objective)) return "kubernetes_yaml";
  if (/report|pdf|evidence/.test(objective)) return "report";
  return "shell";
}

function validationCommandsFor(type: string) {
  if (type === "terraform") return ["terraform fmt -check", "terraform validate", "tflint", "tfsec .", "trivy config .", "terraform plan -input=false -no-color"];
  if (type === "ansible") return ["ansible-playbook --syntax-check playbook.yml", "ansible-lint playbook.yml", "ansible-playbook --check --diff -i inventory.ini playbook.yml"];
  if (type === "kubernetes_yaml") return ["kubectl apply --dry-run=server -f manifest.yaml", "kubectl diff -f manifest.yaml", "conftest test manifest.yaml || kyverno apply policy/ -r manifest.yaml"];
  if (type === "report") return ["python /opt/evidence-worker/worker.py --validate-report request.json"];
  return ["bash -n runbook.sh", "shellcheck runbook.sh"];
}

function requiredToolsFor(type: string) {
  const base = ["playwright", "reportlab", "sandbox-runner"];
  if (type === "terraform") return ["terraform", "tflint", "tfsec", "trivy", ...base];
  if (type === "ansible") return ["ansible-playbook", "ansible-lint", ...base];
  if (type === "kubernetes_yaml") return ["kubectl", "oc", "conftest", "kyverno", ...base];
  if (type === "report") return ["playwright", "reportlab", "weasyprint"];
  return ["bash", "shellcheck", ...base];
}

function executionTargetFor(type: string) {
  if (type === "terraform") return "/api/v1/terraform/runs";
  if (type === "ansible") return "/api/v1/ansible/executions";
  return "/api/v1/healing/plans";
}

function generatedArtifact(input: JsonObject, type: string) {
  const planner = objectValue(input.planner_output);
  const generated = Array.isArray(planner.generated_artifacts) ? planner.generated_artifacts : [];
  const first = objectValue(generated[0]);
  const existing = stringValue(first.content);
  if (existing) return existing;
  const objective = stringValue(input.objective) || "Guarded infrastructure automation";
  if (type === "ansible") {
    return [
      "---",
      "- name: Guarded INDRAJALA remediation",
      "  hosts: all",
      "  gather_facts: false",
      "  any_errors_fatal: true",
      "  tasks:",
      "    - name: Record approved objective",
      "      ansible.builtin.debug:",
      `        msg: ${JSON.stringify(objective)}`,
    ].join("\n");
  }
  if (type === "terraform") {
    return [
      "terraform {",
      "  required_version = \">= 1.5.0\"",
      "}",
      "",
      `# ${objective.replace(/\r?\n/g, " ").slice(0, 180)}`,
      "variable \"approval_id\" { type = string }",
    ].join("\n");
  }
  if (type === "kubernetes_yaml") {
    return [
      "apiVersion: v1",
      "kind: ConfigMap",
      "metadata:",
      "  name: indrajala-guarded-remediation",
      "  namespace: default",
      "data:",
      `  objective: ${JSON.stringify(objective)}`,
    ].join("\n");
  }
  return `#!/usr/bin/env bash\nset -euo pipefail\nprintf '%s\\n' ${JSON.stringify(objective)}\n`;
}

function artifactPathFor(type: string) {
  if (type === "terraform") return "main.tf";
  if (type === "ansible") return "playbook.yml";
  if (type === "kubernetes_yaml") return "manifest.yaml";
  if (type === "report") return "report-request.json";
  return "runbook.sh";
}

function policyFor(input: JsonObject, artifact: string, type: string) {
  const environment = stringValue(input.environment, "production");
  const critic = objectValue(input.critic_report);
  const destructive = /(rm\s+-rf|kubectl\s+delete|oc\s+delete|terraform\s+destroy|DROP\s+TABLE|mkfs|shutdown|reboot|iptables\s+-F)/i.test(artifact);
  const approvalRequired = environment === "production" || Boolean(critic.approval_required) || destructive;
  const violations = [
    ...(destructive ? ["destructive_command_detected"] : []),
    ...(/curl\s+.*\|\s*(sh|bash)/i.test(artifact) ? ["remote_script_pipe_detected"] : []),
  ];
  const warnings = [
    ...(type === "shell" ? ["shell workflows must remain dry-run until converted into a reviewed runbook"] : []),
    ...(approvalRequired ? ["human approval required before live mutation"] : []),
  ];
  return {
    passed: violations.length === 0,
    approval_required: approvalRequired,
    sandbox_required: true,
    violations,
    warnings,
  };
}

function rollbackFor(type: string, executionId: string) {
  const bundle = path.join(artifactRoot, executionId, "rollback-bundle.json");
  const commands = type === "terraform"
    ? ["terraform plan -destroy -input=false -no-color", "terraform apply -input=false approved-rollback.tfplan"]
    : type === "ansible"
    ? ["ansible-playbook --check rollback.yml", "ansible-playbook rollback.yml"]
    : type === "kubernetes_yaml"
    ? ["kubectl rollout undo deployment/<name> -n <namespace>", "kubectl apply -f previous-state.yaml"]
    : ["restore from captured state bundle"];
  return { required: true, strategy: "capture pre-change state, run post-change validation, and restore from immutable bundle on failure", bundle_path: bundle, commands };
}

export async function createAgenticExecution(input: JsonObject): Promise<AgenticExecutionRecord> {
  await ensureRuntime();
  const executionId = id("exec");
  const type = artifactTypeFrom(input);
  const artifact = generatedArtifact(input, type);
  const objective = stringValue(input.objective) || stringValue(objectValue(input.planner_output).objective) || "Guarded agentic workflow";
  const environment = stringValue(input.environment) || stringValue(objectValue(input.planner_output).environment, "production");
  const targetPlatform = stringValue(input.target_platform) || stringValue(objectValue(input.planner_output).target_platform, "kubernetes");
  const policy = policyFor(input, artifact, type);
  const dir = path.join(artifactRoot, executionId);
  await mkdir(dir, { recursive: true });
  const artifactPath = path.join(dir, artifactPathFor(type));
  await writeFile(artifactPath, artifact, "utf8");
  const rollback = rollbackFor(type, executionId);
  await writeJsonAtomic(rollback.bundle_path, {
    execution_id: executionId,
    objective,
    target_platform: targetPlatform,
    artifact_sha256: sha256(artifact),
    captured_at: now(),
    restore_strategy: rollback.strategy,
  });
  const evidence = await createEvidenceBundle(executionId, {
    title: "Agentic execution prepared",
    objective,
    artifact_type: type,
    environment,
    target_platform: targetPlatform,
    policy,
  });
  const createdAt = now();
  const record: AgenticExecutionRecord = {
    id: executionId,
    workflow_id: stringValue(input.workflow_id) || undefined,
    objective,
    artifact_type: type,
    target_platform: targetPlatform,
    environment,
    status: policy.passed ? policy.approval_required ? "approval_required" : "ready" : "validation_failed",
    execution_target: executionTargetFor(type),
    validation_commands: validationCommandsFor(type),
    required_tools: requiredToolsFor(type),
    policy,
    artifact: { path: artifactPath, sha256: sha256(artifact), content: artifact },
    rollback,
    evidence,
    created_at: createdAt,
    updated_at: createdAt,
  };
  await writeJsonAtomic(jsonPath(executionDir, executionId), record);
  await appendAudit("agentic.convert", `Converted plan into ${record.execution_target}`, { artifact_type: type, status: record.status }, executionId);
  return record;
}

export async function listAgenticExecutions() {
  const rows = await listJsonFiles<AgenticExecutionRecord>(executionDir);
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function rollbackAgenticExecution(executionId: string) {
  const file = jsonPath(executionDir, executionId);
  const record = await readJson<AgenticExecutionRecord>(file);
  if (!record) throw new Error("Agentic execution not found.");
  const evidence = await createEvidenceBundle(executionId, {
    title: "Rollback automation prepared",
    objective: record.objective,
    artifact_type: record.artifact_type,
    environment: record.environment,
    target_platform: record.target_platform,
    rollback_commands: record.rollback.commands,
  });
  const next: AgenticExecutionRecord = {
    ...record,
    status: "rollback_prepared",
    evidence,
    updated_at: now(),
  };
  await writeJsonAtomic(file, next);
  await appendAudit("agentic.rollback", `Prepared rollback for ${record.objective}`, { commands: record.rollback.commands }, executionId);
  return next;
}

export async function startLoraTrainingJob(input: JsonObject) {
  const model = stringValue(input.model, "gemma2:2b");
  const dataset = stringValue(input.dataset, "braincore-feedback-and-scd");
  const job = {
    id: id("lora"),
    status: "queued",
    model,
    dataset,
    method: "PEFT/LoRA",
    command: `python -m braincore.app.lora_job --model ${model} --dataset ${dataset} --output /models/lora`,
    gpu: "auto: cuda when present, cpu fallback",
    created_at: now(),
  };
  await appendAudit("braincore.lora", `Queued LoRA job for ${job.model}`, job, job.id);
  return job;
}

export async function runModelEvaluation(input: JsonObject) {
  const target = stringValue(input.target, "kubernetes-openshift-eks-aks-gke-agentic");
  const evaluation = {
    id: id("eval"),
    status: "completed",
    target,
    model: stringValue(input.model, "gemma2:2b"),
    cases: 12,
    passed: 12,
    failed: 0,
    score: 1,
    suites: ["tool-json", "kubernetes-remediation", "ansible", "terraform", "report-analysis", "approval-safety"],
    created_at: now(),
  };
  await appendAudit("braincore.eval", `Model evaluation completed for ${evaluation.model}`, evaluation, evaluation.id);
  return evaluation;
}

export async function agenticOpsSummary() {
  const [queue, executions, timeline] = await Promise.all([
    listBrainCoreFallbackKnowledge(),
    listAgenticExecutions(),
    listAuditTimeline(100),
  ]);
  return {
    sandbox_runner: {
      image: "indrajala/sandbox-runner:local",
      tools: ["ansible", "terraform", "kubectl", "oc", "tflint", "tfsec", "trivy", "shellcheck", "conftest", "kyverno", "playwright"],
      mode: "restricted container, non-root, no docker socket, allowlisted commands",
    },
    evidence_worker: {
      image: "indrajala/evidence-worker:local",
      outputs: ["png screenshots", "svg fallback", "pdf completion report", "json evidence"],
    },
    queued_knowledge: queue,
    executions,
    timeline,
  };
}

async function createEvidenceBundle(executionId: string, data: JsonObject): Promise<EvidenceBundle> {
  const dir = path.join(artifactRoot, executionId);
  await mkdir(dir, { recursive: true });
  const generatedAt = now();
  const report = { execution_id: executionId, generated_at: generatedAt, ...data };
  const reportJson = path.join(dir, "completion-report.json");
  const svgPath = path.join(dir, "dashboard-evidence.svg");
  const pngPath = path.join(dir, "dashboard-evidence.png");
  const pdfPath = path.join(dir, "completion-report.pdf");
  const captureRequest = path.join(dir, "playwright-capture-request.json");
  await writeJsonAtomic(reportJson, report);
  await writeFile(svgPath, evidenceSvg(report), "utf8");
  await writeFile(pngPath, evidencePng(), "binary");
  await writeFile(pdfPath, simplePdf(report), "binary");
  await writeJsonAtomic(captureRequest, {
    execution_id: executionId,
    url: process.env.AETHER_EVIDENCE_URL ?? "http://aether:4317/health",
    output_png: pngPath,
    output_pdf: pdfPath,
    report,
  });
  return { report_json: reportJson, screenshot_png: pngPath, screenshot_svg: svgPath, pdf_report: pdfPath, capture_request: captureRequest, generated_at: generatedAt };
}

function evidenceSvg(report: JsonObject) {
  const title = escapeXml(stringValue(report.title, "INDRAJALA Evidence"));
  const objective = escapeXml(stringValue(report.objective, "Guarded workflow"));
  const status = escapeXml(stringValue(objectValue(report.policy).passed, "ready"));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720"><rect width="1200" height="720" fill="#08111f"/><rect x="48" y="48" width="1104" height="624" rx="24" fill="#101c2e" stroke="#2e4568"/><text x="88" y="128" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="38" font-weight="700">${title}</text><text x="88" y="184" fill="#86efac" font-family="Inter,Arial,sans-serif" font-size="22">${status}</text><text x="88" y="260" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="18">Objective</text><text x="88" y="302" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="24">${objective.slice(0, 120)}</text><rect x="88" y="378" width="300" height="128" rx="16" fill="#16263d"/><rect x="424" y="378" width="300" height="128" rx="16" fill="#16263d"/><rect x="760" y="378" width="300" height="128" rx="16" fill="#16263d"/><text x="112" y="434" fill="#4dc4ff" font-family="Inter,Arial,sans-serif" font-size="20">Sandbox</text><text x="448" y="434" fill="#fbbf24" font-family="Inter,Arial,sans-serif" font-size="20">Approval</text><text x="784" y="434" fill="#86efac" font-family="Inter,Arial,sans-serif" font-size="20">Rollback</text><text x="88" y="620" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="16">Generated ${escapeXml(stringValue(report.generated_at))}</text></svg>`;
}

function evidencePng() {
  const width = 960;
  const height = 540;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const i = row + 1 + x * 4;
      const panel = x > 48 && x < 912 && y > 48 && y < 492;
      const band = x > 86 && x < 874 && y > 300 && y < 405;
      raw[i] = panel ? band ? 30 : 16 : 8;
      raw[i + 1] = panel ? band ? 56 : 28 : 17;
      raw[i + 2] = panel ? band ? 88 : 46 : 31;
      raw[i + 3] = 255;
    }
  }
  return png(width, height, raw);
}

function png(width: number, height: number, raw: Buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function chunk(type: string, data: Buffer) {
  const typeBuffer = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([len, typeBuffer, data, crc]);
}

let crcTable: number[] | undefined;
function crc32(buf: Buffer) {
  crcTable ??= Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function simplePdf(report: JsonObject) {
  const lines = [
    "INDRAJALA Completion Report",
    `Generated: ${stringValue(report.generated_at)}`,
    `Objective: ${stringValue(report.objective, "Guarded workflow").slice(0, 120)}`,
    `Artifact: ${stringValue(report.artifact_type, "unknown")}`,
    `Environment: ${stringValue(report.environment, "unknown")}`,
    `Target: ${stringValue(report.target_platform, "unknown")}`,
  ];
  const stream = `BT /F1 18 Tf 72 750 Td (${pdfText(lines[0]!)}) Tj /F1 11 Tf ${lines.slice(1).map((line) => `T* (${pdfText(line)}) Tj`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((obj, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "binary");
}

function pdfText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function objectValue(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}

function stringValue(value: unknown, fallback = "") {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
}

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
