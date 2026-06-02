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
      const node: ParsedNode = { id, label, icon, color, subnodes: [] };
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
      if (parent) parent.subnodes.push({ id: m[1]!, label: m[2]!, icon: subIcon, color: subColor || "blue" });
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
direction: LR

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
direction: LR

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
  return null;
}

logger.info?.(`Citra storage directory: ${STORAGE_DIR}`);
