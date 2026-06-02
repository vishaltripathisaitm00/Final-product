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
  style: "solid" | "dashed";
}

interface ArchDoc {
  title: string;
  direction: "LR" | "TD";
  nodes: Map<string, ArchNode>;
  groups: Map<string, ArchGroup>;
  edges: ArchEdge[];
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

function parseArch(dsl: string): ArchDoc {
  const doc: ArchDoc = {
    title: "Architecture",
    direction: "LR",
    nodes: new Map(),
    groups: new Map(),
    edges: [],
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
      const color = explicitColor || groupColor || iconDefaultColor(icon);
      const node: ArchNode = { id, label, icon, color, subnodes: [], groupId: currentGroupId };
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
        const subColor = subExplicitColor || iconDefaultColor(subIcon);
        parent.subnodes.push({ id: subId, label: subLabel, icon: subIcon, color: subColor });
      }
      continue;
    }
    // edge: <src> (-->|->|=>|..->) <dst> [: label]
    const edgeMatch = line.match(/^([\w-]+)\s*(-->|->|\.\.->|=>)\s*([\w-]+)(?:\s*:\s*(.+))?$/);
    if (edgeMatch) {
      const from = edgeMatch[1]!;
      const arrow = edgeMatch[2]!;
      const to = edgeMatch[3]!;
      const label = edgeMatch[4]?.trim();
      const style: "solid" | "dashed" = arrow.includes(".") || arrow.includes("=") ? "dashed" : "solid";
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
    database: "emerald", db: "emerald", sql: "emerald", postgres: "emerald", mysql: "emerald",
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
    postgres: `<ellipse cx="0" cy="-10" rx="12" ry="3.5" fill="#fff"/><path d="M -12,-10 L -12,10 a12,3.5 0 0,0 24,0 L 12,-10" fill="#fff" opacity="0.85"/>`,
    mysql: `<ellipse cx="0" cy="-10" rx="12" ry="3.5" fill="#fff"/><path d="M -12,-10 L -12,10 a12,3.5 0 0,0 24,0 L 12,-10" fill="#fff" opacity="0.85"/>`,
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
  };
  return map[icon] || map.service!;
}

function layoutAndRender(doc: ArchDoc): string {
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

  const NODE_W = 240;
  const NODE_H_BASE = 90;
  const SUB_H = 30;
  const SUB_PAD_TOP = 12;
  const SUB_PAD_BOTTOM = 12;
  const NODE_GAP_Y = 28;
  const COL_GAP_X = 100;
  const GROUP_PAD = 24;
  const TITLE_AREA = 90;
  const LEGEND_AREA = 60;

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
    `<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    `<filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.55"/></filter>`,
    `<pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="0.5" opacity="0.4"/></pattern>`,
    `<marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0,0 L 10,5 L 0,10 z" fill="#94a3b8"/></marker>`
  );

  // Connector paths
  const edgePaths: string[] = [];
  const trafficDots: string[] = [];
  doc.edges.forEach((e, i) => {
    const a = nodePositions.get(e.from);
    const b = nodePositions.get(e.to);
    if (!a || !b) return;
    const startX = a.x + a.w;
    const startY = a.y + a.h / 2;
    const endX = b.x;
    const endY = b.y + b.h / 2;
    const midX = (startX + endX) / 2;
    const d = `M ${startX},${startY} C ${midX},${startY} ${midX},${endY} ${endX},${endY}`;
    const palette = COLOR_PALETTE[a.color] || COLOR_PALETTE.blue!;
    edgePaths.push(
      `<path id="path-${i}" d="${d}" stroke="#64748b" stroke-width="1.5" fill="none" marker-end="url(#arrowhead)" opacity="0.85"/>`
    );
    if (e.label) {
      edgePaths.push(
        `<text x="${midX}" y="${(startY + endY) / 2 - 6}" text-anchor="middle" fill="#cbd5e1" font-family="ui-monospace" font-size="10" opacity="0.9">${escapeXml(e.label)}</text>`
      );
    }
    trafficDots.push(
      `<circle r="5" fill="${palette.from}" filter="url(#glow)"><animateMotion dur="${(2 + (i % 3) * 0.3).toFixed(1)}s" repeatCount="indefinite" begin="${(i * 0.2).toFixed(1)}s"><mpath xlink:href="#path-${i}"/></animateMotion></circle>`
    );
  });

  // Group rectangles
  const groupSvg = groupRects
    .map(
      (g) =>
        `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="14" fill="none" stroke="${g.color}" stroke-width="1.5" stroke-dasharray="6,4" opacity="0.6"/><text x="${g.x + 16}" y="${g.y + 22}" fill="${g.color}" font-family="ui-monospace" font-size="11" font-weight="700" letter-spacing="2">${escapeXml(g.label.toUpperCase())}</text>`
    )
    .join("");

  // Nodes — with optional subnodes rendered as chips inside
  let nodesSvg = "";
  for (const n of doc.nodes.values()) {
    const p = nodePositions.get(n.id);
    if (!p) continue;
    const palette = COLOR_PALETTE[n.color] || COLOR_PALETTE.blue!;
    const hasSubs = n.subnodes.length > 0;

    if (!hasSubs) {
      // Standard leaf node: icon + centered label + optional port
      const iconPaths = renderIcon(n.icon);
      nodesSvg += `<g transform="translate(${p.x},${p.y})">
        <rect width="${p.w}" height="${p.h}" rx="14" fill="url(#grad-${n.color})" filter="url(#shadow)" stroke="${palette.border}" stroke-width="1.2"/>
        <g transform="translate(36, 34)">${iconPaths}</g>
        <text x="${p.w / 2 + 12}" y="40" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">${escapeXml(n.label)}</text>
        ${n.port ? `<text x="${p.w / 2 + 12}" y="58" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="10" opacity="0.85">${escapeXml(n.port)}</text>` : ""}
      </g>`;
    } else {
      // Container node: header band with icon + label, divider, then subnode chips
      const iconPaths = renderIcon(n.icon);
      let subsSvg = "";
      n.subnodes.forEach((s, si) => {
        const subPal = COLOR_PALETTE[s.color] || COLOR_PALETTE.blue!;
        const subY = 56 + si * SUB_H + 4;
        const subIconPaths = renderIcon(s.icon);
        subsSvg += `<g transform="translate(0, ${subY})">
          <rect x="10" y="0" width="${p.w - 20}" height="${SUB_H - 4}" rx="6" fill="rgba(15,23,42,0.55)" stroke="${subPal.from}" stroke-opacity="0.6" stroke-width="1"/>
          <rect x="10" y="0" width="3" height="${SUB_H - 4}" rx="1.5" fill="${subPal.from}"/>
          <g transform="translate(28, ${(SUB_H - 4) / 2}) scale(0.55)">${subIconPaths}</g>
          <text x="46" y="${(SUB_H - 4) / 2 + 4}" fill="#e2e8f0" font-family="ui-monospace" font-size="11" font-weight="500">${escapeXml(s.label)}</text>
        </g>`;
      });
      nodesSvg += `<g transform="translate(${p.x},${p.y})">
        <rect width="${p.w}" height="${p.h}" rx="14" fill="url(#grad-${n.color})" filter="url(#shadow)" stroke="${palette.border}" stroke-width="1.4"/>
        <rect x="0" y="0" width="${p.w}" height="48" rx="14" fill="rgba(0,0,0,0.18)"/>
        <g transform="translate(28, 24)">${iconPaths}</g>
        <text x="${(p.w + 32) / 2}" y="28" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">${escapeXml(n.label)}</text>
        ${n.port ? `<text x="${p.w - 14}" y="28" text-anchor="end" fill="#fff" font-family="ui-monospace" font-size="9" opacity="0.85">${escapeXml(n.port)}</text>` : ""}
        <line x1="10" y1="48" x2="${p.w - 10}" y2="48" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>
        ${subsSvg}
      </g>`;
    }
  }

  // Legend
  let legendSvg = `<g transform="translate(60, ${totalHeight - 28})">`;
  legendSvg += `<text x="0" y="0" fill="#94a3b8" font-family="ui-monospace" font-size="9" font-weight="700" letter-spacing="2">LEGEND</text>`;
  let lx = 70;
  for (const c of usedColors) {
    const palette = COLOR_PALETTE[c] || COLOR_PALETTE.blue!;
    legendSvg += `<circle cx="${lx}" cy="-3" r="3" fill="${palette.from}"/><text x="${lx + 8}" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">${c}</text>`;
    lx += 70;
  }
  legendSvg += `</g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${totalWidth} ${totalHeight}" style="background:#0a0d14">
    <defs>${defs.join("")}</defs>
    <rect width="${totalWidth}" height="${totalHeight}" fill="url(#grid)"/>
    <text x="${totalWidth / 2}" y="40" text-anchor="middle" fill="#e2e8f0" font-family="ui-monospace" font-size="22" font-weight="bold" letter-spacing="3">${escapeXml(doc.title.toUpperCase())}</text>
    <text x="${totalWidth / 2}" y="62" text-anchor="middle" fill="#64748b" font-family="ui-monospace" font-size="11" letter-spacing="4">ARCHITECTURE · LIVE TRAFFIC FLOW</text>
    ${groupSvg}
    ${edgePaths.join("")}
    ${nodesSvg}
    ${trafficDots.join("")}
    ${legendSvg}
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
