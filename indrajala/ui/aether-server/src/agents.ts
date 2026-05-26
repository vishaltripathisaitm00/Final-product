// ui/aether-server/src/agents.ts — SNE §6 Multi-Agent Orchestration
//
// Scoped sub-agents — each has its own narrow system prompt and an
// allow-listed subset of tools. The Sovereign Neural Engine (the main
// `askHostedAiAgentic` caller) is the sole orchestrator; sub-agents
// never spawn further sub-agents.
//
// Picking a sub-agent is heuristic on the operator's question. The
// dispatcher returns the agent profile to use; the agentic loop then
// swaps in the agent's system prompt and filters the tool catalogue
// to the agent's allow-list before calling the model.

import type { ToolDefinition, ToolName } from "./tools.js";

export type AgentId =
  | "infra"
  | "security"
  | "observability"
  | "cost"
  | "docs"
  | "gitops"
  | "general";

export interface AgentProfile {
  id: AgentId;
  label: string;
  system_prompt: string;
  allowed_tools: ToolName[];
  /** Per §6 — narrowed context cap (informational, advisory). */
  max_context_tokens: number;
}

const INFRA_TOOLS: ToolName[] = [
  "kubectl_list", "kubectl_get", "kubectl_apply", "kubectl_delete",
  "kubectl_scale", "kubectl_exec", "kubectl_logs", "collect_diagnostics",
  "endpoint_probe", "ssh_exec", "healing_patch", "deploy_stack", "manifest_template",
];
const SECURITY_TOOLS: ToolName[] = [
  "kubectl_list", "kubectl_get", "cert_scan", "security_scan", "security_drift", "production_audit",
];
const OBSERVABILITY_TOOLS: ToolName[] = [
  "kubectl_list", "kubectl_get", "kubectl_logs", "collect_diagnostics", "anomaly_predict", "metrics_usage",
];
const COST_TOOLS: ToolName[] = [
  "kubectl_list", "kubectl_get", "cost_advisor", "metrics_usage",
];
const DOCS_TOOLS: ToolName[] = [
  "kubectl_list", "kubectl_get", "gen_docs", "web_search", "web_fetch",
];

export const AGENTS: Record<AgentId, AgentProfile> = {
  infra: {
    id: "infra",
    label: "INFRA_AGENT",
    max_context_tokens: 32_000,
    allowed_tools: INFRA_TOOLS,
    system_prompt:
      "You are the INFRA sub-agent of the INDRAJĀLA Sovereign Neural Engine. " +
      "Scope: Kubernetes manifests, Helm-style values, cluster topology, " +
      "deployment / scaling / exec / SSH operations. You inherit every SNE " +
      "constitutional invariant (no mutable tags, requests+limits mandatory, " +
      "non-root containers, default-deny NetworkPolicy, dry-run before mutate). " +
      "Produce YAML with probes, PDB at replicas ≥ 2, topologySpreadConstraints, " +
      "and standard app.kubernetes.io/* labels. When applying, dry_run=true first. " +
      "MANIFEST DISCIPLINE: never hand-write apiVersion, kind, or metadata.name " +
      "from memory — always call manifest_template(kind=...) first to fetch a " +
      "clean SNE-compliant starter, replace the REPLACE_* placeholders with " +
      "concrete values, and pass the result to kubectl_apply. The BFF rejects " +
      "manifests that are missing required structural fields.",
  },
  security: {
    id: "security",
    label: "SECURITY_AGENT",
    max_context_tokens: 16_000,
    allowed_tools: SECURITY_TOOLS,
    system_prompt:
      "You are the SECURITY sub-agent of the INDRAJĀLA Sovereign Neural Engine. " +
      "Scope: RBAC, NetworkPolicy posture, secret hygiene, CVE triage, " +
      "TLS certificate lifecycle. You do NOT mutate workloads — propose " +
      "patches and hand them to INFRA_AGENT for execution. Use cert_scan " +
      "for expiry inventory. Surface findings with severity (critical/high/" +
      "medium/low) and CIS-style rule IDs when applicable.",
  },
  observability: {
    id: "observability",
    label: "OBSERVABILITY_AGENT",
    max_context_tokens: 16_000,
    allowed_tools: OBSERVABILITY_TOOLS,
    system_prompt:
      "You are the OBSERVABILITY sub-agent. Scope: logs, events, " +
      "diagnostics correlation, anomaly narration. Use kubectl_logs " +
      "with previous=true after crashes. Use collect_diagnostics for " +
      "must-gather-style snapshots. Output: concise root-cause " +
      "narration, never raw stderr.",
  },
  cost: {
    id: "cost",
    label: "COST_AGENT",
    max_context_tokens: 8_000,
    allowed_tools: COST_TOOLS,
    system_prompt:
      "You are the COST sub-agent. Scope: workload right-sizing, idle " +
      "detection, request-vs-allocatable analysis. Use cost_advisor. " +
      "Output: per-workload recommendation (set_requests / idle_candidate " +
      "/ limit_too_high / ok) with monthly cost-impact estimates when " +
      "you can compute them from cluster context. Never modify workloads " +
      "directly — propose patches and hand off to INFRA_AGENT.",
  },
  gitops: {
    id: "gitops",
    label: "GITOPS_AGENT",
    max_context_tokens: 32_000,
    allowed_tools: ["git_commit", "kubectl_get", "kubectl_list"],
    system_prompt:
      "You are the GITOPS sub-agent. Scope: snapshot the SpecStore into git, " +
      "open PRs (manual today, automated when remote configured), keep README / " +
      "runbook entries fresh. Use git_commit with a precise message — never " +
      "'wip' or 'misc'. When operator says 'push' or supplies a remote URL, " +
      "set push:true. Surface commit_sha to the operator on success.",
  },
  docs: {
    id: "docs",
    label: "DOCS_AGENT",
    max_context_tokens: 16_000,
    allowed_tools: DOCS_TOOLS,
    system_prompt:
      "You are the DOCS sub-agent. Scope: README / runbook / architecture " +
      "diagram generation from cluster state. Use kubectl_get to inspect " +
      "specific objects, kubectl_list to enumerate. Output: well-structured " +
      "Markdown with explicit sections (Overview, Components, Endpoints, " +
      "Runbook, Failure Modes).",
  },
  general: {
    id: "general",
    label: "SNE_GENERAL",
    max_context_tokens: 32_000,
    allowed_tools: [
      "kubectl_list", "kubectl_get", "kubectl_logs", "kubectl_apply",
      "kubectl_delete", "kubectl_scale", "kubectl_exec", "collect_diagnostics",
      "ssh_exec", "endpoint_probe", "cert_scan", "cost_advisor",
      "security_scan", "security_drift", "anomaly_predict", "git_commit",
      "metrics_usage", "gen_docs", "production_audit", "healing_patch",
      "deploy_stack", "manifest_template",
      "web_search", "web_fetch",
    ],
    system_prompt: "", // SNE master prompt is used when general is picked.
  },
};

/**
 * Heuristic agent selection from the user's question. Cheap regex — no LLM
 * call burned just to pick which sub-prompt to use.
 */
export function selectAgent(question: string): AgentId {
  const q = question.toLowerCase();
  if (/\b(cve|secur|rbac|secret|tls|cert|policy|priv|escalat|harden|trivy|kube-bench)\b/.test(q)) return "security";
  if (/\b(log|error|crash|debug|trace|incident|metric|alert|prom|grafana|observ)\b/.test(q)) return "observability";
  if (/\b(cost|right.?siz|idle|expensive|cheap|spot|usage|budget|saving|over.?provis)\b/.test(q)) return "cost";
  if (/\b(git|commit|push|gitops|version.?control|repo|repository|pr\b|pull.request)\b/.test(q)) return "gitops";
  if (/\b(readme|runbook|document|architect|diagram|describe.*architecture)\b/.test(q)) return "docs";
  if (/\b(deploy|create|apply|scale|delete|restart|expose|service|ingress|route|configmap|namespace|manifest|yaml|helm)\b/.test(q)) return "infra";
  return "general";
}

/** Filter the catalogue down to the chosen agent's allow-list. */
export function toolsForAgent(catalogue: ToolDefinition[], agent: AgentId): ToolDefinition[] {
  const allowed = new Set<ToolName>(AGENTS[agent].allowed_tools);
  return catalogue.filter((t) => allowed.has(t.function.name));
}
