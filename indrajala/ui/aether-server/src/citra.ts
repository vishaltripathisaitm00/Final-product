/* ───────────────────────────────────────────────────────────────────────────
 * CITRA · Architecture Studio
 * ───────────────────────────────────────────────────────────────────────────
 * First-class architecture-diagram product. Provides:
 *   - Typed Diagram model with file-backed persistence (~/.indrajala/citra/)
 *   - DSL parser + validator (server-side mirror of the client renderer)
 *   - AI generation pipeline (uses any configured LLM provider via aiEngine)
 *   - Curated catalog of canonical architectures (OCP, K8s, AWS, GCP, Azure,
 *     microservices, event-driven, serverless, AI/ML, data platform)
 *   - Auto-correction: unknown icons → "service", missing colors → "blue",
 *     orphan edges removed; original DSL preserved with warnings.
 * ─────────────────────────────────────────────────────────────────────────── */

import { promises as fs } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { logger } from "./logger.js";

/* ─── Types ────────────────────────────────────────────────────────────── */
export type DiagramCategory =
  | "kubernetes" | "openshift" | "aws" | "gcp" | "azure"
  | "microservices" | "event-driven" | "serverless"
  | "data-platform" | "ai-ml" | "custom";

export type DiagramStatus = "draft" | "published";
export type DiagramSource = "user" | "ai" | "catalog";

export interface Diagram {
  id: string;
  title: string;
  description: string;
  dsl: string;
  category: DiagramCategory;
  tags: string[];
  status: DiagramStatus;
  source: DiagramSource;
  version: number;
  createdAt: string;
  updatedAt: string;
  catalogTemplateId?: string;
}

export interface DiagramTemplate {
  templateId: string;
  title: string;
  description: string;
  category: DiagramCategory;
  tags: string[];
  build: (params: Record<string, unknown>) => string;
  paramsSchema: Array<{ name: string; type: "number" | "string" | "boolean"; default: unknown; label: string }>;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  correctedDsl: string;
  stats: { nodes: number; subnodes: number; edges: number; groups: number };
}

/* ─── Storage (file-backed JSON) ───────────────────────────────────────── */
const STORAGE_DIR = process.env.CITRA_STORAGE_DIR || join(homedir() || ".", ".indrajala", "citra");

async function ensureDir(): Promise<void> {
  await fs.mkdir(STORAGE_DIR, { recursive: true });
}

function diagramPath(id: string): string {
  // sanitize id to prevent path traversal
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return join(STORAGE_DIR, `${safe}.json`);
}

export async function listDiagrams(): Promise<Diagram[]> {
  await ensureDir();
  let entries: string[];
  try { entries = await fs.readdir(STORAGE_DIR); }
  catch { return []; }
  const out: Diagram[] = [];
  for (const f of entries) {
    if (!f.endsWith(".json")) continue;
    try {
      const raw = await fs.readFile(join(STORAGE_DIR, f), "utf-8");
      const d = JSON.parse(raw) as Diagram;
      if (d && d.id && d.title) out.push(d);
    } catch { /* skip corrupt files */ }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getDiagram(id: string): Promise<Diagram | null> {
  try {
    const raw = await fs.readFile(diagramPath(id), "utf-8");
    return JSON.parse(raw) as Diagram;
  } catch { return null; }
}

export async function createDiagram(
  input: Omit<Diagram, "id" | "createdAt" | "updatedAt" | "version">,
): Promise<Diagram> {
  await ensureDir();
  const now = new Date().toISOString();
  const d: Diagram = {
    ...input,
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
  await fs.writeFile(diagramPath(d.id), JSON.stringify(d, null, 2), "utf-8");
  return d;
}

export async function updateDiagram(
  id: string,
  patch: Partial<Omit<Diagram, "id" | "createdAt" | "version">>,
): Promise<Diagram | null> {
  const existing = await getDiagram(id);
  if (!existing) return null;
  const updated: Diagram = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
    version: existing.version + 1,
  };
  await fs.writeFile(diagramPath(id), JSON.stringify(updated, null, 2), "utf-8");
  return updated;
}

export async function deleteDiagram(id: string): Promise<boolean> {
  try { await fs.unlink(diagramPath(id)); return true; }
  catch { return false; }
}

/* ─── Reference data (kept in sync with arch-renderer.tsx) ───────────────── */
export const KNOWN_COLORS = [
  "slate", "cyan", "indigo", "blue", "violet", "emerald",
  "teal", "amber", "orange", "rose", "fuchsia", "zinc",
] as const;

export const KNOWN_ICONS = [
  // generic
  "user", "client", "person", "cloud", "browser", "ui", "frontend", "web",
  "mobile", "phone", "gateway", "api", "router", "auth", "lock", "server",
  "service", "app", "worker", "database", "db", "sql", "postgres", "mysql",
  "cache", "redis", "queue", "kafka", "mq", "brain", "llm", "ai", "vector",
  "chroma", "embeddings", "speaker", "tts", "voice", "book", "kb",
  "knowledge", "docs", "atom", "quantum", "analytics", "vault", "secret",
  "key", "gear", "config", "k8s", "kube", "cdn", "loadbalancer", "cicd",
  "monitor", "metrics", "logs",
  // AWS
  "aws-ec2", "aws-lambda", "aws-rds", "aws-s3", "aws-dynamodb", "aws-sqs",
  "aws-sns", "aws-apigateway", "aws-cloudfront", "aws-cognito", "aws-eks",
  "aws-ecs", "aws-cloudwatch", "aws-iam",
  // GCP
  "gcp-gke", "gcp-gce", "gcp-cloudrun", "gcp-functions", "gcp-cloudsql",
  "gcp-firestore", "gcp-bigquery", "gcp-storage", "gcp-pubsub",
  "gcp-loadbalancer", "gcp-iam",
  // Azure
  "azure-vm", "azure-functions", "azure-aks", "azure-sql", "azure-cosmos",
  "azure-storage", "azure-blob", "azure-ad",
  // K8s
  "k8s-pod", "k8s-service", "k8s-ingress", "k8s-deployment",
  // Vendor icons (databases, messaging, observability, runtime, CI/CD, secrets, languages)
  "postgres", "mongodb", "mysql", "mariadb", "sqlite", "elasticsearch", "opensearch",
  "kafka-stream", "rabbitmq", "nats", "nginx", "haproxy", "traefik", "envoy",
  "istio", "linkerd", "prometheus", "grafana", "jaeger", "loki-stack", "tempo",
  "datadog", "sentry", "vault-hashi", "consul", "terraform", "ansible",
  "jenkins-ci", "argocd", "helm", "docker-whale", "podman", "k8s-wheel", "ocp-hat",
  "quay", "harbor", "nexus", "artifactory", "gitlab-fox", "github-oct",
  "react-atom", "nodejs", "python", "java", "golang", "rustlang", "spring",
  "django", "flask-py", "rails", "nextjs", "angular", "vuejs",
  "snowflake", "databricks", "spark", "airflow", "dbt", "kibana", "splunk",
  "fluentd", "keycloak", "okta", "auth0",
  // Disconnected env-specific
  "mirror-reg", "bastion", "firewall", "dmz", "airgap", "ntp", "dhcp", "dns", "pxe", "sync-host",
] as const;

const ICON_SET = new Set<string>(KNOWN_ICONS);
const COLOR_SET = new Set<string>(KNOWN_COLORS);

/* ─── DSL Parser + Validator (mirrors client) ────────────────────────────── */
interface ParsedNode { id: string; label: string; icon: string; color: string; port?: string; groupId?: string; subnodes: Array<{ id: string; label: string; icon: string; color: string }>; }
interface ParsedGroup { id: string; label: string; color: string; nodeIds: string[]; }
interface ParsedEdge { from: string; to: string; label?: string; }
interface ParsedDoc { title: string; direction: "LR" | "TD"; nodes: Map<string, ParsedNode>; groups: Map<string, ParsedGroup>; edges: ParsedEdge[]; lineWarnings: string[]; }

export function parseDsl(dsl: string): ParsedDoc {
  const doc: ParsedDoc = {
    title: "Architecture",
    direction: "LR",
    nodes: new Map(),
    groups: new Map(),
    edges: [],
    lineWarnings: [],
  };
  let currentGroupId: string | undefined;
  let currentNodeId: string | undefined;
  const lines = dsl.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!;
    const line = rawLine.trim();
    const lineNum = i + 1;
    if (!line || line.startsWith("#")) continue;
    if (line === "}" || line === "end") {
      if (currentNodeId) currentNodeId = undefined;
      else if (currentGroupId) currentGroupId = undefined;
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^title\s*:\s*(.+)$/i))) { doc.title = m[1]!.trim(); continue; }
    if ((m = line.match(/^direction\s*:\s*(LR|TD|TB)$/i))) { doc.direction = m[1]!.toUpperCase() === "LR" ? "LR" : "TD"; continue; }
    if ((m = line.match(/^subtitle\s*:\s*(.+)$/i))) { /* server tolerates but doesn't track subtitle */ continue; }
    if ((m = line.match(/^meta\s+([\w-]+)\s+"([^"]+)"\s*$/i))) { /* server tolerates meta lines */ continue; }
    if ((m = line.match(/^group\s+([\w-]+)\s+"([^"]+)"(?:\s+(\w+))?\s*\{?\s*$/i))) {
      const id = m[1]!, label = m[2]!, color = (m[3] || "indigo").toLowerCase();
      doc.groups.set(id, { id, label, color, nodeIds: [] });
      currentGroupId = id;
      currentNodeId = undefined;
      continue;
    }
    if ((m = line.match(/^node\s+([\w-]+)\s+"([^"]+)"((?:\s+[\w-]+)*)\s*(:\d+)?\s*(\{)?\s*$/i))) {
      const id = m[1]!, label = m[2]!;
      const tokens = (m[3] || "").trim().split(/\s+/).filter(Boolean);
      let icon = "service";
      let explicitColor: string | undefined;
      if (tokens.length === 1) {
        const t = tokens[0]!.toLowerCase();
        if (COLOR_SET.has(t)) explicitColor = t;
        else icon = t;
      } else if (tokens.length >= 2) {
        icon = tokens[0]!.toLowerCase();
        explicitColor = tokens[1]!.toLowerCase();
      }
      const groupColor = currentGroupId ? doc.groups.get(currentGroupId)?.color : undefined;
      const color = explicitColor || groupColor || "blue";
      // Auto-resolve icon from label if user gave us the default "service"
      const resolvedIcon = resolveIconFromLabel(label, icon);
      const node: ParsedNode = { id, label, icon: resolvedIcon, color, subnodes: [] };
      if (m[4]) node.port = m[4];
      if (currentGroupId) node.groupId = currentGroupId;
      doc.nodes.set(id, node);
      if (currentGroupId) doc.groups.get(currentGroupId)!.nodeIds.push(id);
      currentNodeId = m[5] ? id : undefined;
      continue;
    }
    if ((m = line.match(/^sub\s+([\w-]+)\s+"([^"]+)"((?:\s+[\w-]+)*)\s*$/i)) && currentNodeId) {
      const tokens = (m[3] || "").trim().split(/\s+/).filter(Boolean);
      let subIcon = "service";
      let subColor: string | undefined;
      if (tokens.length === 1) {
        const t = tokens[0]!.toLowerCase();
        if (COLOR_SET.has(t)) subColor = t;
        else subIcon = t;
      } else if (tokens.length >= 2) {
        subIcon = tokens[0]!.toLowerCase();
        subColor = tokens[1]!.toLowerCase();
      }
      const parent = doc.nodes.get(currentNodeId);
      if (parent) {
        const resolvedSubIcon = resolveIconFromLabel(m[2]!, subIcon);
        parent.subnodes.push({ id: m[1]!, label: m[2]!, icon: resolvedSubIcon, color: subColor || "blue" });
      }
      continue;
    }
    if ((m = line.match(/^([\w-]+)\s*(-->|->|\.\.->|=>)\s*([\w-]+)(?:\s*:\s*(.+))?$/))) {
      const edge: ParsedEdge = { from: m[1]!, to: m[3]! };
      if (m[4]) edge.label = m[4].trim();
      doc.edges.push(edge);
      continue;
    }
    doc.lineWarnings.push(`Line ${lineNum}: unrecognized syntax "${line.slice(0, 80)}"`);
  }
  return doc;
}

export function validateDsl(dsl: string): ValidationResult {
  const doc = parseDsl(dsl);
  const errors: string[] = [];
  const warnings: string[] = [...doc.lineWarnings];

  // Check icons / colors and auto-correct
  const correctedLines = dsl.split("\n");
  for (const n of doc.nodes.values()) {
    if (!ICON_SET.has(n.icon)) {
      warnings.push(`Node "${n.id}": unknown icon "${n.icon}" → fallback "service"`);
      n.icon = "service";
    }
    if (!COLOR_SET.has(n.color)) {
      warnings.push(`Node "${n.id}": unknown color "${n.color}" → fallback "blue"`);
      n.color = "blue";
    }
    for (const s of n.subnodes) {
      if (!ICON_SET.has(s.icon)) { warnings.push(`Subnode "${s.id}": unknown icon "${s.icon}" → "service"`); s.icon = "service"; }
      if (!COLOR_SET.has(s.color)) { warnings.push(`Subnode "${s.id}": unknown color "${s.color}" → "blue"`); s.color = "blue"; }
    }
  }
  for (const g of doc.groups.values()) {
    if (!COLOR_SET.has(g.color)) {
      warnings.push(`Group "${g.id}": unknown color "${g.color}" → "indigo"`);
      g.color = "indigo";
    }
  }

  // Check for orphan edges (endpoints not declared as nodes)
  const nodeIds = new Set(doc.nodes.keys());
  for (const e of doc.edges) {
    if (!nodeIds.has(e.from)) errors.push(`Edge "${e.from} -> ${e.to}": source node "${e.from}" not declared`);
    if (!nodeIds.has(e.to))   errors.push(`Edge "${e.from} -> ${e.to}": target node "${e.to}" not declared`);
  }

  const subTotal = Array.from(doc.nodes.values()).reduce((acc, n) => acc + n.subnodes.length, 0);
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    correctedDsl: correctedLines.join("\n"),
    stats: {
      nodes: doc.nodes.size,
      subnodes: subTotal,
      edges: doc.edges.length,
      groups: doc.groups.size,
    },
  };
}

/* ─── Heuristic local DSL generator (offline fallback, no LLM required) ──────
 * Scans the prompt for known technologies + structural words and assembles a
 * reasonable starter diagram. Always produces valid DSL so generation never
 * hard-fails, even with zero provider keys / no internet. */
export function buildHeuristicDsl(prompt: string): { dsl: string; title: string } {
  const p = prompt.toLowerCase();
  // Clean title: strip leading verbs, cut at "architecture/diagram", clamp on a
  // word boundary so we never truncate mid-word.
  let rawTitle = prompt.trim()
    .replace(/^(create|generate|make|draw|design|build|produce)\s+(an?\s+|the\s+)?/i, "")
    .replace(/\s+(architecture|diagram|design|topology)\b.*$/i, "")
    .trim();
  if (rawTitle.length > 56) {
    rawTitle = rawTitle.slice(0, 56).replace(/[\s,]+\S*$/, "");
  }
  const title = (rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1)) || "Architecture";

  // Detect technologies mentioned → map to (group, node label, icon)
  type Hit = { group: string; groupColor: string; label: string; icon: string };
  const detected: Hit[] = [];
  const techMap: Array<{ re: RegExp; group: string; groupColor: string; label: string; icon: string }> = [
    { re: /\b(react|next\.?js|vue|angular|frontend|web\s*app|ui|spa)\b/, group: "Frontend", groupColor: "cyan", label: "Web Frontend", icon: "browser" },
    { re: /\b(mobile|ios|android|flutter|react\s*native)\b/, group: "Frontend", groupColor: "cyan", label: "Mobile App", icon: "phone" },
    { re: /\b(api\s*gateway|gateway|kong|apigee|nginx\s*ingress)\b/, group: "Edge", groupColor: "indigo", label: "API Gateway", icon: "gateway" },
    { re: /\b(load\s*balancer|haproxy|alb|nlb|elb)\b/, group: "Edge", groupColor: "indigo", label: "Load Balancer", icon: "loadbalancer" },
    { re: /\b(cdn|cloudfront|cloudflare|fastly)\b/, group: "Edge", groupColor: "cyan", label: "CDN", icon: "cdn" },
    { re: /\b(auth|oauth|keycloak|okta|auth0|cognito|identity)\b/, group: "Security", groupColor: "rose", label: "Auth Service", icon: "lock" },
    { re: /\b(microservice|service\s*mesh|backend\s*service|rest\s*api|grpc)\b/, group: "Services", groupColor: "blue", label: "API Service", icon: "service" },
    { re: /\b(node\.?js|express|fastify)\b/, group: "Services", groupColor: "blue", label: "Node.js Service", icon: "nodejs" },
    { re: /\b(python|django|flask|fastapi)\b/, group: "Services", groupColor: "blue", label: "Python Service", icon: "python" },
    { re: /\b(java|spring|quarkus)\b/, group: "Services", groupColor: "blue", label: "Java Service", icon: "java" },
    { re: /\b(go|golang)\b/, group: "Services", groupColor: "blue", label: "Go Service", icon: "golang" },
    { re: /\b(postgres|postgresql|pg)\b/, group: "Data", groupColor: "emerald", label: "PostgreSQL", icon: "postgres" },
    { re: /\b(mysql|mariadb)\b/, group: "Data", groupColor: "emerald", label: "MySQL", icon: "mysql" },
    { re: /\b(mongo|mongodb|documentdb)\b/, group: "Data", groupColor: "emerald", label: "MongoDB", icon: "mongodb" },
    { re: /\b(redis|memcache|elasticache|cache)\b/, group: "Data", groupColor: "amber", label: "Redis Cache", icon: "redis" },
    { re: /\b(elasticsearch|opensearch|search)\b/, group: "Data", groupColor: "amber", label: "Elasticsearch", icon: "elasticsearch" },
    { re: /\b(kafka|event\s*stream|event\s*bus)\b/, group: "Messaging", groupColor: "violet", label: "Kafka", icon: "kafka" },
    { re: /\b(rabbitmq|amqp)\b/, group: "Messaging", groupColor: "violet", label: "RabbitMQ", icon: "rabbitmq" },
    { re: /\b(sqs|queue|message\s*queue)\b/, group: "Messaging", groupColor: "violet", label: "Message Queue", icon: "queue" },
    { re: /\b(s3|blob|object\s*storage|minio|gcs)\b/, group: "Data", groupColor: "emerald", label: "Object Storage", icon: "aws-s3" },
    { re: /\b(lambda|serverless|function|faas)\b/, group: "Compute", groupColor: "rose", label: "Serverless Fn", icon: "aws-lambda" },
    { re: /\b(kubernetes|k8s|eks|gke|aks)\b/, group: "Platform", groupColor: "blue", label: "Kubernetes", icon: "k8s-wheel" },
    { re: /\b(docker|container)\b/, group: "Platform", groupColor: "cyan", label: "Containers", icon: "docker-whale" },
    { re: /\b(prometheus|grafana|monitoring|observability|metrics)\b/, group: "Observability", groupColor: "amber", label: "Monitoring", icon: "prometheus" },
    { re: /\b(vault|secrets?\s*manager)\b/, group: "Security", groupColor: "zinc", label: "Vault", icon: "vault" },
    { re: /\b(llm|ai\s*model|gpt|openai|gemini|claude|inference)\b/, group: "AI", groupColor: "violet", label: "LLM Service", icon: "llm" },
    { re: /\b(vector\s*db|pinecone|chroma|weaviate|qdrant|embeddings?)\b/, group: "AI", groupColor: "teal", label: "Vector DB", icon: "vector" },
  ];
  const seen = new Set<string>();
  for (const t of techMap) {
    if (t.re.test(p) && !seen.has(t.label)) { detected.push(t); seen.add(t.label); }
  }

  // If nothing matched, build a sensible generic 3-tier
  if (detected.length === 0) {
    detected.push(
      { group: "Frontend", groupColor: "cyan", label: "Web Frontend", icon: "browser" },
      { group: "Edge", groupColor: "indigo", label: "API Gateway", icon: "gateway" },
      { group: "Services", groupColor: "blue", label: "Application", icon: "service" },
      { group: "Data", groupColor: "emerald", label: "Database", icon: "database" },
    );
  }

  // Build groups in a sensible layer order
  const layerOrder = ["Frontend", "Edge", "Security", "Platform", "Compute", "Services", "AI", "Messaging", "Data", "Observability"];
  const byGroup = new Map<string, { color: string; nodes: Array<{ id: string; label: string; icon: string }> }>();
  let nodeIdx = 0;
  const idMap = new Map<string, string>();
  for (const d of detected) {
    if (!byGroup.has(d.group)) byGroup.set(d.group, { color: d.groupColor, nodes: [] });
    const id = `n${nodeIdx++}`;
    idMap.set(d.label, id);
    byGroup.get(d.group)!.nodes.push({ id, label: d.label, icon: d.icon });
  }

  const sortedGroups = layerOrder.filter((g) => byGroup.has(g));
  const lines: string[] = [`title: ${title}`, `subtitle: Generated locally · refine in the editor`, `direction: LR`, `meta env "Design"`, ""];
  let gi = 0;
  for (const g of sortedGroups) {
    const grp = byGroup.get(g)!;
    lines.push(`group g${gi++} "${g}" ${grp.color} {`);
    for (const n of grp.nodes) lines.push(`  node ${n.id} "${n.label}" ${n.icon}`);
    lines.push(`}`, "");
  }

  // Connect adjacent layers: each node in layer i → first node in layer i+1
  for (let i = 0; i < sortedGroups.length - 1; i++) {
    const cur = byGroup.get(sortedGroups[i]!)!;
    const nxt = byGroup.get(sortedGroups[i + 1]!)!;
    const target = nxt.nodes[0];
    if (!target) continue;
    for (const src of cur.nodes) lines.push(`${src.id} -> ${target.id}`);
  }

  return { dsl: lines.join("\n").trim(), title };
}

/* ─── AI Generation prompt ──────────────────────────────────────────────── */
export function buildGeneratorPrompt(userRequest: string): string {
  return `You are Citra, the Indrajāla Architecture Studio compiler. Produce a complete, valid DSL block for the user's architecture request.

DSL grammar (one statement per line):
  title: <text>
  direction: LR | TD
  group <id> "<label>" <color> {
    node <id> "<label>" <icon> [<color>] [<:port>] {
      sub <id> "<label>" <icon> [<color>]
      ...
    }
  }
  <src> -> <dst> : <label>

Use \`sub\` to declare components that run INSIDE a node (etcd inside an OCP master, kubelet inside a worker, etc.) — this is what makes the diagram enterprise-grade.

Valid colors: ${KNOWN_COLORS.join(", ")}
Valid icons (a subset — pick the closest match): ${KNOWN_ICONS.slice(0, 60).join(", ")}, plus AWS (aws-ec2, aws-lambda, aws-rds, aws-s3, aws-dynamodb, aws-sqs, aws-sns, aws-apigateway, aws-cloudfront, aws-eks, aws-ecs, aws-cloudwatch, aws-iam), GCP (gcp-gke, gcp-cloudrun, gcp-functions, gcp-cloudsql, gcp-firestore, gcp-bigquery, gcp-storage, gcp-pubsub), Azure (azure-vm, azure-functions, azure-aks, azure-sql, azure-cosmos, azure-storage, azure-ad), K8s (k8s-pod, k8s-service, k8s-ingress, k8s-deployment).

Required quality bar:
- Every component the user mentioned MUST appear as a node or sub
- Edges must reference declared nodes (no orphans)
- Every connection labeled (port, protocol, or action)
- Group related components into named groups
- Use the most specific cloud-vendor icon available
- Aim for 6-20 nodes; reject the request if it's too vague to draw

User request: ${userRequest}

Output ONLY the DSL inside a single \`\`\`arch ... \`\`\` block. No prose before or after.`;
}

export function extractDslFromText(text: string): string | null {
  const m = text.match(/```arch\s*\n([\s\S]+?)\n```/i);
  if (m && m[1]) return m[1].trim();
  // tolerate raw DSL without code fence
  if (text.includes("title:") && text.includes("node ")) return text.trim();
  return null;
}

/* ─── Catalog (canonical built-in templates) ─────────────────────────────── */
function ocpNodeBlock(id: string, label: string, isControlPlane: boolean): string {
  const subs = isControlPlane
    ? `    sub ${id}_etcd "etcd member" database
    sub ${id}_api "kube-apiserver" gateway
    sub ${id}_sched "kube-scheduler" gear
    sub ${id}_ctrm "controller-manager" service
    sub ${id}_kubelet "kubelet" service
    sub ${id}_crio "CRI-O runtime" k8s-pod
    sub ${id}_ovn "OVN-Kubernetes" router`
    : `    sub ${id}_kubelet "kubelet" service
    sub ${id}_crio "CRI-O runtime" k8s-pod
    sub ${id}_ovn "OVN-Kubernetes" router
    sub ${id}_apps "application pods" k8s-pod`;
  return `  node ${id} "${label}" k8s-pod {\n${subs}\n  }`;
}

const CATALOG: DiagramTemplate[] = [
  {
    templateId: "ocp-compact",
    title: "OpenShift Compact Cluster (N-node)",
    description: "Each node runs both control plane and workloads. Production-supported topology for edge/lab/small-prod.",
    category: "openshift",
    tags: ["openshift", "ocp", "kubernetes", "compact", "edge"],
    paramsSchema: [{ name: "nodeCount", type: "number", default: 3, label: "Number of nodes" }],
    build: ({ nodeCount = 3 }) => {
      const n = Math.max(1, Math.min(Number(nodeCount) || 3, 12));
      const nodeBlocks = Array.from({ length: n }, (_, i) => ocpNodeBlock(`node${i + 1}`, `Node ${i + 1} · master+worker`, true)).join("\n\n");
      const lbConns = Array.from({ length: n }, (_, i) => `haproxy -> node${i + 1} : :6443 apiserver`).join("\n");
      const raftConns = Array.from({ length: n }, (_, i) => `node${i + 1} -> node${((i + 1) % n) + 1} : etcd raft`).join("\n");
      const routerConns = Array.from({ length: n }, (_, i) => `router -> node${i + 1} : :443 ingress`).join("\n");
      const promConns = Array.from({ length: n }, (_, i) => `prom -> node${i + 1} : scrape`).join("\n");
      return `title: OpenShift ${n}-Node Compact Cluster
subtitle: Production · Self-Hosted · High Availability
direction: LR
meta env "Production"
meta region "Multi-AZ"
meta owner "Platform SRE"
meta sla "99.95%"
meta compliance "SOC2, ISO27001"
meta version "OCP 4.x"

group ext "External" slate {
  node users "Users / Clients" user
  node devops "Cluster Admins" person
}

group lb "Load Balancer (HA)" indigo {
  node haproxy "HAProxy + Keepalived" loadbalancer
  node vip "Virtual IP" gateway
}

group cluster "Cluster Nodes (${n} × master+worker)" blue {
${nodeBlocks}
}

group plat "Platform Services" emerald {
  node router "OCP Router" k8s-ingress
  node reg "Internal Registry" aws-s3
  node oauth "OAuth Server" auth
  node console "Web Console" browser
}

group obs "Observability" amber {
  node prom "Prometheus" monitor
  node graf "Grafana" metrics
  node loki "Loki + Vector" logs
  node alert "Alertmanager" aws-sns
}

users -> vip : HTTPS
devops -> vip : oc / kubectl
vip -> haproxy : forward
${lbConns}
${raftConns}
${routerConns}
${promConns}
prom -> alert : fire
graf -> prom : query
graf -> loki : query
oauth -> node1 : :6443
reg -> node1 : :5000 push/pull
console -> node1 : :6443`;
    },
  },
  {
    templateId: "ocp-standard",
    title: "OpenShift Standard Cluster (3 masters + N workers)",
    description: "Dedicated control plane separate from workloads. Production topology for predictable scale.",
    category: "openshift",
    tags: ["openshift", "ocp", "kubernetes", "production"],
    paramsSchema: [{ name: "workers", type: "number", default: 3, label: "Number of workers" }],
    build: ({ workers = 3 }) => {
      const w = Math.max(2, Math.min(Number(workers) || 3, 12));
      const masterBlocks = Array.from({ length: 3 }, (_, i) => ocpNodeBlock(`m${i + 1}`, `master-${i + 1}`, true)).join("\n\n");
      const workerBlocks = Array.from({ length: w }, (_, i) => ocpNodeBlock(`w${i + 1}`, `worker-${i + 1}`, false)).join("\n\n");
      const lbToMasters = Array.from({ length: 3 }, (_, i) => `haproxy -> m${i + 1} : :6443`).join("\n");
      const raftMasters = Array.from({ length: 3 }, (_, i) => `m${i + 1} -> m${((i + 1) % 3) + 1} : etcd raft`).join("\n");
      const apiToWorkers = Array.from({ length: w }, (_, i) => `m1 -> w${i + 1} : kubelet`).join("\n");
      const routerToWorkers = Array.from({ length: Math.min(w, 3) }, (_, i) => `router -> w${i + 1} : :443`).join("\n");
      return `title: OpenShift Standard Cluster · 3 masters + ${w} workers
subtitle: Production · Dedicated Control Plane · HA Load Balancer
direction: LR
meta env "Production"
meta region "Multi-AZ"
meta owner "Platform SRE"
meta sla "99.99%"
meta compliance "SOC2, ISO27001, FedRAMP"
meta version "OCP 4.x"

group ext "External" slate {
  node users "Users" user
  node devops "Admins" person
}

group lb "Load Balancer" indigo {
  node haproxy "HAProxy + Keepalived" loadbalancer
  node vip "Virtual IP" gateway
}

group cp "Control Plane" violet {
${masterBlocks}
}

group wn "Workers (${w})" blue {
${workerBlocks}
}

group plat "Platform Services" emerald {
  node router "OCP Router" k8s-ingress
  node reg "Internal Registry" aws-s3
  node oauth "OAuth Server" auth
  node console "Web Console" browser
}

group obs "Observability" amber {
  node prom "Prometheus" monitor
  node graf "Grafana" metrics
  node loki "Loki" logs
  node alert "Alertmanager" aws-sns
}

users -> vip : HTTPS
devops -> vip : oc / kubectl
vip -> haproxy : forward
${lbToMasters}
${raftMasters}
${apiToWorkers}
${routerToWorkers}
prom -> m1 : scrape
prom -> alert : fire
graf -> prom : query
graf -> loki : query`;
    },
  },
  {
    templateId: "k8s-reference",
    title: "Kubernetes Reference Architecture",
    description: "Vendor-neutral K8s control plane + workers + networking + observability.",
    category: "kubernetes",
    tags: ["kubernetes", "k8s", "reference"],
    paramsSchema: [],
    build: () => `title: Kubernetes Reference Architecture
direction: LR

group cp "Control Plane" violet {
  node api "kube-apiserver" gateway
  node etcd "etcd" database
  node sched "kube-scheduler" gear
  node ctrm "controller-manager" service
  node ccm "cloud-controller-manager" cloud
}

group nodes "Worker Nodes" blue {
  node kubelet "kubelet" service
  node proxy "kube-proxy" router
  node runtime "container runtime" k8s-pod
}

group net "Networking" cyan {
  node cni "CNI (Calico/Cilium)" k8s-service
  node ing "Ingress Controller" k8s-ingress
  node svc "ClusterIP Service" k8s-service
}

group obs "Observability" amber {
  node prom "Prometheus" monitor
  node graf "Grafana" metrics
  node loki "Loki" logs
}

api -> etcd : state
api -> sched : pod queue
api -> ctrm : events
api -> kubelet : pod spec
kubelet -> runtime : start
kubelet -> cni : attach
ing -> svc : route
svc -> runtime : forward
prom -> api : scrape
prom -> kubelet : metrics
graf -> prom : query`,
  },
  {
    templateId: "aws-3tier",
    title: "AWS 3-Tier Web Application",
    description: "Route 53 → CloudFront → WAF → ALB → EC2 → RDS / Cache / DynamoDB / S3.",
    category: "aws",
    tags: ["aws", "web", "3-tier"],
    paramsSchema: [],
    build: () => `title: AWS 3-Tier Web Application
direction: LR

group edge "Edge / DNS" cyan {
  node r53 "Route 53" cloud
  node cf "CloudFront" aws-cloudfront
  node waf "AWS WAF" aws-iam
}

group web "Web Tier" indigo {
  node alb "Application LB" aws-apigateway
  node ec2_web "EC2 Web (ASG)" aws-ec2
}

group app "App Tier" blue {
  node ec2_app "EC2 App (ASG)" aws-ec2
  node lambda "Lambda async" aws-lambda
}

group data "Data Tier" emerald {
  node rds "RDS Multi-AZ" aws-rds
  node cache "ElastiCache" cache
  node ddb "DynamoDB" aws-dynamodb
  node s3 "S3" aws-s3
}

group obs "Observability" rose {
  node cw "CloudWatch" aws-cloudwatch
  node sns "SNS Alerts" aws-sns
}

r53 -> cf : DNS
cf -> waf : edge
waf -> alb : HTTPS
alb -> ec2_web : :443
ec2_web -> ec2_app : REST
ec2_app -> rds : SQL
ec2_app -> cache : KV
ec2_app -> ddb : NoSQL
ec2_app -> s3 : objects
ec2_app -> lambda : async
cw -> ec2_app : metrics
cw -> sns : alarm`,
  },
  {
    templateId: "microservices",
    title: "Microservices with Event Bus",
    description: "Database-per-service · API gateway · Kafka event bus · per-service cache.",
    category: "microservices",
    tags: ["microservices", "kafka", "database-per-service"],
    paramsSchema: [],
    build: () => `title: Microservices Architecture
direction: LR

group client "Clients" cyan {
  node web "Web" browser
  node mobile "Mobile" phone
}

group edge "API Edge" indigo {
  node gw "API Gateway" gateway
  node auth "Auth" lock
}

group services "Services" blue {
  node users "Users" service
  node orders "Orders" service
  node inventory "Inventory" service
  node payments "Payments" service
  node notifs "Notifications" service
}

group bus "Event Bus" violet {
  node kafka "Kafka" kafka
}

group data "Data Stores" emerald {
  node users_db "Users DB" database
  node orders_db "Orders DB" database
  node inv_db "Inventory DB" database
  node pay_db "Payments DB" database
  node cache "Redis" cache
}

web -> gw : HTTPS
mobile -> gw : HTTPS
gw -> auth : verify
gw -> users : route
gw -> orders : route
gw -> inventory : route
gw -> payments : route
users -> users_db : query
orders -> orders_db : write
inventory -> inv_db : query
inventory -> cache : lookup
payments -> pay_db : write
orders -> kafka : OrderPlaced
payments -> kafka : PaymentDone
kafka -> notifs : consume
kafka -> inventory : consume`,
  },
  {
    templateId: "serverless-aws",
    title: "AWS Serverless API",
    description: "API Gateway → Lambda → DynamoDB / S3, with SNS/SQS event flow.",
    category: "serverless",
    tags: ["aws", "serverless", "lambda"],
    paramsSchema: [],
    build: () => `title: AWS Serverless API
direction: LR

group edge "Edge" cyan {
  node cf "CloudFront" aws-cloudfront
  node cognito "Cognito" aws-cognito
}

group api "API" indigo {
  node apigw "API Gateway" aws-apigateway
}

group compute "Compute (Lambda)" rose {
  node l_users "users handler" aws-lambda
  node l_orders "orders handler" aws-lambda
  node l_worker "async worker" aws-lambda
}

group data "Data" emerald {
  node ddb "DynamoDB" aws-dynamodb
  node s3 "S3" aws-s3
}

group events "Events" violet {
  node sqs "SQS queue" aws-sqs
  node sns "SNS topic" aws-sns
}

cf -> apigw : HTTPS
apigw -> cognito : authorize
apigw -> l_users : invoke
apigw -> l_orders : invoke
l_users -> ddb : write
l_orders -> ddb : write
l_orders -> sqs : enqueue
sqs -> l_worker : trigger
l_worker -> s3 : store
l_worker -> sns : notify`,
  },
  {
    templateId: "data-platform",
    title: "Modern Data Platform (Lakehouse)",
    description: "Ingest → Bronze → Silver → Gold lake + serving layer.",
    category: "data-platform",
    tags: ["data", "lakehouse", "etl"],
    paramsSchema: [],
    build: () => `title: Modern Data Platform (Lakehouse)
direction: LR

group ingest "Ingest" cyan {
  node kafka "Kafka" kafka
  node cdc "CDC (Debezium)" service
  node files "File drops (S3)" aws-s3
}

group bronze "Bronze (Raw)" amber {
  node raw "Raw Parquet" database
}

group silver "Silver (Cleaned)" blue {
  node clean "Validated" database
}

group gold "Gold (Curated)" emerald {
  node marts "Data Marts" database
}

group compute "Compute" violet {
  node spark "Spark Jobs" gear
  node dbt "dbt Transforms" service
}

group serve "Serving" rose {
  node warehouse "Snowflake / BigQuery" gcp-bigquery
  node bi "BI Tools" metrics
  node ml "Feature Store" vector
}

kafka -> raw : stream
cdc -> raw : stream
files -> raw : land
spark -> clean : transform
clean -> dbt : model
dbt -> marts : publish
marts -> warehouse : load
warehouse -> bi : query
marts -> ml : features`,
  },
  {
    templateId: "azure-3tier",
    title: "Azure 3-Tier Web Application",
    description: "Front Door → App Gateway → App Service → SQL Database Hyperscale + Redis + Blob.",
    category: "azure",
    tags: ["azure", "web", "3-tier"],
    paramsSchema: [],
    build: () => `title: Azure 3-Tier Web Application
direction: LR

group edge "Edge" cyan {
  node fd "Azure Front Door" cloud
  node waf "WAF" azure-ad
}

group web "Web Tier" indigo {
  node agw "Application Gateway" gateway
  node app "App Service" azure-vm
}

group app "App Tier" blue {
  node func "Azure Functions" azure-functions
  node aks "AKS Cluster" azure-aks
}

group data "Data Tier" emerald {
  node sql "SQL Hyperscale" azure-sql
  node cosmos "Cosmos DB" azure-cosmos
  node redis "Azure Cache" cache
  node blob "Blob Storage" azure-blob
}

group obs "Observability" amber {
  node ai "App Insights" monitor
  node logs "Log Analytics" logs
}

fd -> waf : edge
waf -> agw : HTTPS
agw -> app : route
app -> func : invoke
app -> aks : route
aks -> sql : query
aks -> cosmos : NoSQL
aks -> redis : cache
aks -> blob : objects
ai -> aks : telemetry
ai -> logs : ship`,
  },
  {
    templateId: "gcp-3tier",
    title: "GCP 3-Tier Web Application",
    description: "Cloud DNS → CDN → Armor → LB → GKE → Cloud SQL + Memorystore + GCS.",
    category: "gcp",
    tags: ["gcp", "web", "3-tier"],
    paramsSchema: [],
    build: () => `title: GCP 3-Tier Web Application
direction: LR

group edge "Edge" cyan {
  node dns "Cloud DNS" cloud
  node cdn "Cloud CDN" cdn
  node armor "Cloud Armor" gcp-iam
}

group web "Web Tier" indigo {
  node lb "Global LB" gcp-loadbalancer
  node gke_fe "GKE Frontend" gcp-gke
}

group app "App Tier" blue {
  node gke_app "GKE Workloads" gcp-gke
  node func "Cloud Functions" gcp-functions
  node run "Cloud Run" gcp-cloudrun
}

group data "Data Tier" emerald {
  node sql "Cloud SQL" gcp-cloudsql
  node fire "Firestore" gcp-firestore
  node bq "BigQuery" gcp-bigquery
  node mem "Memorystore" cache
  node gcs "Cloud Storage" gcp-storage
}

group bus "Messaging" violet {
  node ps "Pub/Sub" gcp-pubsub
}

group obs "Observability" amber {
  node ops "Cloud Ops" monitor
  node trace "Cloud Trace" metrics
}

dns -> cdn : DNS
cdn -> armor : edge
armor -> lb : HTTPS
lb -> gke_fe : forward
gke_fe -> gke_app : REST
gke_app -> func : invoke
gke_app -> run : invoke
gke_app -> sql : query
gke_app -> fire : NoSQL
gke_app -> bq : analytics
gke_app -> mem : cache
gke_app -> gcs : objects
gke_app -> ps : publish
ps -> run : trigger
ops -> gke_app : metrics`,
  },
  {
    templateId: "zero-trust",
    title: "Zero-Trust Network Architecture",
    description: "Identity-first security with ZTNA broker, mTLS service mesh, vault, and SIEM.",
    category: "custom",
    tags: ["security", "zero-trust", "service-mesh"],
    paramsSchema: [],
    build: () => `title: Zero-Trust Architecture
direction: LR

group ext "External Users" slate {
  node user "Remote User" user
  node device "Managed Device" phone
}

group ztna "ZTNA Broker" indigo {
  node access "Access Proxy" gateway
  node idp "Identity Provider" auth
  node mfa "MFA / FIDO2" lock
  node posture "Device Posture" gear
}

group mesh "Service Mesh (Istio)" violet {
  node ingress "Ingress Gateway" k8s-ingress
  node sa "Service A (mTLS)" service
  node sb "Service B (mTLS)" service
  node sc "Service C (mTLS)" service
  node sidecar "Envoy Sidecars" router
}

group sec "Secrets & PKI" emerald {
  node vault "HashiCorp Vault" vault
  node ca "Internal CA" key
}

group obs "SIEM / SOC" rose {
  node siem "SIEM" monitor
  node soar "SOAR" service
  node audit "Audit Log" logs
}

user -> mfa : auth
device -> posture : check
mfa -> idp : token
posture -> access : verify
idp -> access : SAML / OIDC
access -> ingress : mTLS
ingress -> sa : route
ingress -> sb : route
sa -> sb : mTLS
sb -> sc : mTLS
sa -> vault : fetch secret
sb -> vault : fetch secret
vault -> ca : sign cert
sidecar -> siem : telemetry
audit -> siem : events
siem -> soar : alert`,
  },
  {
    templateId: "iot-pipeline",
    title: "IoT Telemetry Pipeline",
    description: "Edge devices → IoT Hub → stream processor → time-series DB → real-time dashboard.",
    category: "data-platform",
    tags: ["iot", "streaming", "time-series"],
    paramsSchema: [],
    build: () => `title: IoT Telemetry Pipeline
direction: LR

group edge "Edge Devices" cyan {
  node sensors "Field Sensors" service
  node gateway "Edge Gateway" gateway
}

group ingest "Ingestion" indigo {
  node iothub "IoT Hub / Core" aws-apigateway
  node stream "Kinesis / Kafka" kafka
}

group proc "Stream Processing" violet {
  node flink "Flink / Beam" gear
  node enrich "Enrichment Service" service
}

group store "Storage" emerald {
  node tsdb "TimescaleDB / Influx" database
  node lake "S3 / Data Lake" aws-s3
  node hot "Redis (hot path)" cache
}

group serve "Serving" rose {
  node api "Query API" service
  node ws "WebSocket" router
}

group ui "Dashboards" amber {
  node graf "Grafana" metrics
  node app "Operator UI" browser
  node alert "Alertmanager" aws-sns
}

sensors -> gateway : MQTT
gateway -> iothub : TLS
iothub -> stream : ingest
stream -> flink : consume
flink -> enrich : enrich
enrich -> tsdb : write
enrich -> lake : archive
enrich -> hot : recent
api -> tsdb : query
api -> hot : recent
ws -> api : stream
graf -> api : dashboard
app -> ws : live
flink -> alert : threshold`,
  },
  {
    templateId: "ml-training",
    title: "ML Training & Serving Pipeline",
    description: "Data lake → feature store → distributed training → model registry → inference serving.",
    category: "ai-ml",
    tags: ["ml", "mlops", "training"],
    paramsSchema: [],
    build: () => `title: ML Training & Serving Pipeline
direction: LR

group data "Data" cyan {
  node lake "Data Lake (S3)" aws-s3
  node features "Feature Store (Feast)" vector
  node labels "Labelling Pipeline" service
}

group train "Training" violet {
  node sched "Kubeflow / Argo" gear
  node gpus "GPU Training Cluster" k8s-pod
  node hp "Hyperparam Tuner" service
  node mlflow "MLflow Tracking" monitor
}

group registry "Model Registry" indigo {
  node reg "Model Registry" database
  node ci "Model CI" cicd
}

group serve "Serving" rose {
  node kserve "KServe / Triton" service
  node abtest "A/B Router" gateway
  node cache "Prediction Cache" cache
}

group obs "Observability" amber {
  node monitor "Drift Monitor" monitor
  node feed "Feedback Loop" router
}

group app "Application" emerald {
  node api "Inference API" service
  node ui "Client App" browser
}

lake -> features : compute
labels -> features : labels
features -> gpus : train data
sched -> gpus : orchestrate
sched -> hp : tune
gpus -> mlflow : metrics
mlflow -> reg : log
reg -> ci : promote
ci -> kserve : deploy
ui -> api : request
api -> abtest : route
abtest -> kserve : predict
abtest -> cache : check
kserve -> monitor : telemetry
monitor -> feed : drift
feed -> labels : relabel`,
  },
  {
    templateId: "cqrs-event-sourcing",
    title: "CQRS + Event Sourcing",
    description: "Commands → event store → read-model projections → query API; full audit trail.",
    category: "event-driven",
    tags: ["cqrs", "event-sourcing", "kafka"],
    paramsSchema: [],
    build: () => `title: CQRS + Event Sourcing Architecture
direction: LR

group client "Clients" cyan {
  node web "Web App" browser
  node mobile "Mobile App" phone
}

group write "Write Side (Commands)" indigo {
  node api_w "Command API" gateway
  node cmd "Command Handler" service
  node val "Validator + Aggregate" gear
}

group store "Event Store" violet {
  node es "Event Store DB" database
  node bus "Kafka Topics" kafka
}

group projections "Projections" blue {
  node p_users "User View Projector" service
  node p_orders "Order View Projector" service
  node p_search "Search Indexer" service
}

group read "Read Side (Queries)" emerald {
  node api_r "Query API" gateway
  node v_users "Users View" database
  node v_orders "Orders View" database
  node v_search "Elasticsearch" vector
  node cache "Read Cache" cache
}

group integration "Integration" rose {
  node webhook "Webhook Dispatcher" service
  node external "External Systems" cloud
}

web -> api_w : POST cmd
mobile -> api_w : POST cmd
api_w -> cmd : dispatch
cmd -> val : validate
val -> es : append event
es -> bus : publish
bus -> p_users : consume
bus -> p_orders : consume
bus -> p_search : consume
p_users -> v_users : upsert
p_orders -> v_orders : upsert
p_search -> v_search : index
web -> api_r : GET query
api_r -> cache : check
api_r -> v_users : read
api_r -> v_orders : read
api_r -> v_search : search
bus -> webhook : route
webhook -> external : push`,
  },
  {
    templateId: "ocp-disconnected",
    title: "OpenShift Disconnected (Air-Gapped) Install",
    description: "Production OCP cluster in a network-isolated environment with mirror registry, sync host, and zero internet egress.",
    category: "openshift",
    tags: ["openshift", "disconnected", "airgap", "mirror-registry"],
    paramsSchema: [{ name: "nodeCount", type: "number", default: 6, label: "Total nodes" }],
    build: ({ nodeCount = 6 }) => {
      const n = Math.max(3, Math.min(Number(nodeCount) || 6, 12));
      const workers = Math.max(2, n - 3);
      return `title: OpenShift Disconnected (Air-Gapped) Cluster
direction: LR

group internet "Internet (External)" slate {
  node redhat "Red Hat Registry" cloud
  node operators "Operator Hub" cloud
}

group dmz "DMZ / Sync Zone" amber {
  node sync "Sync Host (oc-mirror)" sync-host
  node mirror "Mirror Registry (Quay)" quay
  node airgap "Air Gap Boundary" airgap
}

group infra "Disconnected Infrastructure" indigo {
  node bastion "Bastion Host" bastion
  node dns "Internal DNS" dns
  node ntp "Internal NTP" ntp
  node dhcp "DHCP / PXE" dhcp
  node firewall "Network Firewall" firewall
}

group lb "Load Balancer" indigo {
  node haproxy "HAProxy + Keepalived" haproxy
  node vip "Virtual IP" gateway
}

group cp "Control Plane (3 masters)" violet {
  node m1 "master-1" k8s-wheel {
    sub m1_etcd "etcd" database
    sub m1_api "kube-apiserver" gateway
    sub m1_sched "scheduler" gear
    sub m1_ctrm "controller-manager" service
  }
  node m2 "master-2" k8s-wheel {
    sub m2_etcd "etcd" database
    sub m2_api "kube-apiserver" gateway
  }
  node m3 "master-3" k8s-wheel {
    sub m3_etcd "etcd" database
    sub m3_api "kube-apiserver" gateway
  }
}

group wn "Workers (${workers})" blue {
${Array.from({ length: workers }, (_, i) =>
  `  node w${i + 1} "worker-${i + 1}" k8s-wheel {
    sub w${i + 1}_kubelet "kubelet" service
    sub w${i + 1}_crio "CRI-O" k8s-pod
    sub w${i + 1}_ovn "OVN-K" router
  }`
).join("\n")}
}

group plat "Platform Services" emerald {
  node router "OCP Router" k8s-ingress
  node oauth "OAuth Server" auth
  node console "Web Console" browser
  node icsp "ImageContentSourcePolicy" config
}

group obs "Observability" amber {
  node prom "Prometheus" prometheus
  node graf "Grafana" grafana
  node loki "Loki + Vector" loki-stack
  node alert "Alertmanager" aws-sns
}

redhat -> sync : oc mirror
operators -> sync : oc mirror
sync ..-> airgap : sneakernet
sync -> mirror : push images
mirror -> bastion : pull
bastion -> haproxy : install
vip -> haproxy : forward
haproxy -> m1 : :6443
haproxy -> m2 : :6443
haproxy -> m3 : :6443
m1 -> m2 : etcd raft
m2 -> m3 : etcd raft
icsp -> mirror : resolve
${Array.from({ length: workers }, (_, i) => `m1 -> w${i + 1} : kubelet`).join("\n")}
${Array.from({ length: Math.min(workers, 3) }, (_, i) => `router -> w${i + 1} : :443`).join("\n")}
prom -> m1 : scrape
prom -> alert : fire
dns -> m1 : A records
dns -> mirror : A record
ntp -> m1 : time sync
firewall -> mirror : allow :5000
firewall -> airgap : deny *`;
    },
  },
  {
    templateId: "k8s-airgapped",
    title: "Kubernetes Air-Gapped Cluster",
    description: "Vendor-neutral K8s in an isolated network: local registry, helm repo, OS mirror, no internet.",
    category: "kubernetes",
    tags: ["kubernetes", "disconnected", "airgap"],
    paramsSchema: [],
    build: () => `title: Kubernetes Air-Gapped Cluster
direction: LR

group ext "External (DMZ only)" slate {
  node upstream "Upstream Registry" cloud
  node sync "Sync Workstation" sync-host
}

group air "Air Gap" amber {
  node boundary "Network Boundary" airgap
}

group mirrors "Local Mirrors" blue {
  node reg "Container Registry (Harbor)" harbor
  node helm "Helm Chart Museum" helm
  node os "OS Package Mirror (Yum/Apt)" mirror-reg
  node npm "NPM Mirror (Verdaccio)" nexus
}

group infra "Infrastructure" indigo {
  node bastion "Bastion" bastion
  node dns "DNS" dns
  node firewall "Firewall" firewall
}

group cp "Control Plane" violet {
  node api "kube-apiserver" gateway
  node etcd "etcd" database
  node sched "scheduler" gear
  node ctrm "controller-manager" service
}

group nodes "Workers" blue {
  node n1 "node-1" k8s-wheel
  node n2 "node-2" k8s-wheel
  node n3 "node-3" k8s-wheel
}

group apps "Workloads" emerald {
  node ingress "Ingress (Traefik)" traefik
  node ops "ArgoCD (GitOps mirror)" argocd
}

group obs "Observability" amber {
  node prom "Prometheus" prometheus
  node graf "Grafana" grafana
}

upstream -> sync : pull
sync ..-> boundary : transfer (USB/Sneakernet)
sync -> reg : push images
sync -> helm : push charts
sync -> os : push RPMs
sync -> npm : push packages
bastion -> api : kubectl
api -> etcd : state
api -> n1 : schedule
api -> n2 : schedule
api -> n3 : schedule
n1 -> reg : pull
n2 -> reg : pull
n3 -> reg : pull
n1 -> os : updates
ops -> reg : deploy
ops -> helm : install
ingress -> n1 : route
ingress -> n2 : route
prom -> api : scrape
graf -> prom : query`,
  },
  {
    templateId: "ci-cd-airgapped",
    title: "Air-Gapped CI/CD Pipeline",
    description: "GitOps pipeline entirely behind firewall: GitLab + Nexus + Vault + Harbor. No external dependencies.",
    category: "custom",
    tags: ["cicd", "disconnected", "airgap", "gitops"],
    paramsSchema: [],
    build: () => `title: Air-Gapped CI/CD Pipeline
direction: LR

group dev "Developers" cyan {
  node user "Engineer" user
  node ide "VS Code (proxy)" browser
}

group scm "Source Control" indigo {
  node gitlab "GitLab CE (self-hosted)" gitlab-fox
  node sonar "SonarQube" service
}

group build "Build Infrastructure" blue {
  node runners "GitLab Runners" cicd
  node nexus "Nexus (artifacts)" nexus
  node harbor "Harbor (containers)" harbor
}

group sec "Secrets / Policy" violet {
  node vault "Vault" vault-hashi
  node opa "OPA Gatekeeper" service
  node tfix "Terraform State (local)" terraform
}

group artifacts "Mirrors" emerald {
  node maven "Maven Mirror" artifactory
  node pypi "PyPI Mirror" python
  node npm "NPM Mirror" nodejs
  node osrpm "OS Mirror" mirror-reg
}

group deploy "Deployment Targets" amber {
  node staging "Staging Cluster" k8s-wheel
  node prod "Production Cluster" k8s-wheel
}

group obs "Observability" rose {
  node logs "Loki" loki-stack
  node metrics "Prometheus" prometheus
  node alerts "Alertmanager" aws-sns
}

user -> ide : code
ide -> gitlab : push
gitlab -> runners : trigger
runners -> sonar : scan
runners -> maven : pull deps
runners -> pypi : pull deps
runners -> npm : pull deps
runners -> nexus : push artifact
runners -> harbor : push image
runners -> vault : fetch creds
runners -> opa : policy check
runners -> staging : deploy
staging -> prod : promote
prod -> logs : ship
prod -> metrics : scrape
metrics -> alerts : fire`,
  },
  {
    templateId: "mirror-registry",
    title: "Disconnected Mirror Registry Infrastructure",
    description: "Standalone mirror infra: DMZ sync host pulls from internet, transfers via approved channel to air-gapped target.",
    category: "custom",
    tags: ["disconnected", "airgap", "registry-mirror", "infrastructure"],
    paramsSchema: [],
    build: () => `title: Disconnected Mirror Registry Infrastructure
direction: LR

group ext "External Internet" slate {
  node quay "Quay.io" cloud
  node dockerhub "Docker Hub" cloud
  node ghcr "GitHub Container Reg" github-oct
  node rh "Red Hat Catalog" cloud
}

group dmz "DMZ (Sync Zone)" amber {
  node fw_ext "External Firewall" firewall
  node sync "Sync Host" sync-host
  node staging "Staging Registry" mirror-reg
  node scanner "Image Scanner (Trivy)" service
}

group transfer "Approved Transfer" amber {
  node airgap "Air Gap" airgap
  node csv "Content Signature Verifier" auth
}

group internal "Internal Network" indigo {
  node fw_int "Internal Firewall" firewall
  node mirror "Production Mirror (Quay)" quay
  node ds_cert "Disconnected Cert Authority" key
}

group consumers "Internal Consumers" emerald {
  node ocp "OCP Cluster" ocp-hat
  node k8s "K8s Cluster" k8s-wheel
  node ci "Internal CI" cicd
}

quay -> fw_ext : pull
dockerhub -> fw_ext : pull
ghcr -> fw_ext : pull
rh -> fw_ext : pull
fw_ext -> sync : allow :443
sync -> staging : oc-mirror push
staging -> scanner : scan
scanner ..-> airgap : sign + transfer
airgap -> csv : verify
csv -> fw_int : authorized push
fw_int -> mirror : ingest
mirror -> ds_cert : issue cert
ocp -> mirror : pull
k8s -> mirror : pull
ci -> mirror : pull`,
  },
  {
    templateId: "ai-ml-rag",
    title: "RAG Application Architecture",
    description: "Retrieval-Augmented Generation pipeline with vector DB and LLM.",
    category: "ai-ml",
    tags: ["ai", "ml", "rag", "llm"],
    paramsSchema: [],
    build: () => `title: RAG Application Architecture
direction: LR

group ingest "Document Ingest" cyan {
  node loader "Loader" service
  node chunker "Chunker" gear
  node embedder "Embedding Model" ai
}

group index "Vector Index" teal {
  node vdb "Vector DB" vector
  node meta "Metadata Store" database
}

group query "Query Path" indigo {
  node user "User" user
  node qembed "Query Embedder" ai
  node retr "Retriever" service
  node rerank "Reranker" gear
}

group gen "Generation" violet {
  node llm "LLM" llm
  node prompt "Prompt Template" docs
}

group app "Application" rose {
  node api "API Gateway" gateway
  node cache "Cache" cache
  node obs "Observability" monitor
}

loader -> chunker : raw text
chunker -> embedder : chunks
embedder -> vdb : vectors
embedder -> meta : doc refs
user -> api : query
api -> cache : check
api -> qembed : embed
qembed -> retr : query vec
retr -> vdb : ANN search
retr -> rerank : candidates
rerank -> prompt : top-k
prompt -> llm : context
llm -> api : answer
api -> obs : trace`,
  },
];

export function listCatalogTemplates(): Array<Omit<DiagramTemplate, "build">> {
  return CATALOG.map(({ build: _build, ...rest }) => rest);
}

export function getCatalogTemplate(id: string): DiagramTemplate | undefined {
  return CATALOG.find((t) => t.templateId === id);
}

export function buildFromCatalog(id: string, params: Record<string, unknown> = {}): { dsl: string; template: DiagramTemplate } | null {
  const t = getCatalogTemplate(id);
  if (!t) return null;
  const merged = { ...Object.fromEntries(t.paramsSchema.map((p) => [p.name, p.default])), ...params };
  return { dsl: t.build(merged), template: t };
}

/* ─── Helper: heuristic catalog detection from a natural-language prompt ─── */
export function detectCatalogFromPrompt(prompt: string): { template: DiagramTemplate; params: Record<string, unknown> } | null {
  const p = prompt.toLowerCase();

  // ── INTENT GUARD ──────────────────────────────────────────────────────────
  // Only build a diagram when the user actually ASKS for one. A bare mention of
  // "openshift"/"aws"/"k8s" inside a QUESTION (e.g. "what is an OpenShift compact
  // cluster?", "openshift cluster requirements") must NOT trigger generation —
  // it should be answered, not drawn. Require an explicit diagram/visual cue,
  // and bail on conceptual questions that lack a creation verb.
  const hasDiagramCue = /\b(diagram|architecture|draw|sketch|render|visuali[sz]e|blueprint|topology|hld|lld|wireframe|schematic)\b/i.test(prompt);
  const hasCreateVerb = /\b(create|build|generate|make|draw|design|render|produce|sketch|visuali[sz]e|show\s+me|give\s+me|map\s+out)\b/i.test(prompt);
  const isConceptualQuestion = /^\s*(what|why|how|when|which|who|is|are|does|do|can|should|could|would|explain|tell\s+me|describe|list|name|compare|difference)\b/i.test(prompt.trim());
  if (!hasDiagramCue) return null;                         // no visual intent at all
  if (isConceptualQuestion && !hasCreateVerb) return null; // a question, not a draw request

  // ─── Disconnected / air-gapped variants FIRST so they win over the regular OCP/K8s match ───
  if (/\b(ocp|openshift)\b/.test(p) && /\b(disconnect(ed)?|air[-\s]?gap(ped)?|offline)\b/.test(p)) {
    const m = p.match(/(\d+)\s*[-\s]*node/);
    const n = m && m[1] ? Math.max(3, Math.min(parseInt(m[1], 10), 12)) : 6;
    const t = getCatalogTemplate("ocp-disconnected");
    if (t) return { template: t, params: { nodeCount: n } };
  }
  if (/\b(kubernetes|k8s)\b/.test(p) && /\b(disconnect(ed)?|air[-\s]?gap(ped)?|offline)\b/.test(p)) {
    const t = getCatalogTemplate("k8s-airgapped");
    if (t) return { template: t, params: {} };
  }
  if (/\b(ci[-/\s]?cd|gitops|pipeline)\b/.test(p) && /\b(disconnect(ed)?|air[-\s]?gap(ped)?|offline)\b/.test(p)) {
    const t = getCatalogTemplate("ci-cd-airgapped");
    if (t) return { template: t, params: {} };
  }
  if (/\b(mirror|registry|harbor|quay)\b/.test(p) && /\b(disconnect(ed)?|air[-\s]?gap(ped)?|offline|standalone)\b/.test(p)) {
    const t = getCatalogTemplate("mirror-registry");
    if (t) return { template: t, params: {} };
  }

  if (/\b(ocp|openshift)\b/.test(p)) {
    const m = p.match(/(\d+)\s*[-\s]*node/);
    const n = m && m[1] ? Math.max(1, Math.min(parseInt(m[1], 10), 12)) : 3;
    const standard = /\bstandard|production|prod\b/.test(p);
    const t = getCatalogTemplate(standard ? "ocp-standard" : "ocp-compact");
    if (t) return { template: t, params: standard ? { workers: n } : { nodeCount: n } };
  }
  if (/\baws\b/.test(p) && /\b(3[-\s]?tier|three[-\s]?tier|web\s+app)\b/.test(p)) {
    const t = getCatalogTemplate("aws-3tier");
    if (t) return { template: t, params: {} };
  }
  if (/\b(kubernetes|k8s)\b/.test(p) && /\b(reference|cluster|architecture)\b/.test(p)) {
    const t = getCatalogTemplate("k8s-reference");
    if (t) return { template: t, params: {} };
  }
  if (/\bmicroservices?\b/.test(p) && /\b(architecture|topology|diagram)\b/.test(p)) {
    const t = getCatalogTemplate("microservices");
    if (t) return { template: t, params: {} };
  }
  if (/\bserverless\b/.test(p)) {
    const t = getCatalogTemplate("serverless-aws");
    if (t) return { template: t, params: {} };
  }
  if (/\b(rag|retrieval[-\s]*augmented)\b/.test(p)) {
    const t = getCatalogTemplate("ai-ml-rag");
    if (t) return { template: t, params: {} };
  }
  if (/\b(lakehouse|data\s+platform|bronze\s+silver\s+gold|etl)\b/.test(p)) {
    const t = getCatalogTemplate("data-platform");
    if (t) return { template: t, params: {} };
  }
  if (/\bazure\b/.test(p) && /\b(3[-\s]?tier|web\s+app|application)\b/.test(p)) {
    const t = getCatalogTemplate("azure-3tier");
    if (t) return { template: t, params: {} };
  }
  if (/\b(gcp|google\s+cloud)\b/.test(p) && /\b(3[-\s]?tier|web\s+app|application)\b/.test(p)) {
    const t = getCatalogTemplate("gcp-3tier");
    if (t) return { template: t, params: {} };
  }
  if (/\b(zero[-\s]?trust|ztna|service\s+mesh\s+security)\b/.test(p)) {
    const t = getCatalogTemplate("zero-trust");
    if (t) return { template: t, params: {} };
  }
  if (/\b(iot|telemetry|sensors?\s+pipeline|edge\s+devices?)\b/.test(p)) {
    const t = getCatalogTemplate("iot-pipeline");
    if (t) return { template: t, params: {} };
  }
  if (/\b(ml\s+(training|pipeline|serving|ops)|mlops|model\s+(training|serving))\b/.test(p)) {
    const t = getCatalogTemplate("ml-training");
    if (t) return { template: t, params: {} };
  }
  if (/\b(cqrs|event[-\s]?sourcing)\b/.test(p)) {
    const t = getCatalogTemplate("cqrs-event-sourcing");
    if (t) return { template: t, params: {} };
  }
  return null;
}

/* ─── Auto-icon resolver: maps tech keywords in a node label → icon name ─── */
const ICON_KEYWORDS: Array<[RegExp, string]> = [
  [/postgres|postgis|pgvector/i, "postgres"],
  [/mongodb?|mongo\b/i, "mongodb"],
  [/mariadb/i, "mariadb"],
  [/mysql/i, "mysql"],
  [/sqlite/i, "sqlite"],
  [/elasticsearch|elastic\b/i, "elasticsearch"],
  [/opensearch/i, "opensearch"],
  [/kafka/i, "kafka-stream"],
  [/rabbitmq|rabbit/i, "rabbitmq"],
  [/nats\b/i, "nats"],
  [/nginx/i, "nginx"],
  [/haproxy/i, "haproxy"],
  [/traefik/i, "traefik"],
  [/envoy/i, "envoy"],
  [/istio/i, "istio"],
  [/linkerd/i, "linkerd"],
  [/prometheus/i, "prometheus"],
  [/grafana/i, "grafana"],
  [/jaeger/i, "jaeger"],
  [/loki/i, "loki-stack"],
  [/tempo/i, "tempo"],
  [/datadog/i, "datadog"],
  [/sentry/i, "sentry"],
  [/vault\b/i, "vault-hashi"],
  [/consul/i, "consul"],
  [/terraform/i, "terraform"],
  [/ansible/i, "ansible"],
  [/jenkins/i, "jenkins-ci"],
  [/argo\s*cd|argocd/i, "argocd"],
  [/\bhelm\b/i, "helm"],
  [/docker/i, "docker-whale"],
  [/podman/i, "podman"],
  [/openshift|ocp\b/i, "ocp-hat"],
  [/kubernetes|k8s\b/i, "k8s-wheel"],
  [/quay/i, "quay"],
  [/harbor/i, "harbor"],
  [/nexus/i, "nexus"],
  [/artifactory/i, "artifactory"],
  [/gitlab/i, "gitlab-fox"],
  [/github/i, "github-oct"],
  [/react\b/i, "react-atom"],
  [/node\.?js/i, "nodejs"],
  [/python|django|flask/i, "python"],
  [/django/i, "django"],
  [/flask/i, "flask-py"],
  [/rails|ruby/i, "rails"],
  [/next\.?js/i, "nextjs"],
  [/angular/i, "angular"],
  [/vue\.?js/i, "vuejs"],
  [/java\b|spring/i, "spring"],
  [/golang|go\s+service/i, "golang"],
  [/rust\b/i, "rustlang"],
  [/snowflake/i, "snowflake"],
  [/databricks/i, "databricks"],
  [/spark/i, "spark"],
  [/airflow/i, "airflow"],
  [/\bdbt\b/i, "dbt"],
  [/kibana/i, "kibana"],
  [/splunk/i, "splunk"],
  [/fluent(d|bit)/i, "fluentd"],
  [/keycloak/i, "keycloak"],
  [/okta/i, "okta"],
  [/auth0/i, "auth0"],
  [/redis/i, "redis"],
  [/cassandra/i, "database"],
  [/dynamodb/i, "aws-dynamodb"],
  [/lambda/i, "aws-lambda"],
  [/rds\b/i, "aws-rds"],
  [/s3\b/i, "aws-s3"],
];

export function resolveIconFromLabel(label: string, currentIcon: string): string {
  // Don't override an explicit icon
  if (currentIcon && currentIcon !== "service" && currentIcon !== "node") return currentIcon;
  for (const [pat, icon] of ICON_KEYWORDS) {
    if (pat.test(label)) return icon;
  }
  return currentIcon || "service";
}

logger.info?.(`Citra storage directory: ${STORAGE_DIR}`);
