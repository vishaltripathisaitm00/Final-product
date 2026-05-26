// ui/aether/src/lib/terminal-store.ts — INDRAJĀLA
//! Persistent state for the enterprise terminal workspace.
//!
//! Holds the list of open SSH sessions, the active tab, layout flags, and a
//! single command palette open/close switch. Persisted to localStorage so a
//! refresh keeps the workspace exactly where the operator left it.

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SessionStatus = "connecting" | "open" | "disconnected" | "closed" | "error";

/** Coarse risk class derived from the platform/node labels — drives chrome tint. */
export type RiskClass = "prod" | "staging" | "dev" | "unknown";

export interface TerminalTab {
  /** Server-issued session UUID (set when /api/v1/terminal/sessions returns). */
  id: string;
  /** Operator-editable label shown on the tab. Defaults to `username@host`. */
  label: string;
  sshConnectionId: string;
  nodeId: string;
  platform: string;
  /** Last known connection status; updated by the WebSocket bridge. */
  status: SessionStatus;
  /** Tag set on the node (e.g. `indrajala.io/env=production`) when known. */
  risk: RiskClass;
  /** ISO timestamp of last status change, used for the status bar. */
  updatedAt: string;
  /** Live ping latency in ms — updated by the bridge's ping/pong loop. */
  latencyMs: number | null;
}

export type DrawerKind = "ssh" | "hardening" | "reports" | null;

interface TerminalState {
  tabs: TerminalTab[];
  activeId: string | null;
  paletteOpen: boolean;
  pickerOpen: boolean;
  pasteGuardEnabled: boolean;
  drawer: DrawerKind;

  // ── actions ─────────────────────────────────────────────────────────────
  upsertTab: (tab: TerminalTab) => void;
  patchTab: (id: string, patch: Partial<TerminalTab>) => void;
  removeTab: (id: string) => void;
  setActive: (id: string | null) => void;
  renameTab: (id: string, label: string) => void;
  togglePalette: (open?: boolean) => void;
  togglePicker: (open?: boolean) => void;
  setPasteGuard: (on: boolean) => void;
  setDrawer: (kind: DrawerKind) => void;
}

/** Single source of truth — persisted under `aether.terminal.v1`. */
export const useTerminalStore = create<TerminalState>()(
  persist(
    (set) => ({
      tabs: [],
      activeId: null,
      paletteOpen: false,
      pickerOpen: false,
      pasteGuardEnabled: true,
      drawer: null,

      upsertTab: (tab) =>
        set((s) => {
          const i = s.tabs.findIndex((t) => t.id === tab.id);
          const next = i >= 0 ? s.tabs.map((t, idx) => (idx === i ? tab : t)) : [...s.tabs, tab];
          return { tabs: next, activeId: s.activeId ?? tab.id };
        }),

      patchTab: (id, patch) =>
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t,
          ),
        })),

      removeTab: (id) =>
        set((s) => {
          const next = s.tabs.filter((t) => t.id !== id);
          const active = s.activeId === id ? (next[next.length - 1]?.id ?? null) : s.activeId;
          return { tabs: next, activeId: active };
        }),

      setActive: (id) => set({ activeId: id }),
      renameTab: (id, label) =>
        set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, label } : t)) })),
      togglePalette: (open) =>
        set((s) => ({ paletteOpen: typeof open === "boolean" ? open : !s.paletteOpen })),
      togglePicker: (open) =>
        set((s) => ({ pickerOpen: typeof open === "boolean" ? open : !s.pickerOpen })),
      setPasteGuard: (on) => set({ pasteGuardEnabled: on }),
      setDrawer: (kind) => set({ drawer: kind }),
    }),
    {
      name: "aether.terminal.v1",
      // Only persist the durable bits — leave UI toggles in memory.
      partialize: (s) => ({
        tabs: s.tabs.map((t) => ({ ...t, status: "closed" as const, latencyMs: null })),
        activeId: s.activeId,
        pasteGuardEnabled: s.pasteGuardEnabled,
      }),
    },
  ),
);

/** Derive risk class from a platform / label string. Pure helper. */
export function classifyRisk(platform: string, labels?: Record<string, string>): RiskClass {
  const env = (labels?.["indrajala.io/env"] ?? labels?.env ?? "").toLowerCase();
  if (env === "production" || env === "prod") return "prod";
  if (env === "staging" || env === "stage") return "staging";
  if (env === "dev" || env === "development" || env === "qa" || env === "test") return "dev";
  // platform-name heuristic as final fallback
  const lc = platform.toLowerCase();
  if (lc.includes("prod")) return "prod";
  if (lc.includes("stag")) return "staging";
  if (lc.includes("dev") || lc.includes("test")) return "dev";
  return "unknown";
}

/** Tailwind-friendly CSS classes per risk class — used for chrome tint. */
export const RISK_THEME: Readonly<Record<RiskClass, { ring: string; chip: string; label: string }>> =
  Object.freeze({
    prod:    { ring: "ring-rose-500/60",    chip: "bg-rose-700/40 text-rose-100 border-rose-500/50",       label: "PROD" },
    staging: { ring: "ring-amber-500/60",   chip: "bg-amber-700/40 text-amber-100 border-amber-500/50",    label: "STAGING" },
    dev:     { ring: "ring-emerald-500/40", chip: "bg-emerald-700/40 text-emerald-100 border-emerald-500/50", label: "DEV" },
    unknown: { ring: "ring-slate-500/30",   chip: "bg-slate-700/40 text-slate-200 border-slate-500/40",    label: "UNKNOWN" },
  });
