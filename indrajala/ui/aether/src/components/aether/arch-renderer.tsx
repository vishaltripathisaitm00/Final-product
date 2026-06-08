"use client";

/* ───────────────────────────────────────────────────────────────────────────
 * Architecture DSL Renderer (Eraser.io-inspired)
 * ───────────────────────────────────────────────────────────────────────────
 * Compact, predictable DSL → beautifully rendered animated SVG.
 * The LLM only has to emit a short DSL; the client renders a guaranteed-clean
 * diagram with gradients, icons, traffic dots, and groups.
 *
 * DSL example:
 *   title: My Architecture
 *   direction: LR
 *
 *   group frontend "Frontend" cyan {
 *     node ui "Nārada UI" browser :5173
 *     node mobile "Mobile" phone
 *   }
 *
 *   group backend "Backend" indigo {
 *     node api "API Gateway" gateway :8080
 *     node auth "Auth" lock
 *   }
 *
 *   node db "Postgres" database emerald
 *
 *   ui -> api : HTTPS
 *   api -> auth : verify
 *   api -> db : query
 * ─────────────────────────────────────────────────────────────────────────── */

import * as React from "react";

interface ArchSubnode {
  id: string;
  label: string;
  icon: string;
  color: string;
}

interface ArchNode {
  id: string;
  label: string;
  icon: string;
  port?: string;
  color: string;
  groupId?: string;
  subnodes: ArchSubnode[];
}

interface ArchGroup {
  id: string;
  label: string;
  color: string;
  nodeIds: string[];
}

interface ArchEdge {
  from: string;
  to: string;
  label?: string;
  style: "solid" | "dashed" | "bold" | "bidir";
}

interface ArchDoc {
  title: string;
  subtitle?: string;
  direction: "LR" | "TD";
  nodes: Map<string, ArchNode>;
  groups: Map<string, ArchGroup>;
  edges: ArchEdge[];
  meta: Record<string, string>;  // env, region, owner, sla, compliance, version, generated
}

const COLOR_PALETTE: Record<string, { from: string; to: string; border: string }> = {
  slate:   { from: "#94a3b8", to: "#475569", border: "#cbd5e1" },
  cyan:    { from: "#22d3ee", to: "#0891b2", border: "#67e8f9" },
  indigo:  { from: "#818cf8", to: "#4338ca", border: "#a5b4fc" },
  blue:    { from: "#60a5fa", to: "#1d4ed8", border: "#93c5fd" },
  violet:  { from: "#c084fc", to: "#7e22ce", border: "#d8b4fe" },
  emerald: { from: "#34d399", to: "#047857", border: "#6ee7b7" },
  teal:    { from: "#2dd4bf", to: "#0f766e", border: "#5eead4" },
  amber:   { from: "#fbbf24", to: "#d97706", border: "#fcd34d" },
  orange:  { from: "#fb923c", to: "#c2410c", border: "#fdba74" },
  rose:    { from: "#fb7185", to: "#be123c", border: "#fda4af" },
  fuchsia: { from: "#e879f9", to: "#a21caf", border: "#f0abfc" },
  zinc:    { from: "#71717a", to: "#27272a", border: "#a1a1aa" },
};

const COLOR_NAMES = new Set([
  "slate", "cyan", "indigo", "blue", "violet", "emerald",
  "teal", "amber", "orange", "rose", "fuchsia", "zinc",
]);

/* Auto-icon resolver: maps tech keywords in a label → specific vendor icon. */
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
  [/django/i, "django"],
  [/flask/i, "flask-py"],
  [/rails|ruby/i, "rails"],
  [/next\.?js/i, "nextjs"],
  [/angular/i, "angular"],
  [/vue\.?js/i, "vuejs"],
  [/python/i, "python"],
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
];

function resolveIcon(label: string, currentIcon: string): string {
  if (currentIcon && currentIcon !== "service" && currentIcon !== "node") return currentIcon;
  for (const [pat, icon] of ICON_KEYWORDS) {
    if (pat.test(label)) return icon;
  }
  return currentIcon || "service";
}

function parseArch(dsl: string): ArchDoc {
  const doc: ArchDoc = {
    title: "Architecture",
    direction: "LR",
    nodes: new Map(),
    groups: new Map(),
    edges: [],
    meta: {},
  };
  let currentGroupId: string | undefined;
  let currentNodeId: string | undefined;
  const lines = dsl.split("\n");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line === "}" || line === "end") {
      // Closing brace: close the innermost open scope (node before group)
      if (currentNodeId) currentNodeId = undefined;
      else if (currentGroupId) currentGroupId = undefined;
      continue;
    }
    const titleMatch = line.match(/^title\s*:\s*(.+)$/i);
    if (titleMatch) {
      doc.title = titleMatch[1]!.trim();
      continue;
    }
    const dirMatch = line.match(/^direction\s*:\s*(LR|TD|TB)$/i);
    if (dirMatch) {
      doc.direction = dirMatch[1]!.toUpperCase() === "LR" ? "LR" : "TD";
      continue;
    }
    const subtitleMatch = line.match(/^subtitle\s*:\s*(.+)$/i);
    if (subtitleMatch) {
      doc.subtitle = subtitleMatch[1]!.trim();
      continue;
    }
    // meta <key> "<value>"  — env, region, owner, sla, compliance, version
    const metaMatch = line.match(/^meta\s+([\w-]+)\s+"([^"]+)"\s*$/i);
    if (metaMatch) {
      doc.meta[metaMatch[1]!.toLowerCase()] = metaMatch[2]!;
      continue;
    }
    // group <id> "<label>" [<color>] {
    const groupMatch = line.match(/^group\s+([\w-]+)\s+"([^"]+)"(?:\s+(\w+))?\s*\{?\s*$/i);
    if (groupMatch) {
      const id = groupMatch[1]!;
      const label = groupMatch[2]!;
      const color = (groupMatch[3] || "indigo").toLowerCase();
      doc.groups.set(id, { id, label, color, nodeIds: [] });
      currentGroupId = id;
      currentNodeId = undefined;
      continue;
    }
    // node <id> "<label>" [<icon>] [<color>] [<:port>] [{]
    // icon and id may contain dashes (k8s-pod, aws-ec2, my-service)
    const nodeMatch = line.match(/^node\s+([\w-]+)\s+"([^"]+)"((?:\s+[\w-]+)*)\s*(:\d+)?\s*(\{)?\s*$/i);
    if (nodeMatch) {
      const id = nodeMatch[1]!;
      const label = nodeMatch[2]!;
      const tokensRaw = (nodeMatch[3] || "").trim();
      const port = nodeMatch[5];
      const opensBlock = !!nodeMatch[6];
      const tokens = tokensRaw ? tokensRaw.split(/\s+/) : [];
      // Disambiguate: if first token is a color name, treat as color (icon defaults)
      let icon = "service";
      let explicitColor: string | undefined;
      if (tokens.length === 1) {
        const t = tokens[0]!.toLowerCase();
        if (COLOR_NAMES.has(t)) explicitColor = t;
        else icon = t;
      } else if (tokens.length >= 2) {
        icon = tokens[0]!.toLowerCase();
        explicitColor = tokens[1]!.toLowerCase();
      }
      const groupColor = currentGroupId ? doc.groups.get(currentGroupId)?.color : undefined;
      const resolvedIcon = resolveIcon(label, icon);
      const color = explicitColor || groupColor || iconDefaultColor(resolvedIcon);
      const node: ArchNode = { id, label, icon: resolvedIcon, color, subnodes: [], groupId: currentGroupId };
      if (port) node.port = port;
      doc.nodes.set(id, node);
      if (currentGroupId) doc.groups.get(currentGroupId)!.nodeIds.push(id);
      currentNodeId = opensBlock ? id : undefined;
      continue;
    }
    // sub <id> "<label>" [<icon>] [<color>] — only valid inside a node block
    const subMatch = line.match(/^sub\s+([\w-]+)\s+"([^"]+)"((?:\s+[\w-]+)*)\s*$/i);
    if (subMatch && currentNodeId) {
      const subId = subMatch[1]!;
      const subLabel = subMatch[2]!;
      const subTokens = (subMatch[3] || "").trim().split(/\s+/).filter(Boolean);
      let subIcon = "service";
      let subExplicitColor: string | undefined;
      if (subTokens.length === 1) {
        const t = subTokens[0]!.toLowerCase();
        if (COLOR_NAMES.has(t)) subExplicitColor = t;
        else subIcon = t;
      } else if (subTokens.length >= 2) {
        subIcon = subTokens[0]!.toLowerCase();
        subExplicitColor = subTokens[1]!.toLowerCase();
      }
      const parent = doc.nodes.get(currentNodeId);
      if (parent) {
        const resolvedSubIcon = resolveIcon(subLabel, subIcon);
        const subColor = subExplicitColor || iconDefaultColor(resolvedSubIcon);
        parent.subnodes.push({ id: subId, label: subLabel, icon: resolvedSubIcon, color: subColor });
      }
      continue;
    }
    // edge: <src> (==>|<->|<-->|-->|->|..->|.->) <dst> [: label]
    //   ->/-->   solid (default sync flow)
    //   ==>/=>   bold  (high-volume / critical flow)
    //   ..>/->/. dashed (async / event-driven)
    //   <->/<--> bidirectional
    const edgeMatch = line.match(/^([\w-]+)\s*(<-->|<->|==>|=>|-->|->|\.\.->|\.->)\s*([\w-]+)(?:\s*:\s*(.+))?$/);
    if (edgeMatch) {
      const from = edgeMatch[1]!;
      const arrow = edgeMatch[2]!;
      const to = edgeMatch[3]!;
      const label = edgeMatch[4]?.trim();
      const style: ArchEdge["style"] =
        arrow.startsWith("<") ? "bidir" :
        arrow.includes("=") ? "bold" :
        arrow.includes(".") ? "dashed" :
        "solid";
      const edge: ArchEdge = { from, to, style };
      if (label) edge.label = label;
      doc.edges.push(edge);
      continue;
    }
  }
  return doc;
}

function iconDefaultColor(icon: string): string {
  const m: Record<string, string> = {
    gateway: "indigo", api: "indigo", router: "indigo",
    auth: "rose", lock: "rose",
    server: "blue", service: "blue", app: "blue", worker: "blue",
    database: "emerald", db: "emerald", sql: "emerald",
    cache: "amber", redis: "amber",
    queue: "violet", kafka: "violet", mq: "violet",
    brain: "violet", llm: "violet", ai: "violet",
    vector: "teal", chroma: "teal", embeddings: "teal",
    browser: "cyan", ui: "cyan", frontend: "cyan", web: "cyan",
    mobile: "cyan", phone: "cyan",
    speaker: "amber", tts: "amber", voice: "amber",
    book: "emerald", kb: "emerald", knowledge: "emerald", docs: "emerald",
    atom: "fuchsia", quantum: "fuchsia", analytics: "fuchsia",
    user: "slate", client: "slate", person: "slate",
    cloud: "slate",
    vault: "zinc", secret: "zinc", key: "zinc",
    gear: "orange", config: "orange", k8s: "orange", kube: "orange",
    /* AWS → orange theme, GCP/Azure → blue theme, K8s → blue */
    "aws-ec2": "orange", "aws-lambda": "orange", "aws-rds": "indigo", "aws-s3": "emerald",
    "aws-dynamodb": "indigo", "aws-sqs": "rose", "aws-sns": "rose", "aws-apigateway": "rose",
    "aws-cloudfront": "rose", "aws-cognito": "rose", "aws-eks": "orange", "aws-ecs": "orange",
    "aws-cloudwatch": "rose", "aws-iam": "rose",
    "gcp-gke": "blue", "gcp-gce": "blue", "gcp-cloudrun": "blue", "gcp-functions": "blue",
    "gcp-cloudsql": "blue", "gcp-firestore": "amber", "gcp-bigquery": "blue",
    "gcp-storage": "blue", "gcp-pubsub": "blue", "gcp-loadbalancer": "blue", "gcp-iam": "blue",
    "azure-vm": "blue", "azure-functions": "blue", "azure-aks": "blue", "azure-sql": "blue",
    "azure-cosmos": "blue", "azure-storage": "blue", "azure-blob": "blue", "azure-ad": "blue",
    "k8s-pod": "blue", "k8s-service": "blue", "k8s-ingress": "blue", "k8s-deployment": "blue",
    cdn: "cyan", loadbalancer: "indigo", cicd: "emerald", monitor: "amber",
    metrics: "amber", logs: "emerald",
    /* vendor icons */
    postgres: "blue", mongodb: "emerald", mysql: "blue", mariadb: "blue", sqlite: "blue",
    elasticsearch: "amber", opensearch: "blue", "kafka-stream": "zinc", rabbitmq: "orange",
    nats: "cyan", nginx: "emerald", haproxy: "blue", traefik: "cyan", envoy: "rose",
    istio: "indigo", linkerd: "teal", prometheus: "orange", grafana: "amber", jaeger: "blue",
    "loki-stack": "amber", tempo: "blue", datadog: "violet", sentry: "violet",
    "vault-hashi": "zinc", consul: "rose", terraform: "violet", ansible: "rose",
    "jenkins-ci": "rose", argocd: "orange", helm: "indigo", "docker-whale": "cyan", podman: "violet",
    "k8s-wheel": "blue", "ocp-hat": "rose", quay: "zinc", harbor: "emerald", nexus: "teal",
    artifactory: "emerald", "gitlab-fox": "orange", "github-oct": "zinc",
    "react-atom": "cyan", nodejs: "emerald", python: "amber", java: "blue", golang: "cyan",
    rustlang: "zinc", spring: "emerald", django: "emerald", "flask-py": "zinc", rails: "rose",
    nextjs: "zinc", angular: "rose", vuejs: "emerald",
    snowflake: "cyan", databricks: "rose", spark: "orange", airflow: "blue", dbt: "orange",
    kibana: "fuchsia", splunk: "amber", fluentd: "blue",
    keycloak: "blue", okta: "blue", "auth0": "orange",
    "mirror-reg": "blue", bastion: "slate", firewall: "rose", dmz: "amber", airgap: "zinc",
    ntp: "slate", dhcp: "indigo", dns: "cyan", pxe: "indigo", "sync-host": "emerald",
  };
  return m[icon] || "blue";
}

function renderIcon(icon: string): string {
  const map: Record<string, string> = {
    browser: `<rect x="-12" y="-10" width="24" height="20" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="-4" x2="12" y2="-4" stroke="#fff" stroke-width="1.5"/><circle cx="-8" cy="-7" r="1" fill="#fff"/><circle cx="-5" cy="-7" r="1" fill="#fff"/>`,
    server: `<rect x="-10" y="-12" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="-4" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="4" width="20" height="6" rx="1" fill="#fff"/>`,
    service: `<rect x="-10" y="-12" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="-4" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="4" width="20" height="6" rx="1" fill="#fff"/>`,
    app: `<rect x="-10" y="-12" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="-4" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="4" width="20" height="6" rx="1" fill="#fff"/>`,
    worker: `<polygon points="0,-12 4,-9 8,-10 10,-6 12,-4 10,0 12,4 10,6 8,10 4,9 0,12 -4,9 -8,10 -10,6 -12,4 -10,0 -12,-4 -10,-6 -8,-10 -4,-9" fill="#fff"/><circle cx="0" cy="0" r="3" fill="#0a0d14"/>`,
    gateway: `<polygon points="-12,-6 -6,-12 6,-12 12,-6 12,6 6,12 -6,12 -12,6" fill="#fff"/><circle cx="0" cy="0" r="4" fill="#4338ca"/>`,
    api: `<polygon points="-12,-6 -6,-12 6,-12 12,-6 12,6 6,12 -6,12 -12,6" fill="#fff"/><circle cx="0" cy="0" r="4" fill="#4338ca"/>`,
    router: `<polygon points="-12,-6 -6,-12 6,-12 12,-6 12,6 6,12 -6,12 -12,6" fill="#fff"/><circle cx="0" cy="0" r="4" fill="#4338ca"/>`,
    auth: `<rect x="-8" y="-2" width="16" height="14" rx="2" fill="#fff"/><path d="M-5,-2 v-6 a5,5 0 0,1 10,0 v6" stroke="#fbbf24" stroke-width="2" fill="none"/>`,
    lock: `<rect x="-8" y="-2" width="16" height="14" rx="2" fill="#fff"/><path d="M-5,-2 v-6 a5,5 0 0,1 10,0 v6" stroke="#fbbf24" stroke-width="2" fill="none"/>`,
    database: `<ellipse cx="0" cy="-10" rx="12" ry="3.5" fill="#fff"/><path d="M -12,-10 L -12,10 a12,3.5 0 0,0 24,0 L 12,-10" fill="#fff" opacity="0.85"/><ellipse cx="0" cy="-3" rx="12" ry="3.5" fill="none" stroke="#0a0d14" stroke-width="1" opacity="0.4"/><ellipse cx="0" cy="4" rx="12" ry="3.5" fill="none" stroke="#0a0d14" stroke-width="1" opacity="0.4"/>`,
    db: `<ellipse cx="0" cy="-10" rx="12" ry="3.5" fill="#fff"/><path d="M -12,-10 L -12,10 a12,3.5 0 0,0 24,0 L 12,-10" fill="#fff" opacity="0.85"/>`,
    sql: `<ellipse cx="0" cy="-10" rx="12" ry="3.5" fill="#fff"/><path d="M -12,-10 L -12,10 a12,3.5 0 0,0 24,0 L 12,-10" fill="#fff" opacity="0.85"/>`,
    /* (postgres + mysql moved to vendor-icon section below for brand-accurate rendering) */
    cache: `<path d="M-6,-12 L4,-2 L-2,-2 L6,12 L-4,2 L2,2 Z" fill="#fff"/>`,
    redis: `<path d="M-6,-12 L4,-2 L-2,-2 L6,12 L-4,2 L2,2 Z" fill="#fff"/>`,
    queue: `<rect x="-12" y="-6" width="6" height="12" fill="#fff"/><rect x="-3" y="-6" width="6" height="12" fill="#fff"/><rect x="6" y="-6" width="6" height="12" fill="#fff"/>`,
    kafka: `<rect x="-12" y="-6" width="6" height="12" fill="#fff"/><rect x="-3" y="-6" width="6" height="12" fill="#fff"/><rect x="6" y="-6" width="6" height="12" fill="#fff"/>`,
    mq: `<rect x="-12" y="-6" width="6" height="12" fill="#fff"/><rect x="-3" y="-6" width="6" height="12" fill="#fff"/><rect x="6" y="-6" width="6" height="12" fill="#fff"/>`,
    brain: `<circle cx="-6" cy="0" r="8" fill="#fff"/><circle cx="6" cy="0" r="8" fill="#fff"/><path d="M-10,-3 Q-6,-10 0,-7 Q6,-10 10,-3" stroke="#7e22ce" stroke-width="1.5" fill="none"/>`,
    llm: `<circle cx="-6" cy="0" r="8" fill="#fff"/><circle cx="6" cy="0" r="8" fill="#fff"/><path d="M-10,-3 Q-6,-10 0,-7 Q6,-10 10,-3" stroke="#7e22ce" stroke-width="1.5" fill="none"/>`,
    ai: `<circle cx="-6" cy="0" r="8" fill="#fff"/><circle cx="6" cy="0" r="8" fill="#fff"/><path d="M-10,-3 Q-6,-10 0,-7 Q6,-10 10,-3" stroke="#7e22ce" stroke-width="1.5" fill="none"/>`,
    vector: `<circle cx="-6" cy="-6" r="1.6" fill="#fff"/><circle cx="0" cy="-6" r="1.6" fill="#fff"/><circle cx="6" cy="-6" r="1.6" fill="#fff"/><circle cx="-6" cy="0" r="1.6" fill="#fff"/><circle cx="0" cy="0" r="2.2" fill="#fff"/><circle cx="6" cy="0" r="1.6" fill="#fff"/><circle cx="-6" cy="6" r="1.6" fill="#fff"/><circle cx="0" cy="6" r="1.6" fill="#fff"/><circle cx="6" cy="6" r="1.6" fill="#fff"/>`,
    chroma: `<circle cx="-6" cy="-6" r="1.6" fill="#fff"/><circle cx="0" cy="-6" r="1.6" fill="#fff"/><circle cx="6" cy="-6" r="1.6" fill="#fff"/><circle cx="-6" cy="0" r="1.6" fill="#fff"/><circle cx="0" cy="0" r="2.2" fill="#fff"/><circle cx="6" cy="0" r="1.6" fill="#fff"/><circle cx="-6" cy="6" r="1.6" fill="#fff"/><circle cx="0" cy="6" r="1.6" fill="#fff"/><circle cx="6" cy="6" r="1.6" fill="#fff"/>`,
    embeddings: `<circle cx="-6" cy="-6" r="1.6" fill="#fff"/><circle cx="0" cy="-6" r="1.6" fill="#fff"/><circle cx="6" cy="-6" r="1.6" fill="#fff"/><circle cx="-6" cy="0" r="1.6" fill="#fff"/><circle cx="0" cy="0" r="2.2" fill="#fff"/><circle cx="6" cy="0" r="1.6" fill="#fff"/><circle cx="-6" cy="6" r="1.6" fill="#fff"/><circle cx="0" cy="6" r="1.6" fill="#fff"/><circle cx="6" cy="6" r="1.6" fill="#fff"/>`,
    ui: `<rect x="-12" y="-10" width="24" height="20" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="-4" x2="12" y2="-4" stroke="#fff" stroke-width="1.5"/><circle cx="-8" cy="-7" r="1" fill="#fff"/>`,
    frontend: `<rect x="-12" y="-10" width="24" height="20" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="-4" x2="12" y2="-4" stroke="#fff" stroke-width="1.5"/>`,
    web: `<rect x="-12" y="-10" width="24" height="20" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="-4" x2="12" y2="-4" stroke="#fff" stroke-width="1.5"/>`,
    mobile: `<rect x="-7" y="-12" width="14" height="22" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="0" cy="7" r="1" fill="#fff"/>`,
    phone: `<rect x="-7" y="-12" width="14" height="22" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="0" cy="7" r="1" fill="#fff"/>`,
    speaker: `<path d="M-8,-4 L-4,-4 L2,-10 L2,10 L-4,4 L-8,4 Z" fill="#fff"/><path d="M4,-6 a8,8 0 0,1 0,12" stroke="#fff" stroke-width="1.5" fill="none"/>`,
    tts: `<path d="M-8,-4 L-4,-4 L2,-10 L2,10 L-4,4 L-8,4 Z" fill="#fff"/><path d="M4,-6 a8,8 0 0,1 0,12" stroke="#fff" stroke-width="1.5" fill="none"/>`,
    voice: `<path d="M-8,-4 L-4,-4 L2,-10 L2,10 L-4,4 L-8,4 Z" fill="#fff"/><path d="M4,-6 a8,8 0 0,1 0,12" stroke="#fff" stroke-width="1.5" fill="none"/>`,
    book: `<rect x="-10" y="-10" width="20" height="18" rx="1" fill="#fff"/><line x1="-7" y1="-5" x2="7" y2="-5" stroke="#0a0d14" stroke-width="1"/><line x1="-7" y1="-1" x2="7" y2="-1" stroke="#0a0d14" stroke-width="1"/>`,
    kb: `<rect x="-10" y="-10" width="20" height="18" rx="1" fill="#fff"/><line x1="-7" y1="-5" x2="7" y2="-5" stroke="#0a0d14" stroke-width="1"/><line x1="-7" y1="-1" x2="7" y2="-1" stroke="#0a0d14" stroke-width="1"/>`,
    knowledge: `<rect x="-10" y="-10" width="20" height="18" rx="1" fill="#fff"/><line x1="-7" y1="-5" x2="7" y2="-5" stroke="#0a0d14" stroke-width="1"/>`,
    docs: `<rect x="-10" y="-10" width="20" height="18" rx="1" fill="#fff"/><line x1="-7" y1="-5" x2="7" y2="-5" stroke="#0a0d14" stroke-width="1"/>`,
    atom: `<circle cx="0" cy="0" r="3" fill="#fff"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5" transform="rotate(60)"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5" transform="rotate(-60)"/>`,
    quantum: `<circle cx="0" cy="0" r="3" fill="#fff"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5" transform="rotate(60)"/>`,
    analytics: `<rect x="-10" y="2" width="4" height="8" fill="#fff"/><rect x="-3" y="-3" width="4" height="13" fill="#fff"/><rect x="4" y="-8" width="4" height="18" fill="#fff"/>`,
    user: `<circle cx="0" cy="-5" r="5" fill="#fff"/><path d="M-9,11 a9,9 0 0,1 18,0 Z" fill="#fff"/>`,
    client: `<circle cx="0" cy="-5" r="5" fill="#fff"/><path d="M-9,11 a9,9 0 0,1 18,0 Z" fill="#fff"/>`,
    person: `<circle cx="0" cy="-5" r="5" fill="#fff"/><path d="M-9,11 a9,9 0 0,1 18,0 Z" fill="#fff"/>`,
    cloud: `<path d="M-14,4 a8,8 0 0,1 8,-8 a10,10 0 0,1 18,2 a6,6 0 0,1 2,12 h-26 a4,4 0 0,1 -2,-6 Z" fill="#fff"/>`,
    vault: `<rect x="-9" y="-9" width="18" height="18" rx="2" fill="#fff"/><circle cx="0" cy="0" r="5" fill="none" stroke="#0a0d14" stroke-width="1.5"/>`,
    secret: `<rect x="-9" y="-9" width="18" height="18" rx="2" fill="#fff"/><circle cx="0" cy="0" r="5" fill="none" stroke="#0a0d14" stroke-width="1.5"/>`,
    key: `<circle cx="-4" cy="0" r="5" fill="none" stroke="#fff" stroke-width="2"/><line x1="1" y1="0" x2="10" y2="0" stroke="#fff" stroke-width="2"/><line x1="8" y1="0" x2="8" y2="4" stroke="#fff" stroke-width="2"/>`,
    gear: `<polygon points="0,-12 3,-9 7,-10 9,-6 11,-4 9,0 11,4 9,6 7,10 3,9 0,12 -3,9 -7,10 -9,6 -11,4 -9,0 -11,-4 -9,-6 -7,-10 -3,-9" fill="#fff"/><circle cx="0" cy="0" r="3" fill="#0a0d14"/>`,
    config: `<polygon points="0,-12 3,-9 7,-10 9,-6 11,-4 9,0 11,4 9,6 7,10 3,9 0,12 -3,9 -7,10 -9,6 -11,4 -9,0 -11,-4 -9,-6 -7,-10 -3,-9" fill="#fff"/>`,
    k8s: `<polygon points="0,-12 11,-4 8,8 -8,8 -11,-4" fill="#fff"/>`,
    kube: `<polygon points="0,-12 11,-4 8,8 -8,8 -11,-4" fill="#fff"/>`,
    /* ─── AWS service icons (orange cube base) ─── */
    "aws-ec2":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff9900"/><rect x="-8" y="-8" width="16" height="16" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M-4,-4 L4,-4 L4,4 L-4,4 Z M-2,-2 L2,-2 L2,2 L-2,2 Z" fill="#fff"/>`,
    "aws-lambda":      `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff9900"/><path d="M-7,-7 L-2,-7 L4,7 L1,7 L-1,3 L-4,3 L-5,7 L-8,7 Z" fill="#fff"/>`,
    "aws-rds":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#3b48cc"/><ellipse cx="0" cy="-5" rx="8" ry="2.5" fill="#fff"/><path d="M -8,-5 L -8,5 a8,2.5 0 0,0 16,0 L 8,-5" fill="#fff" opacity="0.95"/>`,
    "aws-s3":          `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#569a31"/><path d="M-7,-6 L7,-6 L5,7 L-5,7 Z" fill="#fff"/><ellipse cx="0" cy="-6" rx="7" ry="1.5" fill="#fff"/>`,
    "aws-dynamodb":    `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#3b48cc"/><rect x="-7" y="-6" width="14" height="3" fill="#fff"/><rect x="-7" y="-1" width="14" height="3" fill="#fff"/><rect x="-7" y="4" width="14" height="3" fill="#fff"/>`,
    "aws-sqs":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff4f8b"/><rect x="-8" y="-4" width="4" height="8" fill="#fff"/><rect x="-2" y="-4" width="4" height="8" fill="#fff"/><rect x="4" y="-4" width="4" height="8" fill="#fff"/>`,
    "aws-sns":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff4f8b"/><circle cx="0" cy="0" r="3" fill="#fff"/><path d="M-7,-7 L-3,-3 M7,-7 L3,-3 M-7,7 L-3,3 M7,7 L3,3" stroke="#fff" stroke-width="1.5"/>`,
    "aws-apigateway":  `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff4f8b"/><circle cx="-5" cy="0" r="2" fill="#fff"/><circle cx="5" cy="0" r="2" fill="#fff"/><circle cx="0" cy="-5" r="2" fill="#fff"/><circle cx="0" cy="5" r="2" fill="#fff"/><line x1="-5" y1="0" x2="5" y2="0" stroke="#fff" stroke-width="1"/><line x1="0" y1="-5" x2="0" y2="5" stroke="#fff" stroke-width="1"/>`,
    "aws-cloudfront":  `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff4f8b"/><circle cx="0" cy="0" r="7" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-7" y1="0" x2="7" y2="0" stroke="#fff" stroke-width="1.2"/><path d="M0,-7 Q-4,0 0,7 Q4,0 0,-7 Z" fill="none" stroke="#fff" stroke-width="1.2"/>`,
    "aws-cognito":     `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#dd344c"/><circle cx="0" cy="-3" r="3.5" fill="#fff"/><path d="M-6,8 a6,6 0 0,1 12,0 Z" fill="#fff"/>`,
    "aws-eks":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff9900"/><polygon points="0,-7 6,-2 4,5 -4,5 -6,-2" fill="#fff"/>`,
    "aws-ecs":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff9900"/><rect x="-8" y="-6" width="6" height="6" fill="#fff"/><rect x="2" y="-6" width="6" height="6" fill="#fff"/><rect x="-8" y="2" width="6" height="6" fill="#fff"/><rect x="2" y="2" width="6" height="6" fill="#fff"/>`,
    "aws-cloudwatch":  `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ff4f8b"/><polyline points="-7,4 -3,0 0,3 4,-2 7,1" fill="none" stroke="#fff" stroke-width="1.5"/>`,
    "aws-iam":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#dd344c"/><circle cx="0" cy="-3" r="3.5" fill="#fff"/><path d="M-7,8 L-3,3 L3,3 L7,8 Z" fill="#fff"/>`,
    /* ─── GCP service icons (blue/multi-color) ─── */
    "gcp-gke":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><polygon points="0,-8 7,-3 5,6 -5,6 -7,-3" fill="#fff"/>`,
    "gcp-gce":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><rect x="-8" y="-6" width="16" height="4" rx="0.5" fill="#fff"/><rect x="-8" y="-1" width="16" height="3" rx="0.5" fill="#fff"/><rect x="-8" y="3" width="16" height="3" rx="0.5" fill="#fff"/>`,
    "gcp-cloudrun":    `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><circle cx="0" cy="0" r="6" fill="none" stroke="#fff" stroke-width="2"/><path d="M-3,-3 L4,0 L-3,3 Z" fill="#fff"/>`,
    "gcp-functions":   `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-weight="700" font-size="13" fill="#fff">ƒ</text>`,
    "gcp-cloudsql":    `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><ellipse cx="0" cy="-5" rx="8" ry="2.5" fill="#fff"/><path d="M -8,-5 L -8,5 a8,2.5 0 0,0 16,0 L 8,-5" fill="#fff" opacity="0.95"/>`,
    "gcp-firestore":   `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#ffa000"/><path d="M-7,5 L0,-8 L7,5 Z" fill="#fff"/><path d="M-3,-1 L0,-8 L3,-1 Z" fill="#ffa000"/>`,
    "gcp-bigquery":    `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><circle cx="-2" cy="-2" r="5" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="2" y1="2" x2="6" y2="6" stroke="#fff" stroke-width="2"/>`,
    "gcp-storage":     `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><rect x="-7" y="-5" width="14" height="10" rx="1" fill="#fff"/><rect x="-7" y="-3" width="14" height="1" fill="#4285f4"/><rect x="-7" y="0" width="14" height="1" fill="#4285f4"/><rect x="-7" y="3" width="14" height="1" fill="#4285f4"/>`,
    "gcp-pubsub":      `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><circle cx="0" cy="0" r="2.5" fill="#fff"/><circle cx="0" cy="0" r="5" fill="none" stroke="#fff" stroke-width="1"/><circle cx="0" cy="0" r="8" fill="none" stroke="#fff" stroke-width="1" opacity="0.6"/>`,
    "gcp-loadbalancer":`<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><path d="M0,-7 L-7,7 L7,7 Z" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-3" y1="3" x2="3" y2="3" stroke="#fff" stroke-width="1.5"/>`,
    "gcp-iam":         `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#4285f4"/><circle cx="0" cy="-3" r="3.5" fill="#fff"/><path d="M-7,8 L-3,3 L3,3 L7,8 Z" fill="#fff"/>`,
    /* ─── Azure service icons (blue) ─── */
    "azure-vm":        `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><rect x="-7" y="-5" width="14" height="10" rx="1" fill="none" stroke="#fff" stroke-width="1.5"/><rect x="-5" y="-3" width="3" height="3" fill="#fff"/><rect x="-1" y="-3" width="3" height="3" fill="#fff"/><rect x="3" y="-3" width="3" height="3" fill="#fff"/>`,
    "azure-functions": `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><path d="M-6,-7 L-1,-7 L4,7 L0,7 L-2,2 L-4,2 L-5,7 L-9,7 Z" fill="#fff"/>`,
    "azure-aks":       `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><polygon points="0,-8 7,-3 5,6 -5,6 -7,-3" fill="#fff"/>`,
    "azure-sql":       `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><ellipse cx="0" cy="-5" rx="8" ry="2.5" fill="#fff"/><path d="M -8,-5 L -8,5 a8,2.5 0 0,0 16,0 L 8,-5" fill="#fff" opacity="0.95"/>`,
    "azure-cosmos":    `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><circle cx="0" cy="0" r="7" fill="none" stroke="#fff" stroke-width="1.5"/><ellipse cx="0" cy="0" rx="7" ry="3" fill="none" stroke="#fff" stroke-width="1"/><line x1="-7" y1="0" x2="7" y2="0" stroke="#fff" stroke-width="1"/>`,
    "azure-storage":   `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><path d="M-7,-5 L7,-5 L5,7 L-5,7 Z" fill="#fff"/><ellipse cx="0" cy="-5" rx="7" ry="1.5" fill="#fff"/>`,
    "azure-blob":      `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><path d="M-7,-5 L7,-5 L5,7 L-5,7 Z" fill="#fff"/>`,
    "azure-ad":        `<rect x="-11" y="-11" width="22" height="22" rx="2" fill="#0078d4"/><circle cx="0" cy="-3" r="3.5" fill="#fff"/><path d="M-7,8 L-3,3 L3,3 L7,8 Z" fill="#fff"/>`,
    /* ─── Kubernetes ─── */
    "k8s-pod":         `<polygon points="0,-12 11,-4 8,8 -8,8 -11,-4" fill="#326ce5"/><text x="0" y="3" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="8" font-weight="700">pod</text>`,
    "k8s-service":     `<polygon points="0,-12 11,-4 8,8 -8,8 -11,-4" fill="#326ce5"/><text x="0" y="3" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="8" font-weight="700">svc</text>`,
    "k8s-ingress":     `<polygon points="0,-12 11,-4 8,8 -8,8 -11,-4" fill="#326ce5"/><text x="0" y="3" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="7" font-weight="700">ing</text>`,
    "k8s-deployment":  `<polygon points="0,-12 11,-4 8,8 -8,8 -11,-4" fill="#326ce5"/><text x="0" y="3" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="7" font-weight="700">dep</text>`,
    /* ─── Vendor-neutral additions ─── */
    cdn:               `<circle cx="0" cy="0" r="9" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M-9,0 a9,4 0 0,1 18,0 a9,4 0 0,1 -18,0" fill="none" stroke="#fff" stroke-width="1.2"/><line x1="0" y1="-9" x2="0" y2="9" stroke="#fff" stroke-width="1.2"/>`,
    loadbalancer:      `<path d="M0,-10 L-10,8 L10,8 Z" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-5" y1="2" x2="5" y2="2" stroke="#fff" stroke-width="1.5"/>`,
    cicd:              `<circle cx="0" cy="0" r="8" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M-3,-4 L4,0 L-3,4 Z" fill="#fff"/><circle cx="0" cy="0" r="2" fill="#0a0d14"/>`,
    monitor:           `<rect x="-10" y="-8" width="20" height="14" rx="1" fill="none" stroke="#fff" stroke-width="1.5"/><polyline points="-7,2 -3,-2 0,1 4,-4 7,-1" fill="none" stroke="#fff" stroke-width="1.2"/>`,
    metrics:           `<rect x="-10" y="2" width="4" height="8" fill="#fff"/><rect x="-3" y="-3" width="4" height="13" fill="#fff"/><rect x="4" y="-8" width="4" height="18" fill="#fff"/>`,
    logs:              `<rect x="-10" y="-10" width="20" height="18" rx="1" fill="#fff"/><line x1="-7" y1="-5" x2="7" y2="-5" stroke="#0a0d14" stroke-width="1"/><line x1="-7" y1="-1" x2="3" y2="-1" stroke="#0a0d14" stroke-width="1"/><line x1="-7" y1="3" x2="5" y2="3" stroke="#0a0d14" stroke-width="1"/>`,
    /* ─── Specific vendor icons (brand-recognizable shapes) ─── */
    postgres:     `<circle cx="0" cy="0" r="11" fill="#336791"/><ellipse cx="0" cy="2" rx="6" ry="5" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M-6,-2 Q-4,-8 0,-6" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M6,-2 Q4,-8 0,-6" fill="none" stroke="#fff" stroke-width="1.3"/><circle cx="-3" cy="0" r="1.2" fill="#fff"/>`,
    mongodb:      `<path d="M0,-12 C-4,-6 -5,0 -2,8 L0,12 L2,8 C5,0 4,-6 0,-12 Z" fill="#13aa52"/><line x1="0" y1="-6" x2="0" y2="10" stroke="#fff" stroke-width="1.2"/>`,
    mysql:        `<path d="M-10,-2 Q-6,-10 0,-9 Q6,-10 10,-2 Q12,4 8,9 Q4,11 0,9 Q-4,11 -8,9 Q-12,4 -10,-2 Z" fill="#00758f"/><circle cx="-3" cy="-2" r="2" fill="#fff"/>`,
    mariadb:      `<path d="M-10,4 Q-8,-8 0,-9 Q10,-10 11,2 Q9,8 4,10 Q-4,11 -10,4 Z" fill="#003545"/><circle cx="-3" cy="-2" r="2" fill="#fff"/><circle cx="6" cy="0" r="1.2" fill="#fff"/>`,
    sqlite:       `<rect x="-11" y="-9" width="22" height="18" rx="2" fill="#003b57"/><text x="0" y="3" text-anchor="middle" font-family="ui-monospace" font-size="8" font-weight="700" fill="#fff">SQL</text>`,
    elasticsearch:`<polygon points="0,-11 9,-3 9,3 0,11 -9,3 -9,-3" fill="#fed10a"/><polygon points="0,-7 7,-2 7,2 0,7 -7,2 -7,-2" fill="#005571"/><text x="0" y="3" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#fff">E</text>`,
    opensearch:   `<polygon points="0,-11 9,-3 9,3 0,11 -9,3 -9,-3" fill="#005eb8"/><text x="0" y="3" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#fff">OS</text>`,
    "kafka-stream": `<circle cx="0" cy="0" r="11" fill="#231f20"/><circle cx="0" cy="0" r="3" fill="#fff"/><circle cx="-7" cy="-3" r="2" fill="#fff"/><circle cx="7" cy="-3" r="2" fill="#fff"/><circle cx="0" cy="8" r="2" fill="#fff"/><line x1="0" y1="0" x2="-7" y2="-3" stroke="#fff" stroke-width="1"/><line x1="0" y1="0" x2="7" y2="-3" stroke="#fff" stroke-width="1"/><line x1="0" y1="0" x2="0" y2="8" stroke="#fff" stroke-width="1"/>`,
    rabbitmq:     `<rect x="-10" y="-9" width="20" height="18" rx="3" fill="#ff6600"/><path d="M-6,-5 v5 h3 v-5 z M0,-5 v5 h3 v-5 z" fill="#fff"/><rect x="-7" y="3" width="14" height="4" rx="1" fill="#fff"/>`,
    nats:         `<polygon points="-10,-5 0,-10 10,-5 10,5 0,10 -10,5" fill="#27aae1"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="8" font-weight="700" fill="#fff">N</text>`,
    nginx:        `<polygon points="0,-11 10,-5 10,5 0,11 -10,5 -10,-5" fill="#009639"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="10" font-weight="700" fill="#fff">N</text>`,
    haproxy:      `<polygon points="0,-11 11,-2 11,5 0,11 -11,5 -11,-2" fill="#106bab"/><text x="0" y="3" text-anchor="middle" font-family="ui-monospace" font-size="7" font-weight="700" fill="#fff">HA</text>`,
    traefik:      `<path d="M-10,-4 L10,-4 L8,8 L-8,8 Z" fill="#24a1c1"/><polygon points="-3,-3 3,-3 0,3" fill="#fff"/>`,
    envoy:        `<polygon points="0,-11 10,-5 10,5 0,11 -10,5 -10,-5" fill="#ac3e31"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#fff">E</text>`,
    istio:        `<circle cx="0" cy="0" r="11" fill="none" stroke="#466bb0" stroke-width="2"/><polygon points="0,-7 7,5 -7,5" fill="#466bb0"/><circle cx="0" cy="3" r="1.5" fill="#fff"/>`,
    linkerd:      `<rect x="-9" y="-9" width="18" height="18" rx="3" fill="#2bedc7"/><circle cx="0" cy="0" r="5" fill="none" stroke="#0d1119" stroke-width="2"/><circle cx="0" cy="0" r="2" fill="#0d1119"/>`,
    prometheus:   `<path d="M0,-11 C-5,-7 -8,-3 -8,2 C-8,7 -4,10 0,10 C4,10 8,7 8,2 C8,-3 5,-7 0,-11 Z" fill="#e6522c"/><circle cx="0" cy="0" r="3" fill="#fff"/>`,
    grafana:      `<circle cx="0" cy="0" r="11" fill="#f46800"/><path d="M-6,3 L-3,-2 L0,2 L3,-4 L6,1" fill="none" stroke="#fff" stroke-width="1.8"/>`,
    jaeger:       `<polygon points="0,-11 8,-3 0,11 -8,-3" fill="#67aaee"/><circle cx="0" cy="-2" r="2" fill="#fff"/>`,
    "loki-stack": `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#fbbc05"/><line x1="-7" y1="-4" x2="7" y2="-4" stroke="#fff" stroke-width="1.5"/><line x1="-7" y1="0" x2="5" y2="0" stroke="#fff" stroke-width="1.5"/><line x1="-7" y1="4" x2="6" y2="4" stroke="#fff" stroke-width="1.5"/>`,
    tempo:        `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#5794f2"/><circle cx="-3" cy="0" r="2" fill="#fff"/><line x1="0" y1="0" x2="7" y2="0" stroke="#fff" stroke-width="1.5"/>`,
    datadog:      `<circle cx="0" cy="0" r="11" fill="#632ca6"/><path d="M-6,-3 Q-2,-7 2,-3 Q5,0 3,4 Q-1,7 -5,3 Q-7,-1 -6,-3 Z" fill="#fff"/>`,
    sentry:       `<path d="M0,-11 L9,5 L7,7 L0,-5 L-7,7 L-9,5 Z" fill="#362d59"/>`,
    "vault-hashi":`<rect x="-10" y="-10" width="20" height="20" rx="2" fill="#000"/><polygon points="0,-7 6,0 0,7 -6,0" fill="#ffec6e"/>`,
    consul:       `<circle cx="0" cy="0" r="11" fill="#e03875"/><polygon points="-5,-6 5,0 -5,6" fill="#fff"/>`,
    terraform:    `<polygon points="-5,-9 5,-9 5,0 0,3 0,9 -5,6 Z" fill="#7b42bc"/><polygon points="6,-3 12,0 12,8 6,5 Z" fill="#7b42bc"/>`,
    ansible:      `<circle cx="0" cy="0" r="11" fill="#e00"/><polygon points="-5,5 0,-7 5,5 0,3" fill="#fff"/>`,
    "jenkins-ci": `<circle cx="0" cy="-3" r="6" fill="#d33833"/><rect x="-4" y="2" width="8" height="9" rx="1" fill="#d33833"/><circle cx="-1.5" cy="-3" r="1" fill="#fff"/><circle cx="1.5" cy="-3" r="1" fill="#fff"/>`,
    argocd:       `<circle cx="0" cy="0" r="11" fill="#ef7b4d"/><circle cx="0" cy="0" r="6" fill="none" stroke="#fff" stroke-width="2"/><circle cx="6" cy="0" r="2" fill="#fff"/>`,
    helm:         `<polygon points="0,-11 10,0 0,11 -10,0" fill="#0f1689"/><circle cx="0" cy="0" r="4" fill="none" stroke="#fff" stroke-width="2"/><line x1="-6" y1="0" x2="6" y2="0" stroke="#fff" stroke-width="1.5"/><line x1="0" y1="-6" x2="0" y2="6" stroke="#fff" stroke-width="1.5"/>`,
    "docker-whale":`<rect x="-10" y="-3" width="20" height="9" rx="1" fill="#0db7ed"/><rect x="-9" y="-9" width="4" height="4" fill="#0db7ed"/><rect x="-4" y="-9" width="4" height="4" fill="#0db7ed"/><rect x="1" y="-9" width="4" height="4" fill="#0db7ed"/><path d="M9,3 Q12,1 13,4" stroke="#0db7ed" stroke-width="1.5" fill="none"/>`,
    podman:       `<path d="M-8,4 Q-10,-6 0,-9 Q10,-6 8,4 Q4,9 0,8 Q-4,9 -8,4 Z" fill="#892ca0"/><circle cx="-3" cy="-2" r="1.5" fill="#fff"/><circle cx="3" cy="-2" r="1.5" fill="#fff"/>`,
    "k8s-wheel":  `<circle cx="0" cy="0" r="11" fill="#326ce5"/><polygon points="0,-8 5,-5 5,5 0,8 -5,5 -5,-5" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="0" y1="-8" x2="0" y2="-11" stroke="#fff" stroke-width="1.5"/><line x1="6,-4" x2="9,-6" stroke="#fff" stroke-width="1.5"/><line x1="0" y1="0" x2="0" y2="-4" stroke="#fff" stroke-width="1"/>`,
    "ocp-hat":    `<circle cx="0" cy="0" r="11" fill="#ee0000"/><path d="M-7,-2 Q0,-10 7,-2 L7,2 L-7,2 Z" fill="#fff"/><rect x="-9" y="2" width="18" height="3" fill="#fff"/>`,
    quay:         `<rect x="-10" y="-9" width="20" height="18" rx="3" fill="#3c3c3c"/><path d="M-4,-4 L0,-7 L4,-4 L4,0 L0,3 L-4,0 Z" fill="#40b4e5"/><path d="M0,3 L0,7" stroke="#40b4e5" stroke-width="2"/>`,
    harbor:       `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#60b932"/><polygon points="-5,-3 0,-6 5,-3 5,3 0,6 -5,3" fill="#fff"/>`,
    nexus:        `<circle cx="0" cy="0" r="11" fill="#1abc9c"/><polygon points="0,-7 6,-2 4,5 -4,5 -6,-2" fill="#fff"/>`,
    artifactory:  `<polygon points="-10,-5 0,-10 10,-5 10,5 0,10 -10,5" fill="#41bf47"/><polygon points="0,-5 5,-2 5,3 0,6 -5,3 -5,-2" fill="#fff"/>`,
    "gitlab-fox": `<polygon points="0,-10 4,-3 11,-3 5,2 8,9 0,5 -8,9 -5,2 -11,-3 -4,-3" fill="#fc6d26"/>`,
    "github-oct": `<circle cx="0" cy="0" r="11" fill="#181717"/><circle cx="-3" cy="-1" r="2" fill="#fff"/><circle cx="3" cy="-1" r="2" fill="#fff"/><path d="M-5,4 Q0,7 5,4" stroke="#fff" stroke-width="1.5" fill="none"/>`,
    "react-atom": `<circle cx="0" cy="0" r="2.5" fill="#61dafb"/><ellipse cx="0" cy="0" rx="10" ry="4" fill="none" stroke="#61dafb" stroke-width="1.4"/><ellipse cx="0" cy="0" rx="10" ry="4" fill="none" stroke="#61dafb" stroke-width="1.4" transform="rotate(60)"/><ellipse cx="0" cy="0" rx="10" ry="4" fill="none" stroke="#61dafb" stroke-width="1.4" transform="rotate(-60)"/>`,
    nodejs:       `<polygon points="0,-10 9,-5 9,5 0,10 -9,5 -9,-5" fill="#83cd29"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="8" font-weight="700" fill="#fff">JS</text>`,
    python:       `<path d="M-8,-7 Q-8,-11 -4,-11 L4,-11 Q8,-11 8,-7 L8,-2 L-8,-2 Z" fill="#3776ab"/><path d="M-8,2 L8,2 L8,7 Q8,11 4,11 L-4,11 Q-8,11 -8,7 Z" fill="#ffd43b"/><circle cx="-4" cy="-7" r="1" fill="#fff"/><circle cx="4" cy="7" r="1" fill="#3776ab"/>`,
    java:         `<rect x="-8" y="-3" width="16" height="7" rx="2" fill="#5382a1"/><path d="M-6,3 Q0,8 6,3 L4,11 L-4,11 Z" fill="#e76f00"/><line x1="-4" y1="-7" x2="-4" y2="-3" stroke="#e76f00" stroke-width="1.5"/><line x1="0" y1="-9" x2="0" y2="-3" stroke="#e76f00" stroke-width="1.5"/><line x1="4" y1="-7" x2="4" y2="-3" stroke="#e76f00" stroke-width="1.5"/>`,
    golang:       `<ellipse cx="0" cy="0" rx="10" ry="9" fill="#00add8"/><circle cx="-3" cy="-1" r="2" fill="#fff"/><circle cx="3" cy="-1" r="2" fill="#fff"/><circle cx="-3" cy="-1" r="0.8" fill="#0d1119"/><circle cx="3" cy="-1" r="0.8" fill="#0d1119"/>`,
    rustlang:     `<polygon points="0,-11 9,-5 9,5 0,11 -9,5 -9,-5" fill="#000"/><circle cx="0" cy="0" r="5" fill="none" stroke="#fff" stroke-width="1.5"/><rect x="-2" y="-2" width="4" height="4" fill="#fff"/>`,
    spring:       `<circle cx="0" cy="0" r="11" fill="#6db33f"/><path d="M-7,3 Q-3,-7 5,-5 Q9,-1 4,3 Q-2,7 -7,3 Z" fill="none" stroke="#fff" stroke-width="1.8"/>`,
    django:       `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#092e20"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#0c4b33">dj</text>`,
    "flask-py":   `<rect x="-7" y="-9" width="14" height="18" rx="1" fill="#000"/><circle cx="0" cy="3" r="4" fill="#fff"/>`,
    rails:        `<circle cx="0" cy="0" r="11" fill="#cc0000"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="11" font-weight="700" fill="#fff">R</text>`,
    "nextjs":     `<circle cx="0" cy="0" r="11" fill="#000"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="11" font-weight="700" fill="#fff">N</text>`,
    angular:      `<polygon points="0,-11 10,-7 8,9 0,12 -8,9 -10,-7" fill="#dd0031"/><text x="0" y="5" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#fff">A</text>`,
    vuejs:        `<polygon points="-11,-7 -6,-7 0,3 6,-7 11,-7 0,11" fill="#41b883"/><polygon points="-6,-7 -2,-7 0,-3 2,-7 6,-7 0,3" fill="#34495e"/>`,
    snowflake:    `<polygon points="-9,0 -4.5,-7.8 4.5,-7.8 9,0 4.5,7.8 -4.5,7.8" fill="#29b5e8"/><line x1="0" y1="-9" x2="0" y2="9" stroke="#fff" stroke-width="1.5"/><line x1="-7.8" y1="-4.5" x2="7.8" y2="4.5" stroke="#fff" stroke-width="1.5"/><line x1="-7.8" y1="4.5" x2="7.8" y2="-4.5" stroke="#fff" stroke-width="1.5"/>`,
    databricks:   `<polygon points="-10,5 -10,-5 0,-10 10,-5 0,0 10,5 0,10 -10,5" fill="#ff3621"/>`,
    spark:        `<polygon points="0,-12 4,-2 12,0 4,2 0,12 -4,2 -12,0 -4,-2" fill="#e25a1c"/>`,
    airflow:      `<polygon points="-10,-3 0,-10 10,-3 6,8 -6,8" fill="#017cee"/><path d="M-5,0 L5,0 L0,5 Z" fill="#fff"/>`,
    dbt:          `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#ff694a"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#fff">dbt</text>`,
    kibana:       `<path d="M-8,-7 Q-2,-11 6,-7 Q10,2 5,8 Q-2,11 -7,6 Q-11,0 -8,-7 Z" fill="#f04e98"/><path d="M-3,-2 L4,5" stroke="#fff" stroke-width="1.5"/>`,
    splunk:       `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#000"/><polygon points="-6,-3 5,-3 0,3 -5,3" fill="#f99d1c"/>`,
    fluentd:      `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#0e83c8"/><circle cx="-3" cy="-1" r="2" fill="#fff"/><circle cx="3" cy="2" r="2" fill="#fff"/><line x1="-3" y1="-1" x2="3" y2="2" stroke="#fff" stroke-width="1.2"/>`,
    keycloak:     `<rect x="-10" y="-10" width="20" height="20" rx="2" fill="#4d4d4d"/><rect x="-7" y="-3" width="14" height="11" rx="1" fill="#fff"/><path d="M-4,-3 v-4 a4,4 0 0,1 8,0 v4" stroke="#0066cc" stroke-width="1.5" fill="none"/>`,
    okta:         `<circle cx="0" cy="0" r="11" fill="none" stroke="#007dc1" stroke-width="3"/>`,
    "auth0":      `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#eb5424"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="9" font-weight="700" fill="#fff">A0</text>`,
    /* Disconnected env-specific */
    "mirror-reg": `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#0066cc"/><ellipse cx="0" cy="-3" rx="7" ry="2" fill="#fff"/><path d="M-7,-3 v8 a7,2 0 0,0 14,0 v-8" fill="#fff" opacity="0.85"/><polygon points="6,-7 11,-9 8,-4" fill="#fbbf24"/>`,
    bastion:      `<rect x="-9" y="-9" width="18" height="18" rx="2" fill="#475569"/><rect x="-6" y="-3" width="12" height="10" rx="1" fill="#fff"/><path d="M-3,-3 v-4 a3,3 0 0,1 6,0 v4" stroke="#dc2626" stroke-width="1.5" fill="none"/><circle cx="0" cy="3" r="1" fill="#dc2626"/>`,
    firewall:     `<rect x="-11" y="-9" width="22" height="18" fill="#dc2626"/><rect x="-9" y="-6" width="6" height="3" fill="#fff"/><rect x="-1" y="-6" width="6" height="3" fill="#fff"/><rect x="-5" y="-1" width="6" height="3" fill="#fff"/><rect x="3" y="-1" width="6" height="3" fill="#fff"/><rect x="-9" y="4" width="6" height="3" fill="#fff"/><rect x="-1" y="4" width="6" height="3" fill="#fff"/>`,
    dmz:          `<rect x="-11" y="-7" width="22" height="14" rx="1" fill="none" stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="3,2"/><text x="0" y="3" text-anchor="middle" font-family="ui-monospace" font-size="8" font-weight="700" fill="#fbbf24">DMZ</text>`,
    airgap:       `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="3,2"/><line x1="-12" y1="0" x2="-7" y2="0" stroke="#fbbf24" stroke-width="2"/><line x1="7" y1="0" x2="12" y2="0" stroke="#fbbf24" stroke-width="2"/><text x="0" y="3" text-anchor="middle" font-family="ui-monospace" font-size="7" font-weight="700" fill="#94a3b8">AIR</text>`,
    "ntp":        `<circle cx="0" cy="0" r="10" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="0" y1="0" x2="0" y2="-6" stroke="#fff" stroke-width="1.5"/><line x1="0" y1="0" x2="5" y2="2" stroke="#fff" stroke-width="1.5"/><circle cx="0" cy="0" r="1.5" fill="#fff"/>`,
    "dhcp":       `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#1e40af"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="7" font-weight="700" fill="#fff">DHCP</text>`,
    "dns":        `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#0891b2"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="8" font-weight="700" fill="#fff">DNS</text>`,
    "pxe":        `<rect x="-10" y="-9" width="20" height="18" rx="2" fill="#6366f1"/><text x="0" y="4" text-anchor="middle" font-family="ui-monospace" font-size="8" font-weight="700" fill="#fff">PXE</text>`,
    "sync-host":  `<circle cx="0" cy="0" r="10" fill="#10b981"/><path d="M-5,-1 L-2,-4 L-2,-2 L4,-2 L4,-5 L7,-2 L4,1 L4,-1 L-2,-1 L-2,1 Z" fill="#fff"/><path d="M5,1 L2,4 L2,2 L-4,2 L-4,5 L-7,2 L-4,-1 L-4,1 L2,1 L2,-1 Z" fill="#fff" transform="translate(0,4)"/>`,
  };
  return map[icon] || map.service!;
}

function layoutAndRender(doc: ArchDoc): string {
  // Auto-fill missing metadata so even sparse DSL gets an enterprise-grade header
  if (!doc.meta.env)        doc.meta.env        = "Production";
  if (!doc.meta.region && (doc.meta.env === "Production" || doc.meta.env === "production")) doc.meta.region = "Multi-AZ";
  if (!doc.meta.version)    doc.meta.version    = "v1.0";
  if (!doc.meta.generated)  doc.meta.generated  = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

  // ── Layout: column per group (or per orphan node), nodes stacked within ──
  const groupOrder = Array.from(doc.groups.keys());
  const orphanNodes = Array.from(doc.nodes.values()).filter((n) => !n.groupId);
  const columns: Array<{ groupId?: string; nodes: ArchNode[]; label?: string; color?: string }> = [];
  for (const gid of groupOrder) {
    const g = doc.groups.get(gid)!;
    const ns = g.nodeIds.map((id) => doc.nodes.get(id)!).filter(Boolean);
    if (ns.length > 0) columns.push({ groupId: gid, nodes: ns, label: g.label, color: g.color });
  }
  if (orphanNodes.length > 0) {
    if (doc.direction === "LR") {
      for (const n of orphanNodes) columns.push({ nodes: [n] });
    } else {
      columns.push({ nodes: orphanNodes });
    }
  }

  const NODE_W = 248;
  const NODE_H_BASE = 96;
  const SUB_H = 30;
  const SUB_PAD_TOP = 14;
  const SUB_PAD_BOTTOM = 14;
  const NODE_GAP_Y = 32;
  const COL_GAP_X = 120;
  const GROUP_PAD = 28;
  const TITLE_AREA = 140;    // hero header band
  const LEGEND_AREA = 110;   // footer + connection legend

  // Per-node height (dynamic with subnodes)
  const nodeHeight = (n: ArchNode): number =>
    n.subnodes.length === 0
      ? NODE_H_BASE
      : NODE_H_BASE - 30 + SUB_PAD_TOP + n.subnodes.length * SUB_H + SUB_PAD_BOTTOM;

  // Compute column dimensions
  const colDims = columns.map((c) => {
    const w = NODE_W + (c.groupId ? GROUP_PAD * 2 : 0);
    const sumNodeH = c.nodes.reduce((acc, n) => acc + nodeHeight(n), 0);
    const h =
      sumNodeH +
      (c.nodes.length - 1) * NODE_GAP_Y +
      (c.groupId ? GROUP_PAD * 2 + 28 : 0);
    return { w, h };
  });

  const totalWidth = colDims.reduce((acc, d) => acc + d.w, 0) + COL_GAP_X * (columns.length - 1) + 120;
  const maxColH = Math.max(...colDims.map((d) => d.h), 200);
  const totalHeight = maxColH + TITLE_AREA + LEGEND_AREA;

  // Position nodes
  const nodePositions = new Map<string, { x: number; y: number; w: number; h: number; color: string }>();
  let cursorX = 60;
  const groupRects: Array<{ x: number; y: number; w: number; h: number; label: string; color: string }> = [];
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]!;
    const dim = colDims[i]!;
    const colTop = TITLE_AREA + (maxColH - dim.h) / 2;
    if (col.groupId) {
      const palette = COLOR_PALETTE[col.color || "indigo"] || COLOR_PALETTE.indigo!;
      groupRects.push({
        x: cursorX,
        y: colTop,
        w: dim.w,
        h: dim.h,
        label: col.label || col.groupId,
        color: palette.border,
      });
    }
    let nodeY = colTop + (col.groupId ? GROUP_PAD + 28 : 0);
    const nodeX = cursorX + (col.groupId ? GROUP_PAD : 0);
    for (const n of col.nodes) {
      const h = nodeHeight(n);
      nodePositions.set(n.id, { x: nodeX, y: nodeY, w: NODE_W, h, color: n.color });
      nodeY += h + NODE_GAP_Y;
    }
    cursorX += dim.w + COL_GAP_X;
  }

  // ── Build SVG ──
  const usedColors = new Set<string>();
  for (const n of doc.nodes.values()) usedColors.add(n.color);

  const defs: string[] = [];
  for (const c of usedColors) {
    const p = COLOR_PALETTE[c] || COLOR_PALETTE.blue!;
    defs.push(
      `<linearGradient id="grad-${c}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${p.from}"/><stop offset="100%" stop-color="${p.to}"/></linearGradient>`
    );
  }
  defs.push(
    // Glow + ambient shadow
    `<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    `<filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#000" flood-opacity="0.5"/></filter>`,
    `<filter id="cardShadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000" flood-opacity="0.45"/></filter>`,
    `<filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>`,
    // Enterprise grid with subtle radial vignette
    `<pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M 48 0 L 0 0 0 48" fill="none" stroke="#1f2937" stroke-width="0.6" opacity="0.45"/></pattern>`,
    `<pattern id="grid-bold" width="240" height="240" patternUnits="userSpaceOnUse"><path d="M 240 0 L 0 0 0 240" fill="none" stroke="#334155" stroke-width="0.8" opacity="0.35"/></pattern>`,
    `<radialGradient id="vignette" cx="50%" cy="40%" r="80%"><stop offset="0%" stop-color="#0f172a" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.55"/></radialGradient>`,
    // Group container — frosted glass overlay
    `<linearGradient id="groupSheen" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.06"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0.01"/></linearGradient>`,
    // Card surface bevel (top highlight)
    `<linearGradient id="cardBevel" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.18"/><stop offset="20%" stop-color="#ffffff" stop-opacity="0.04"/><stop offset="100%" stop-color="#000000" stop-opacity="0.15"/></linearGradient>`,
    // Arrowheads, including style variants
    `<marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0,0 L 10,5 L 0,10 z" fill="#94a3b8"/></marker>`,
    `<marker id="arrowheadBold" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0,0 L 10,5 L 0,10 z" fill="#e2e8f0"/></marker>`
  );

  // Connector paths — 4 styles + smart endpoint offset for multiple edges per node
  // Precompute edge counts per (source, side) so we can stagger the Y exits
  const outCounts: Map<string, number> = new Map();
  const inCounts: Map<string, number> = new Map();
  const outIndex: Map<string, number> = new Map();
  const inIndex: Map<string, number> = new Map();
  for (const e of doc.edges) {
    outCounts.set(e.from, (outCounts.get(e.from) ?? 0) + 1);
    inCounts.set(e.to,   (inCounts.get(e.to)   ?? 0) + 1);
  }

  const edgePaths: string[] = [];
  const trafficDots: string[] = [];
  doc.edges.forEach((e, i) => {
    const a = nodePositions.get(e.from);
    const b = nodePositions.get(e.to);
    if (!a || !b) return;
    const aOutN = outCounts.get(e.from) ?? 1;
    const bInN  = inCounts.get(e.to)   ?? 1;
    const aIdx  = outIndex.get(e.from) ?? 0; outIndex.set(e.from, aIdx + 1);
    const bIdx  = inIndex.get(e.to)    ?? 0; inIndex.set(e.to, bIdx + 1);
    // Even-distribute exits across the node's right edge (avoid bunching at the middle)
    const fanH = Math.min(a.h * 0.6, (aOutN + 1) * 14);
    const aOffsetY = aOutN === 1 ? 0 : -fanH / 2 + (fanH / (aOutN - 1)) * aIdx;
    const inFanH = Math.min(b.h * 0.6, (bInN + 1) * 14);
    const bOffsetY = bInN === 1 ? 0 : -inFanH / 2 + (inFanH / (bInN - 1)) * bIdx;

    const startX = a.x + a.w;
    const startY = a.y + a.h / 2 + aOffsetY;
    const endX = b.x;
    const endY = b.y + b.h / 2 + bOffsetY;
    const midX = (startX + endX) / 2;
    const d = `M ${startX},${startY} C ${midX},${startY} ${midX},${endY} ${endX},${endY}`;
    const palette = COLOR_PALETTE[a.color] || COLOR_PALETTE.blue!;

    let strokeWidth = 1.5;
    let strokeDash = "";
    let markerStart = "";
    const markerEnd = "marker-end=\"url(#arrowhead)\"";
    let strokeColor = "#64748b";
    let opacity = "0.85";
    let labelPrefix = "";
    if (e.style === "dashed") { strokeDash = "stroke-dasharray=\"6,4\""; opacity = "0.7"; labelPrefix = "⇢ "; }
    if (e.style === "bold")   { strokeWidth = 2.6; strokeColor = palette.from; opacity = "1"; labelPrefix = "▶ "; }
    if (e.style === "bidir")  { markerStart = "marker-start=\"url(#arrowhead)\""; opacity = "0.95"; labelPrefix = "⇄ "; }

    edgePaths.push(
      `<path id="path-${i}" d="${d}" stroke="${strokeColor}" stroke-width="${strokeWidth}" ${strokeDash} fill="none" ${markerStart} ${markerEnd} opacity="${opacity}"/>`
    );

    if (e.label) {
      const labelText = `${labelPrefix}${e.label}`;
      const charW = 5.6;
      const pillW = Math.max(28, labelText.length * charW + 12);
      const labelX = midX;
      const labelY = (startY + endY) / 2 - 8;
      edgePaths.push(
        `<g transform="translate(${labelX - pillW / 2}, ${labelY - 9})">
          <rect width="${pillW}" height="16" rx="8" fill="#0d1119" stroke="${strokeColor}" stroke-opacity="0.5" stroke-width="0.8"/>
          <text x="${pillW / 2}" y="11" text-anchor="middle" fill="#e2e8f0" font-family="ui-monospace" font-size="9.5" font-weight="500">${escapeXml(labelText)}</text>
        </g>`
      );
    }

    // Traffic dot — skip on bold (already visually heavy) to reduce clutter
    if (e.style !== "bold") {
      trafficDots.push(
        `<circle r="${e.style === "bidir" ? 4 : 5}" fill="${palette.from}" filter="url(#glow)"><animateMotion dur="${(2 + (i % 3) * 0.3).toFixed(1)}s" repeatCount="indefinite" begin="${(i * 0.2).toFixed(1)}s"><mpath xlink:href="#path-${i}"/></animateMotion></circle>`
      );
    }
  });

  // Group rectangles — glassmorphic with top-left tag pill and corner accents
  const groupSvg = groupRects.map((g) => {
    const tagW = Math.min(220, g.label.length * 7 + 26);
    return `
      <rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="16" fill="url(#groupSheen)" stroke="${g.color}" stroke-width="1.4" stroke-dasharray="8,5" opacity="0.92"/>
      <!-- Corner accents -->
      <path d="M ${g.x + 4},${g.y + 18} L ${g.x + 4},${g.y + 4} L ${g.x + 18},${g.y + 4}" stroke="${g.color}" stroke-width="2" fill="none" opacity="0.7"/>
      <path d="M ${g.x + g.w - 18},${g.y + 4} L ${g.x + g.w - 4},${g.y + 4} L ${g.x + g.w - 4},${g.y + 18}" stroke="${g.color}" stroke-width="2" fill="none" opacity="0.7"/>
      <path d="M ${g.x + 4},${g.y + g.h - 18} L ${g.x + 4},${g.y + g.h - 4} L ${g.x + 18},${g.y + g.h - 4}" stroke="${g.color}" stroke-width="2" fill="none" opacity="0.7"/>
      <path d="M ${g.x + g.w - 18},${g.y + g.h - 4} L ${g.x + g.w - 4},${g.y + g.h - 4} L ${g.x + g.w - 4},${g.y + g.h - 18}" stroke="${g.color}" stroke-width="2" fill="none" opacity="0.7"/>
      <!-- Tag pill -->
      <rect x="${g.x + 14}" y="${g.y - 11}" width="${tagW}" height="22" rx="11" fill="#0d1119" stroke="${g.color}" stroke-width="1.2"/>
      <circle cx="${g.x + 24}" cy="${g.y}" r="3" fill="${g.color}"/>
      <text x="${g.x + 33}" y="${g.y + 4}" fill="${g.color}" font-family="ui-monospace" font-size="10" font-weight="700" letter-spacing="2">${escapeXml(g.label.toUpperCase())}</text>
    `;
  }).join("");

  // Nodes — with optional subnodes rendered as chips inside
  let nodesSvg = "";
  for (const n of doc.nodes.values()) {
    const p = nodePositions.get(n.id);
    if (!p) continue;
    const palette = COLOR_PALETTE[n.color] || COLOR_PALETTE.blue!;
    const hasSubs = n.subnodes.length > 0;

    if (!hasSubs) {
      // Standard leaf node — material card with top highlight + ambient glow + status dot
      const iconPaths = renderIcon(n.icon);
      nodesSvg += `<g transform="translate(${p.x},${p.y})" filter="url(#cardShadow)">
        <!-- Ambient color glow under the card -->
        <rect x="-2" y="-2" width="${p.w + 4}" height="${p.h + 4}" rx="16" fill="${palette.from}" opacity="0.18" filter="url(#softGlow)"/>
        <!-- Main card body -->
        <rect width="${p.w}" height="${p.h}" rx="14" fill="url(#grad-${n.color})" stroke="${palette.border}" stroke-width="1.3"/>
        <!-- Top bevel highlight (material depth) -->
        <rect width="${p.w}" height="${p.h}" rx="14" fill="url(#cardBevel)" pointer-events="none"/>
        <!-- Status indicator (healthy = soft green pulse) -->
        <circle cx="${p.w - 14}" cy="14" r="3.5" fill="#10b981" opacity="0.95"><animate attributeName="opacity" values="0.95;0.4;0.95" dur="2s" repeatCount="indefinite"/></circle>
        <!-- Icon -->
        <g transform="translate(36, 36)">${iconPaths}</g>
        <!-- Label -->
        <text x="${p.w / 2 + 12}" y="42" text-anchor="middle" fill="#fff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13.5" font-weight="700" letter-spacing="0.3">${escapeXml(n.label)}</text>
        ${n.port ? `<text x="${p.w / 2 + 12}" y="62" text-anchor="middle" fill="rgba(255,255,255,0.88)" font-family="ui-monospace" font-size="10" letter-spacing="0.5">${escapeXml(n.port)}</text>` : ""}
        <!-- Bottom subtle border accent -->
        <line x1="20" y1="${p.h - 6}" x2="${p.w - 20}" y2="${p.h - 6}" stroke="${palette.border}" stroke-width="1.2" opacity="0.5"/>
      </g>`;
    } else {
      // Container node — material card with frosted header band + chip subnodes + status dot
      const iconPaths = renderIcon(n.icon);
      let subsSvg = "";
      n.subnodes.forEach((s, si) => {
        const subPal = COLOR_PALETTE[s.color] || COLOR_PALETTE.blue!;
        const subY = 60 + si * SUB_H + 4;
        const subIconPaths = renderIcon(s.icon);
        subsSvg += `<g transform="translate(0, ${subY})">
          <!-- Chip surface -->
          <rect x="12" y="0" width="${p.w - 24}" height="${SUB_H - 4}" rx="7" fill="rgba(15,23,42,0.62)" stroke="${subPal.from}" stroke-opacity="0.55" stroke-width="1"/>
          <!-- Left accent bar -->
          <rect x="12" y="0" width="3.5" height="${SUB_H - 4}" rx="1.75" fill="${subPal.from}"/>
          <!-- Mini icon -->
          <g transform="translate(32, ${(SUB_H - 4) / 2}) scale(0.6)">${subIconPaths}</g>
          <!-- Label -->
          <text x="52" y="${(SUB_H - 4) / 2 + 4}" fill="#e2e8f0" font-family="ui-sans-serif, system-ui, sans-serif" font-size="11" font-weight="500" letter-spacing="0.2">${escapeXml(s.label)}</text>
          <!-- Tiny status indicator on each subnode -->
          <circle cx="${p.w - 28}" cy="${(SUB_H - 4) / 2}" r="2" fill="#10b981" opacity="0.7"/>
        </g>`;
      });
      nodesSvg += `<g transform="translate(${p.x},${p.y})" filter="url(#cardShadow)">
        <!-- Ambient glow -->
        <rect x="-2" y="-2" width="${p.w + 4}" height="${p.h + 4}" rx="16" fill="${palette.from}" opacity="0.18" filter="url(#softGlow)"/>
        <!-- Card body -->
        <rect width="${p.w}" height="${p.h}" rx="14" fill="url(#grad-${n.color})" stroke="${palette.border}" stroke-width="1.5"/>
        <!-- Top bevel -->
        <rect width="${p.w}" height="${p.h}" rx="14" fill="url(#cardBevel)" pointer-events="none"/>
        <!-- Frosted header band -->
        <rect x="0" y="0" width="${p.w}" height="52" rx="14" fill="rgba(0,0,0,0.28)"/>
        <rect x="0" y="38" width="${p.w}" height="14" fill="rgba(0,0,0,0.28)"/>
        <!-- Header icon -->
        <g transform="translate(28, 26)">${iconPaths}</g>
        <!-- Header label -->
        <text x="${(p.w + 32) / 2}" y="30" text-anchor="middle" fill="#fff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13.5" font-weight="700" letter-spacing="0.3">${escapeXml(n.label)}</text>
        ${n.port ? `<text x="${p.w - 14}" y="30" text-anchor="end" fill="rgba(255,255,255,0.85)" font-family="ui-monospace" font-size="9" letter-spacing="0.5">${escapeXml(n.port)}</text>` : ""}
        <!-- Status indicator -->
        <circle cx="${p.w - 14}" cy="14" r="3.5" fill="#10b981" opacity="0.95"><animate attributeName="opacity" values="0.95;0.4;0.95" dur="2s" repeatCount="indefinite"/></circle>
        <!-- Divider -->
        <line x1="12" y1="52" x2="${p.w - 12}" y2="52" stroke="rgba(255,255,255,0.3)" stroke-width="1"/>
        ${subsSvg}
      </g>`;
    }
  }

  // ── Hero header ─────────────────────────────────────────────────────────
  // Title + subtitle + metadata badges (env, region, owner, sla, compliance, version)
  const subtitle = doc.subtitle || "ENTERPRISE ARCHITECTURE · LIVE TRAFFIC FLOW";
  const metaBadges: Array<{ icon: string; key: string; value: string; color: string }> = [];
  if (doc.meta.env)        metaBadges.push({ icon: "▣",  key: "ENV",        value: doc.meta.env,        color: "#22d3ee" });
  if (doc.meta.region)     metaBadges.push({ icon: "◉",  key: "REGION",     value: doc.meta.region,     color: "#818cf8" });
  if (doc.meta.owner)      metaBadges.push({ icon: "◢",  key: "OWNER",      value: doc.meta.owner,      color: "#a78bfa" });
  if (doc.meta.sla)        metaBadges.push({ icon: "✓",  key: "SLA",        value: doc.meta.sla,        color: "#34d399" });
  if (doc.meta.compliance) metaBadges.push({ icon: "❖",  key: "COMPLIANCE", value: doc.meta.compliance, color: "#fbbf24" });
  if (doc.meta.version)    metaBadges.push({ icon: "▷",  key: "VERSION",    value: doc.meta.version,    color: "#94a3b8" });

  let badgesSvg = "";
  let bx = totalWidth - 40;
  const badgeY = 84;
  for (let i = metaBadges.length - 1; i >= 0; i--) {
    const b = metaBadges[i]!;
    const tw = (b.key.length + b.value.length) * 6.2 + 28;
    bx -= tw + 8;
    badgesSvg += `
      <g transform="translate(${bx}, ${badgeY})">
        <rect width="${tw}" height="22" rx="11" fill="rgba(15,23,42,0.78)" stroke="${b.color}" stroke-width="1" stroke-opacity="0.55"/>
        <text x="10" y="14" fill="${b.color}" font-family="ui-monospace" font-size="10" font-weight="700">${b.icon}</text>
        <text x="22" y="14" fill="${b.color}" opacity="0.7" font-family="ui-monospace" font-size="9" font-weight="700" letter-spacing="1.2">${escapeXml(b.key)}</text>
        <text x="${22 + b.key.length * 6.4 + 6}" y="14" fill="#e2e8f0" font-family="ui-monospace" font-size="10" font-weight="600">${escapeXml(b.value)}</text>
      </g>`;
  }

  // ── Footer ─────────────────────────────────────────────────────────────
  // Connection legend + stats + brand
  const footerY = totalHeight - LEGEND_AREA + 16;
  const stat = `${doc.nodes.size} nodes · ${Array.from(doc.nodes.values()).reduce((a, n) => a + n.subnodes.length, 0)} sub-components · ${doc.edges.length} flows · ${doc.groups.size} groups`;
  const generatedAt = doc.meta.generated || new Date().toISOString().slice(0, 16).replace("T", " ");

  const connStyles = [
    { icon: "──▶",  label: "Sync (HTTP/gRPC)",  color: "#64748b" },
    { icon: "─ ─▶", label: "Async (event)",     color: "#94a3b8" },
    { icon: "═══▶", label: "Critical / Bold",   color: "#818cf8" },
    { icon: "◀──▶", label: "Bidirectional",     color: "#94a3b8" },
  ];
  let legendItemsSvg = "";
  let lx = 32;
  for (const c of connStyles) {
    legendItemsSvg += `<text x="${lx}" y="0" fill="${c.color}" font-family="ui-monospace" font-size="11" font-weight="700">${c.icon}</text><text x="${lx + 36}" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9.5">${c.label}</text>`;
    lx += 150;
  }

  let colorSwatchSvg = "";
  let sx = 32;
  for (const c of Array.from(usedColors).slice(0, 8)) {
    const palette = COLOR_PALETTE[c] || COLOR_PALETTE.blue!;
    colorSwatchSvg += `<circle cx="${sx}" cy="0" r="4" fill="${palette.from}" stroke="${palette.border}" stroke-width="0.8"/><text x="${sx + 8}" y="3" fill="#cbd5e1" font-family="ui-monospace" font-size="9">${c}</text>`;
    sx += 64;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${totalWidth} ${totalHeight}" style="background:#0a0d14">
    <defs>${defs.join("")}</defs>

    <!-- Background layers: dark fill, bold grid, fine grid, vignette -->
    <rect width="${totalWidth}" height="${totalHeight}" fill="#0a0d14"/>
    <rect width="${totalWidth}" height="${totalHeight}" fill="url(#grid)"/>
    <rect width="${totalWidth}" height="${totalHeight}" fill="url(#grid-bold)"/>
    <rect width="${totalWidth}" height="${totalHeight}" fill="url(#vignette)"/>

    <!-- ─── HERO HEADER ─────────────────────────────────────────────── -->
    <g>
      <!-- Top accent bar -->
      <rect x="0" y="0" width="${totalWidth}" height="3" fill="url(#grad-${Array.from(usedColors)[0] ?? "indigo"})"/>
      <!-- Brand block -->
      <g transform="translate(40, 32)">
        <!-- Indrajāla mark (mini lotus glyph) -->
        <circle cx="0" cy="14" r="14" fill="rgba(99,102,241,0.18)" stroke="#818cf8" stroke-width="1.2"/>
        <path d="M 0,4 C -7,8 -7,20 0,24 C 7,20 7,8 0,4 Z" fill="none" stroke="#a5b4fc" stroke-width="1.4"/>
        <circle cx="0" cy="14" r="3" fill="#c7d2fe"/>
        <!-- Brand text -->
        <text x="24" y="11" fill="#94a3b8" font-family="ui-monospace" font-size="9" letter-spacing="2.5" font-weight="700">INDRAJĀLA · CITRA</text>
        <text x="24" y="24" fill="#cbd5e1" font-family="ui-monospace" font-size="8.5" letter-spacing="1.5" opacity="0.65">ARCHITECTURE STUDIO</text>
      </g>
      <!-- Title (centered) -->
      <text x="${totalWidth / 2}" y="56" text-anchor="middle" fill="#f1f5f9" font-family="ui-sans-serif, system-ui, sans-serif" font-size="26" font-weight="800" letter-spacing="2">${escapeXml(doc.title)}</text>
      <text x="${totalWidth / 2}" y="78" text-anchor="middle" fill="#64748b" font-family="ui-monospace" font-size="10.5" letter-spacing="4" font-weight="600">${escapeXml(subtitle.toUpperCase())}</text>
      <!-- Metadata badges row (env, region, sla, etc.) -->
      ${badgesSvg}
      <!-- Header bottom divider -->
      <line x1="40" y1="${TITLE_AREA - 12}" x2="${totalWidth - 40}" y2="${TITLE_AREA - 12}" stroke="#1e293b" stroke-width="1" opacity="0.8"/>
    </g>

    <!-- ─── GROUPS · EDGES · NODES · TRAFFIC ────────────────────────── -->
    ${groupSvg}
    ${edgePaths.join("")}
    ${nodesSvg}
    ${trafficDots.join("")}

    <!-- ─── FOOTER ─────────────────────────────────────────────────── -->
    <g>
      <!-- Footer separator -->
      <line x1="40" y1="${footerY - 4}" x2="${totalWidth - 40}" y2="${footerY - 4}" stroke="#1e293b" stroke-width="1" opacity="0.8"/>

      <!-- Connection style legend -->
      <g transform="translate(0, ${footerY + 16})">
        <text x="32" y="-16" fill="#475569" font-family="ui-monospace" font-size="9" font-weight="700" letter-spacing="2">CONNECTION STYLES</text>
        ${legendItemsSvg}
      </g>

      <!-- Layer color swatches -->
      <g transform="translate(0, ${footerY + 52})">
        <text x="32" y="-12" fill="#475569" font-family="ui-monospace" font-size="9" font-weight="700" letter-spacing="2">LAYERS</text>
        ${colorSwatchSvg}
      </g>

      <!-- Stats + brand right side -->
      <g transform="translate(${totalWidth - 40}, ${footerY + 16})" text-anchor="end">
        <text x="0" y="0" fill="#94a3b8" font-family="ui-monospace" font-size="10" font-weight="600">${escapeXml(stat)}</text>
        <text x="0" y="18" fill="#475569" font-family="ui-monospace" font-size="9" letter-spacing="1.5">Generated ${escapeXml(generatedAt)}</text>
        <text x="0" y="40" fill="#64748b" font-family="ui-monospace" font-size="9" font-weight="700" letter-spacing="2.5">INDRAJĀLA CITRA · vishal tripathi</text>
      </g>
    </g>
  </svg>`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function ArchDiagram({ dsl }: { dsl: string }) {
  const [copied, setCopied] = React.useState(false);
  const svg = React.useMemo(() => {
    try {
      return layoutAndRender(parseArch(dsl));
    } catch (e) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 100"><text x="20" y="50" fill="#fca5a5" font-family="ui-monospace" font-size="12">arch parse error: ${escapeXml((e as Error).message)}</text></svg>`;
    }
  }, [dsl]);

  const copy = () => {
    navigator.clipboard.writeText(dsl).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1600); },
      () => {},
    );
  };

  const download = () => {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "architecture.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-white/8 shadow-xl" style={{ background: "#0d0d10" }}>
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/8" style={{ background: "#1a1a1e" }}>
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-sky-400/70" />
          <span className="text-[10px] font-mono tracking-widest uppercase" style={{ color: "#86868b" }}>Architecture · Live Render</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={download}
            className="flex items-center gap-1 text-[10px] font-mono transition-colors hover:opacity-80" style={{ color: "#86868b" }}>
            ⬇ SVG
          </button>
          <button type="button" onClick={copy}
            className="flex items-center gap-1 text-[10px] font-mono transition-colors"
            style={{ color: copied ? "#28c840" : "#86868b" }}>
            {copied ? "✓ copied" : "⧉ copy DSL"}
          </button>
        </div>
      </div>
      <div
        className="overflow-auto p-4 [&_svg]:max-w-full [&_svg]:h-auto"
        style={{ background: "#0a0d14", maxHeight: 700 }}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}
