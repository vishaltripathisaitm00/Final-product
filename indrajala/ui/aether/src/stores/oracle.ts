/**
 * oracle.ts — Legend-State observable store for Oracle Command Center.
 *
 * Provides fine-grained reactivity for 60fps updates on streaming data.
 * Complements the existing zustand `useConversations` store — this store
 * manages transient UI state (streaming, reasoning, panels) while
 * conversations manages persistent thread data.
 */

import { observable } from "@legendapp/state";

// ── Types ──────────────────────────────────────────────────────────────

export type NeuralCoreState = "idle" | "thinking" | "success" | "error";
export type ActivePanel = "none" | "artifacts" | "approvals" | "fleet" | "workflow";
export type CentralView = "chat" | "neural-core";

export interface OracleToolCall {
  id: string;
  name: string;
  status: "pending" | "running" | "success" | "error";
  arguments?: unknown;
  result?: string;
  startedAt: number;
  completedAt?: number;
  durationMs?: number;
}

export interface OraclePlanStep {
  id: string;
  icon: "discover" | "plan" | "execute" | "verify";
  title: string;
  status: "pending" | "running" | "done" | "error";
  detail?: string;
}

export interface AgentInfo {
  id: string;
  name: string;
  role: string;
  status: "idle" | "active" | "completed" | "error";
  lastAction?: string;
  toolCalls: number;
}

export interface TickerEvent {
  id: string;
  text: string;
  agent?: string;
  timestamp: number;
}

// ── Observable store ───────────────────────────────────────────────────

export const oracle$ = observable({
  /** Is the AI currently streaming a response? */
  streaming: false,

  /** Current chain-of-thought text being streamed */
  reasoning: "" as string,

  /** Is the reasoning panel auto-opened? */
  reasoningOpen: false,

  /** Timestamp when streaming started */
  streamStartedAt: null as number | null,

  /** Currently active tool calls in the stream */
  activeToolCalls: [] as OracleToolCall[],

  /** Agent plan steps (LivePlanTrail data) */
  planSteps: [] as OraclePlanStep[],

  /** Active agents in the current session */
  agents: [] as AgentInfo[],

  /** Neural core visual state */
  neuralCoreState: "idle" as NeuralCoreState,

  /** Which view is shown in the central area */
  centralView: "chat" as CentralView,

  /** Which panel is open on the right */
  activePanel: "none" as ActivePanel,

  /** Is the command palette open? */
  commandPaletteOpen: false,

  /** Live ticker events */
  tickerEvents: [] as TickerEvent[],

  /** System vitals (top bar) */
  vitals: {
    cpuPercent: 0,
    memPercent: 0,
    agentCount: 0,
    activeTools: 0,
  },
});

// ── Actions ────────────────────────────────────────────────────────────

/** Start a new streaming session */
export function oracleStreamStart(): void {
  oracle$.streaming.set(true);
  oracle$.reasoning.set("");
  oracle$.reasoningOpen.set(true);
  oracle$.streamStartedAt.set(Date.now());
  oracle$.neuralCoreState.set("thinking");
  oracle$.activeToolCalls.set([]);
  oracle$.planSteps.set([]);
}

/** Append reasoning text */
export function oracleAppendReasoning(text: string): void {
  oracle$.reasoning.set((prev) => prev + text);
}

/** Register a tool call start */
export function oracleToolCallStart(name: string, args?: unknown): void {
  const id = `tc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  oracle$.activeToolCalls.push({
    id,
    name,
    status: "running",
    arguments: args,
    startedAt: Date.now(),
  });
  oracle$.vitals.activeTools.set((n) => n + 1);

  // Add ticker event
  oracleAddTickerEvent(`Calling ${name}...`, name);
}

/** Complete a tool call */
export function oracleToolCallEnd(name: string, result?: string, ok = true): void {
  const calls = oracle$.activeToolCalls.peek();
  const idx = calls.findIndex((tc) => tc.name === name && tc.status === "running");
  if (idx >= 0) {
    (oracle$.activeToolCalls[idx] as any).status.set(ok ? "success" : "error");
    (oracle$.activeToolCalls[idx] as any).result.set(result);
    (oracle$.activeToolCalls[idx] as any).completedAt.set(Date.now());
    const started = (oracle$.activeToolCalls[idx] as any).startedAt.peek();
    (oracle$.activeToolCalls[idx] as any).durationMs.set(Date.now() - started);
  }
  oracle$.vitals.activeTools.set((n) => Math.max(0, n - 1));

  oracleAddTickerEvent(
    ok ? `${name} completed` : `${name} failed`,
    name,
  );
}

/** End streaming */
export function oracleStreamEnd(success = true): void {
  oracle$.streaming.set(false);
  oracle$.neuralCoreState.set(success ? "success" : "error");
  oracle$.streamStartedAt.set(null);

  // Auto-close reasoning panel after 1.5s
  setTimeout(() => {
    oracle$.reasoningOpen.set(false);
  }, 1500);

  // Reset neural core to idle after 3s
  setTimeout(() => {
    oracle$.neuralCoreState.set("idle");
  }, 3000);
}

/** Add agent info */
export function oracleSetAgent(name: string, role: string): void {
  const agents = oracle$.agents.peek();
  const existing = agents.findIndex((a) => a.name === name);
  if (existing >= 0) {
    (oracle$.agents[existing] as any).status.set("active");
    (oracle$.agents[existing] as any).lastAction.set(`Activated at ${new Date().toLocaleTimeString()}`);
  } else {
    oracle$.agents.push({
      id: `agent_${Date.now()}`,
      name,
      role,
      status: "active",
      lastAction: `Selected at ${new Date().toLocaleTimeString()}`,
      toolCalls: 0,
    });
  }
  oracle$.vitals.agentCount.set(oracle$.agents.peek().length);

  oracleAddTickerEvent(`Agent "${name}" activated (${role})`, name);
}

/** Add plan step */
export function oracleAddPlanStep(title: string, icon: OraclePlanStep["icon"] = "execute"): void {
  oracle$.planSteps.push({
    id: `step_${Date.now()}`,
    icon,
    title,
    status: "running",
  });
}

/** Update plan step status */
export function oracleUpdatePlanStep(index: number, status: OraclePlanStep["status"], detail?: string): void {
  const steps = oracle$.planSteps.peek();
  if (index >= 0 && index < steps.length) {
    (oracle$.planSteps[index] as any).status.set(status);
    if (detail) (oracle$.planSteps[index] as any).detail.set(detail);
  }
}

/** Add ticker event */
export function oracleAddTickerEvent(text: string, agent?: string): void {
  const event: TickerEvent = {
    id: `tick_${Date.now()}`,
    text,
    agent,
    timestamp: Date.now(),
  };
  oracle$.tickerEvents.push(event);
  // Keep last 50
  const events = oracle$.tickerEvents.peek();
  if (events.length > 50) {
    oracle$.tickerEvents.set(events.slice(-50));
  }
}

/** Toggle command palette */
export function oracleToggleCommandPalette(): void {
  oracle$.commandPaletteOpen.set((open) => !open);
}

/** Set active right panel */
export function oracleSetPanel(panel: ActivePanel): void {
  oracle$.activePanel.set(panel);
}

/** Toggle central view between chat and neural core */
export function oracleToggleCentralView(): void {
  oracle$.centralView.set((v) => (v === "chat" ? "neural-core" : "chat"));
}

/** Reset entire oracle state (new session) */
export function oracleReset(): void {
  oracle$.streaming.set(false);
  oracle$.reasoning.set("");
  oracle$.reasoningOpen.set(false);
  oracle$.streamStartedAt.set(null);
  oracle$.activeToolCalls.set([]);
  oracle$.planSteps.set([]);
  oracle$.agents.set([]);
  oracle$.neuralCoreState.set("idle");
  oracle$.commandPaletteOpen.set(false);
  oracle$.vitals.set({ cpuPercent: 0, memPercent: 0, agentCount: 0, activeTools: 0 });
}
