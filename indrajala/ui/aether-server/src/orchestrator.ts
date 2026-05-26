// ui/aether-server/src/orchestrator.ts — SNE multi-agent fan-out
//
// Decomposes a compound operator request into independent sub-tasks and
// fires each at the matching sub-agent in PARALLEL. Aggregates outputs
// into a single answer. The Sovereign Neural Engine spawns these — they
// never spawn each other (the §6 orchestration rule).
//
// Decomposition is intentionally cheap (regex-based clause split). A
// proper plan generation would itself burn an LLM call before doing real
// work — we want the parallel fan-out, not a planning round-trip.

import { askHostedAiAgentic, type AgenticAnswer } from "./aiEngine.js";
import { AGENTS, selectAgent, type AgentId } from "./agents.js";

export interface OrchestrationContext {
  platforms: Array<{ id: string; name: string; type: string; status: string }>;
  userToken?: string;
  /** Last 2 turns to replay for continuity. */
  sessionHistory?: Array<{ question: string; answer: string; tool_calls?: Array<{ name: string; arguments: unknown }> }>;
  crossSessionContext?: string;
  /** Operator-chosen autonomy:
   *  - "plan":        every mutation forced to dry_run=true regardless of args
   *  - "auto":        approval keyword required to apply mutations (default)
   *  - "full_access": approval-keyword check bypassed; constitutional invariants still apply
   */
  permissionMode?: "plan" | "auto" | "full_access";
}

export interface OrchestrationResult {
  /** Combined natural-language answer. */
  answer: string;
  /** All tool calls across every sub-agent. */
  tool_calls: AgenticAnswer["tool_calls"];
  /** Merged DAG. */
  dag: AgenticAnswer["dag"];
  /** Which sub-agents ran and what each produced. */
  sub_agents: Array<{ agent: AgentId; question: string; answer: string; latency_ms: number; tool_call_count: number; ok: boolean }>;
  provider: string;
  label: string;
  model: string;
  latency_ms: number;
  iterations: number;
  agent: string;
}

/**
 * Decompose `question` into 1..N sub-tasks. Returns one entry per logical
 * intent. When nothing splits cleanly, returns the original question.
 */
/**
 * Decompose only when the question is genuinely compound across DISTINCT
 * agent domains. A request like "remove deployment and redeploy nginx
 * and create svc" all belongs to one INFRA workflow — keep it single,
 * let one agentic loop see the whole picture. Decomposition was eating
 * latency budgets and routing related steps to disconnected sub-agents.
 */
function decompose(question: string): string[] {
  const trimmed = question.trim();
  // Sentence-boundary split + explicit `then` markers.
  const segments = trimmed
    .split(/\.\s+(?=[A-Z])|(?:\s*;\s*)|(?:\s+then\s+)/i)
    .map((s) => s.trim().replace(/^[,;.\s]+|[,;.\s]+$/g, ""))
    .filter((s) => s.length >= 12);

  if (segments.length < 2) return [trimmed];

  // Require distinct agent intents — otherwise it's a single workflow
  // even if the prose contains "and".
  const intentOf = (s: string): string => {
    const q = s.toLowerCase();
    if (/\b(secur|rbac|cve|cert|priv)/.test(q)) return "security";
    if (/\b(cost|right.?siz|idle|budget|spend|expensive)/.test(q)) return "cost";
    if (/\b(log|error|crash|trace|anomaly|observ)/.test(q)) return "observability";
    if (/\b(git|commit|push|repo|pr\b)/.test(q)) return "gitops";
    if (/\b(readme|runbook|document|diagram)/.test(q)) return "docs";
    return "infra";
  };
  const intents = new Set(segments.map(intentOf));
  if (intents.size <= 1) return [trimmed]; // single domain — don't fan out
  // Multiple distinct domains — fan out, but cap at 3.
  return segments.slice(0, 3);
}

/**
 * Run the SNE in fan-out mode. When `question` contains a single intent,
 * this is a no-op around `askHostedAiAgentic`. When it decomposes into
 * multiple intents, each fires in parallel and the orchestrator stitches
 * the answers together.
 */
export async function runOrchestration(
  question: string,
  ctx: OrchestrationContext,
  providerValue?: string,
): Promise<OrchestrationResult | null> {
  const subQuestions = decompose(question);
  // Single-intent — delegate to the existing solo path.
  if (subQuestions.length <= 1) {
    const single = await askHostedAiAgentic(question, ctx, providerValue);
    if (!single) return null;
    return {
      ...single,
      sub_agents: [{
        agent: (single.agent as AgentId) ?? "general",
        question,
        answer: single.answer,
        latency_ms: single.latency_ms,
        tool_call_count: single.tool_calls.length,
        ok: true,
      }],
    };
  }

  // Compound — assign each fragment to the best-matching sub-agent and
  // fan out. Promise.all so the slowest agent dominates total latency.
  const started = Date.now();
  const subTasks = subQuestions.map((sq) => {
    const agent = selectAgent(sq);
    return { agent, question: sq };
  });
  const promises = subTasks.map((task) => askHostedAiAgentic(task.question, ctx, providerValue));
  const settled = await Promise.allSettled(promises);

  const subAgents: OrchestrationResult["sub_agents"] = [];
  const aggregatedToolCalls: AgenticAnswer["tool_calls"] = [];
  const aggregatedDag: AgenticAnswer["dag"] = [];
  const parts: string[] = [];
  let totalIterations = 0;
  let firstAnswer: AgenticAnswer | null = null;

  for (let i = 0; i < settled.length; i++) {
    const task = subTasks[i]!;
    const r = settled[i]!;
    if (r.status === "fulfilled" && r.value) {
      firstAnswer = firstAnswer ?? r.value;
      subAgents.push({
        agent: task.agent,
        question: task.question,
        answer: r.value.answer,
        latency_ms: r.value.latency_ms,
        tool_call_count: r.value.tool_calls.length,
        ok: true,
      });
      aggregatedToolCalls.push(...r.value.tool_calls);
      aggregatedDag.push(...r.value.dag);
      totalIterations += r.value.iterations;
      parts.push(`### ${AGENTS[task.agent].label}\n${r.value.answer}`);
    } else {
      const err = r.status === "rejected" ? String(r.reason) : "no_answer";
      subAgents.push({
        agent: task.agent,
        question: task.question,
        answer: `(failed: ${err.slice(0, 200)})`,
        latency_ms: 0,
        tool_call_count: 0,
        ok: false,
      });
      parts.push(`### ${AGENTS[task.agent].label}\n_Sub-task failed: ${err.slice(0, 200)}_`);
    }
  }

  if (!firstAnswer) return null;

  const combined = parts.join("\n\n");
  return {
    answer: combined,
    tool_calls: aggregatedToolCalls,
    dag: aggregatedDag,
    sub_agents: subAgents,
    provider: firstAnswer.provider,
    label: firstAnswer.label,
    model: firstAnswer.model,
    latency_ms: Date.now() - started,
    iterations: totalIterations,
    agent: "ORCHESTRATOR",
  };
}
