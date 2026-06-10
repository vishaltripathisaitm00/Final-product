/* ───────────────────────────────────────────────────────────────────────────
 * Agent Trust — real, earned trust scores from actual action outcomes.
 * ───────────────────────────────────────────────────────────────────────────
 * Records every agent action (tool execution / command) with its outcome, then
 * derives a trust score + tier from the REAL success history — not invented
 * numbers. Also keeps a rolling policy-event log (promotions, demotions,
 * violations) emitted when an agent's score crosses a tier boundary or fails.
 *
 * File-backed at ~/.indrajala/agent-trust.json so trust persists across restarts.
 * ─────────────────────────────────────────────────────────────────────────── */

import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export type TrustTier = "AUTONOMOUS" | "TRUSTED" | "SUPERVISED" | "RESTRICTED" | "UNTRUSTED";

interface AgentRecord {
  agentId: string;
  label: string;
  actions: number;
  successes: number;
  failures: number;
  lastSeen: string;          // ISO
  tier: TrustTier;
  specialization?: string;
}
interface PolicyEvent {
  id: string;
  timestamp: string;
  type: "promotion" | "demotion" | "violation" | "approval" | "policy_change";
  agentId: string;
  description: string;
  severity: "info" | "warning" | "critical";
}
interface TrustStore {
  agents: Record<string, AgentRecord>;
  events: PolicyEvent[];     // newest first, capped
}

const FILE = path.join(os.homedir(), ".indrajala", "agent-trust.json");
const MAX_EVENTS = 200;
let _store: TrustStore | null = null;
let _writeTimer: NodeJS.Timeout | null = null;

async function load(): Promise<TrustStore> {
  if (_store) return _store;
  try {
    _store = JSON.parse(await fs.readFile(FILE, "utf8")) as TrustStore;
    if (!_store.agents) _store.agents = {};
    if (!_store.events) _store.events = [];
  } catch {
    _store = { agents: {}, events: [] };
  }
  return _store;
}

function scheduleWrite() {
  if (_writeTimer) return;
  _writeTimer = setTimeout(async () => {
    _writeTimer = null;
    try {
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(FILE, JSON.stringify(_store), "utf8");
    } catch { /* best-effort persistence */ }
  }, 1500);
}

/** Trust score (0..100) from real history: success rate weighted by volume so a
 *  3/3 agent isn't trusted as much as a 950/1000 one. */
function scoreFor(r: AgentRecord): number {
  if (r.actions === 0) return 30;
  const rate = r.successes / r.actions;
  const volumeConfidence = Math.min(1, r.actions / 200); // ramps to full trust over 200 actions
  return Math.round(Math.max(5, Math.min(99, rate * 100 * (0.55 + 0.45 * volumeConfidence))));
}
function tierFor(score: number): TrustTier {
  if (score >= 90) return "AUTONOMOUS";
  if (score >= 75) return "TRUSTED";
  if (score >= 50) return "SUPERVISED";
  if (score >= 25) return "RESTRICTED";
  return "UNTRUSTED";
}

function pushEvent(s: TrustStore, ev: Omit<PolicyEvent, "id" | "timestamp">) {
  s.events.unshift({ id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, timestamp: new Date().toISOString(), ...ev });
  if (s.events.length > MAX_EVENTS) s.events.length = MAX_EVENTS;
}

/** Record a single agent action outcome. Call this wherever an agent acts. */
export async function recordAgentAction(opts: {
  agentId: string; label?: string; ok: boolean; specialization?: string; detail?: string;
}): Promise<void> {
  const s = await load();
  const id = opts.agentId || "orchestrator";
  const rec = s.agents[id] ?? (s.agents[id] = {
    agentId: id, label: opts.label ?? id, actions: 0, successes: 0, failures: 0,
    lastSeen: new Date().toISOString(), tier: "SUPERVISED", specialization: opts.specialization,
  });
  if (opts.label) rec.label = opts.label;
  if (opts.specialization) rec.specialization = opts.specialization;
  rec.actions++;
  if (opts.ok) rec.successes++; else rec.failures++;
  rec.lastSeen = new Date().toISOString();

  const prevTier = rec.tier;
  const score = scoreFor(rec);
  const newTier = tierFor(score);
  rec.tier = newTier;

  // Emit real policy events on tier transitions + failures.
  const ORDER: TrustTier[] = ["UNTRUSTED", "RESTRICTED", "SUPERVISED", "TRUSTED", "AUTONOMOUS"];
  if (newTier !== prevTier && rec.actions > 3) {
    const promoted = ORDER.indexOf(newTier) > ORDER.indexOf(prevTier);
    pushEvent(s, {
      type: promoted ? "promotion" : "demotion",
      agentId: id,
      description: `${rec.label} ${promoted ? "promoted to" : "demoted to"} ${newTier} (trust ${score}% over ${rec.actions} actions)`,
      severity: promoted ? "info" : "warning",
    });
  }
  if (!opts.ok && opts.detail) {
    pushEvent(s, { type: "violation", agentId: id, description: `${rec.label} action failed: ${opts.detail.slice(0, 120)}`, severity: "warning" });
  }
  scheduleWrite();
}

/** Snapshot for the governance dashboard — real trust cards + event log. */
export async function getAgentTrust(): Promise<{
  agents: Array<{ agentId: string; displayName: string; tier: TrustTier; trustScore: number; actionsExecuted: number; successRate: number; specialization: string; lastSeen: string }>;
  events: PolicyEvent[];
  totals: { actions: number; successRate: number };
}> {
  const s = await load();
  const agents = Object.values(s.agents).map((r) => ({
    agentId: r.agentId,
    displayName: r.label,
    tier: tierFor(scoreFor(r)),
    trustScore: scoreFor(r),
    actionsExecuted: r.actions,
    successRate: r.actions ? Math.round((r.successes / r.actions) * 1000) / 10 : 0,
    specialization: r.specialization ?? "General",
    lastSeen: r.lastSeen,
  })).sort((a, b) => b.trustScore - a.trustScore);
  const totalActions = agents.reduce((n, a) => n + a.actionsExecuted, 0);
  const totalSucc = Object.values(s.agents).reduce((n, r) => n + r.successes, 0);
  return {
    agents,
    events: s.events.slice(0, 50),
    totals: { actions: totalActions, successRate: totalActions ? Math.round((totalSucc / totalActions) * 1000) / 10 : 0 },
  };
}
