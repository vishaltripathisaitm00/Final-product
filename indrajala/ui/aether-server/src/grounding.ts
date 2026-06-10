/* ───────────────────────────────────────────────────────────────────────────
 * Grounding Gate — 100% accurate, no-assumption answers for infra questions.
 * ───────────────────────────────────────────────────────────────────────────
 * Natural-language questions about live cluster state ("how many namespaces?",
 * "list nodes", "any failing pods?") must NEVER be answered from the model's
 * guess. This module intercepts such questions, maps each to a REAL read-only
 * command, and composes the answer from the ACTUAL command output — counts are
 * computed in code (line counts), not by an LLM. If the real fetch fails (no
 * cluster / no kubectl), we say so honestly instead of fabricating a number.
 *
 * Design contract: a grounded answer always reflects reality or admits it
 * couldn't fetch — it never invents data.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface GroundingIntent {
  /** stable id for telemetry */
  name: string;
  /** matches the natural-language question */
  match: RegExp;
  /** the read-only command to run for ground truth (supports {{ns}} capture) */
  command: (m: RegExpMatchArray) => string;
  /** compose the final answer from REAL output */
  format: (out: { stdout: string; stderr: string; exit_code: number }, m: RegExpMatchArray) => string;
}

/** Count non-empty, non-header data rows from `--no-headers` output. */
function countRows(stdout: string): number {
  return stdout.split("\n").map((l) => l.trim()).filter((l) => l.length > 0).length;
}

/** Render a fenced table block from raw kubectl table output. */
function asTable(stdout: string): string {
  const trimmed = stdout.trim();
  if (!trimmed) return "_(no resources found)_";
  return "```\n" + trimmed + "\n```";
}

const NS_CAP = /(?:namespace|ns)\s+["']?([a-z0-9][a-z0-9-]*)["']?|["']?([a-z0-9][a-z0-9-]*)["']?\s+namespace/i;
function nsFrom(prompt: string): string | null {
  const m = prompt.match(NS_CAP);
  const v = m?.[1] || m?.[2];
  // ignore the literal word patterns so "in the namespace" doesn't capture "the"
  if (!v || ["the", "a", "my", "this", "that", "all", "any", "each"].includes(v.toLowerCase())) return null;
  return v;
}

/** Ordered list of grounding intents. First match wins. */
export const GROUNDING_INTENTS: GroundingIntent[] = [
  // ── namespaces ───────────────────────────────────────────────────────────
  {
    name: "namespace_count",
    match: /\b(how\s+many|number\s+of|count\s+(?:of\s+)?|total\s+(?:number\s+of\s+)?)\s*(namespaces?|ns)\b/i,
    command: () => "kubectl get ns --no-headers",
    format: (o) => {
      if (o.exit_code !== 0) return `⚠️ Could not read namespaces from the cluster — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const n = countRows(o.stdout);
      return `**${n}** namespaces in the cluster.\n\n_Source of truth: \`kubectl get ns\` (counted ${n} rows, just now)._`;
    },
  },
  {
    name: "namespace_list",
    match: /\b(list|show|what(?:'s| are| is)?|display|get)\s+(?:me\s+|us\s+)?(?:the\s+|all\s+(?:the\s+)?|my\s+)?(namespaces?|ns)\b/i,
    command: () => "kubectl get ns",
    format: (o) => o.exit_code !== 0
      ? `⚠️ Could not list namespaces — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``
      : `Namespaces in the cluster (live):\n\n${asTable(o.stdout)}\n\n_**${countRows(o.stdout) - 1}** namespaces (from \`kubectl get ns\`)._`,
  },
  // ── pods ─────────────────────────────────────────────────────────────────
  {
    name: "pod_count",
    match: /\b(how\s+many|number\s+of|count\s+(?:of\s+)?|total\s+(?:number\s+of\s+)?)\s*pods?\b/i,
    command: (m) => { const ns = nsFrom(m.input || ""); return ns ? `kubectl get pods -n ${ns} --no-headers` : "kubectl get pods -A --no-headers"; },
    format: (o, m) => {
      if (o.exit_code !== 0) return `⚠️ Could not read pods — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const ns = nsFrom(m.input || "");
      const n = countRows(o.stdout);
      return `**${n}** pods${ns ? ` in namespace \`${ns}\`` : " across all namespaces"}.\n\n_Source: \`kubectl get pods${ns ? ` -n ${ns}` : " -A"}\` (counted just now)._`;
    },
  },
  {
    name: "pod_unhealthy",
    match: /\b(failing|failed|crash(?:ing|loop)?|unhealthy|not\s+running|pending|error(?:ed)?|broken)\s+pods?\b|\bpods?\s+(?:that\s+are\s+)?(?:failing|crashing|unhealthy|not\s+running|pending)\b/i,
    command: () => "kubectl get pods -A --no-headers --field-selector=status.phase!=Running,status.phase!=Succeeded",
    format: (o) => {
      if (o.exit_code !== 0) return `⚠️ Could not query pod health — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const n = countRows(o.stdout);
      if (n === 0) return `✅ **0** pods are unhealthy — every pod is Running or Succeeded.\n\n_Source: \`kubectl get pods -A\` (live)._`;
      return `⚠️ **${n}** pod(s) not in a healthy state:\n\n${asTable(o.stdout)}\n\n_Source: \`kubectl get pods -A --field-selector=status.phase!=Running\`._`;
    },
  },
  {
    name: "pod_list",
    match: /\b(list|show|get|display)\s+(?:me\s+|us\s+)?(?:the\s+|all\s+(?:the\s+)?|my\s+|running\s+)?pods?\b/i,
    command: (m) => { const ns = nsFrom(m.input || ""); return ns ? `kubectl get pods -n ${ns}` : "kubectl get pods -A"; },
    format: (o, m) => {
      if (o.exit_code !== 0) return `⚠️ Could not list pods — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const ns = nsFrom(m.input || "");
      return `Pods${ns ? ` in \`${ns}\`` : " (all namespaces)"} — live:\n\n${asTable(o.stdout)}\n\n_**${Math.max(0, countRows(o.stdout) - 1)}** pods (from \`kubectl get pods${ns ? ` -n ${ns}` : " -A"}\`)._`;
    },
  },
  // ── nodes ────────────────────────────────────────────────────────────────
  {
    name: "node_count",
    match: /\b(how\s+many|number\s+of|count\s+(?:of\s+)?|total\s+(?:number\s+of\s+)?)\s*(nodes?|workers?|machines?)\b/i,
    command: () => "kubectl get nodes --no-headers",
    format: (o) => o.exit_code !== 0
      ? `⚠️ Could not read nodes — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``
      : `**${countRows(o.stdout)}** nodes in the cluster.\n\n_Source: \`kubectl get nodes\` (counted just now)._`,
  },
  {
    name: "node_list",
    match: /\b(list|show|get|display)\s+(?:me\s+|us\s+)?(?:the\s+|all\s+(?:the\s+)?|my\s+)?(nodes?|workers?)\b/i,
    command: () => "kubectl get nodes -o wide",
    format: (o) => o.exit_code !== 0
      ? `⚠️ Could not list nodes — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``
      : `Cluster nodes (live):\n\n${asTable(o.stdout)}\n\n_**${Math.max(0, countRows(o.stdout) - 1)}** nodes (from \`kubectl get nodes\`)._`,
  },
  // ── deployments / services ────────────────────────────────────────────────
  {
    name: "deployment_count",
    match: /\b(how\s+many|number\s+of|count\s+(?:of\s+)?|total)\s*(deployments?|deploys?)\b/i,
    command: (m) => { const ns = nsFrom(m.input || ""); return ns ? `kubectl get deploy -n ${ns} --no-headers` : "kubectl get deploy -A --no-headers"; },
    format: (o, m) => {
      if (o.exit_code !== 0) return `⚠️ Could not read deployments — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const ns = nsFrom(m.input || "");
      return `**${countRows(o.stdout)}** deployments${ns ? ` in \`${ns}\`` : " across all namespaces"}.\n\n_Source: \`kubectl get deploy${ns ? ` -n ${ns}` : " -A"}\`._`;
    },
  },
  {
    name: "service_count",
    match: /\b(how\s+many|number\s+of|count\s+(?:of\s+)?|total)\s*(services?|svc)\b/i,
    command: (m) => { const ns = nsFrom(m.input || ""); return ns ? `kubectl get svc -n ${ns} --no-headers` : "kubectl get svc -A --no-headers"; },
    format: (o, m) => {
      if (o.exit_code !== 0) return `⚠️ Could not read services — I will not guess.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const ns = nsFrom(m.input || "");
      return `**${countRows(o.stdout)}** services${ns ? ` in \`${ns}\`` : " across all namespaces"}.\n\n_Source: \`kubectl get svc${ns ? ` -n ${ns}` : " -A"}\`._`;
    },
  },
  // ── cluster status ─────────────────────────────────────────────────────────
  {
    name: "cluster_status",
    match: /\b(cluster\s+(status|info(?:rmation)?|health|overview)|is\s+(?:the\s+)?cluster\s+(?:ok|healthy|up)|cluster-info)\b/i,
    command: () => "kubectl get nodes --no-headers",
    format: (o) => {
      if (o.exit_code !== 0) return `⚠️ Could not reach the cluster — I will not guess its status.\n\n\`\`\`\n${(o.stderr || o.stdout).trim().slice(0, 400)}\n\`\`\``;
      const lines = o.stdout.split("\n").map((l) => l.trim()).filter(Boolean);
      const ready = lines.filter((l) => /\bReady\b/.test(l) && !/NotReady/.test(l)).length;
      const total = lines.length;
      return `Cluster reachable. **${ready}/${total}** nodes Ready.\n\n${asTable(o.stdout)}\n\n_Source: \`kubectl get nodes\` (live)._`;
    },
  },
];

export interface GroundingMatch {
  intent: GroundingIntent;
  command: string;
  matchArray: RegExpMatchArray;
}

/** Returns the first matching grounding intent (with its concrete command), or null. */
export function detectGrounding(prompt: string): GroundingMatch | null {
  const p = prompt.trim();
  // Only ground reasonably short, question-like infra prompts (avoid long essays).
  if (p.length > 240) return null;
  for (const intent of GROUNDING_INTENTS) {
    const m = p.match(intent.match);
    if (m) {
      // attach the full input so command()/format() can read namespace captures
      (m as RegExpMatchArray).input = p;
      return { intent, command: intent.command(m), matchArray: m };
    }
  }
  return null;
}
