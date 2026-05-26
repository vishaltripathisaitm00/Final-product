import { create } from "zustand";

export type AppMode =
  | "SENTINEL"    // idle — NeuralLattice full viewport
  | "INVESTIGATE" // Oracle active — chat + reasoning visualizer
  | "OBSERVE"     // Dashboard — widget grid
  | "HEAL"        // Agent executing — plan trail + approval
  | "COMMAND";    // Terminal / Automation / Governance

export type CommandSubMode = "terminal" | "automation" | "governance" | "documentation";

interface ModeState {
  mode: AppMode;
  prevMode: AppMode;
  commandSubMode: CommandSubMode;
  sidebarExpanded: boolean;
  setMode: (m: AppMode) => void;
  setCommandSubMode: (sub: CommandSubMode) => void;
  setSidebarExpanded: (v: boolean) => void;
  toggleSidebar: () => void;
}

const root = typeof document !== "undefined" ? document.documentElement : null;

export const useModeStore = create<ModeState>((set, get) => ({
  mode: "SENTINEL",
  prevMode: "SENTINEL",
  commandSubMode: "terminal",
  // Sidebar expanded only in OBSERVE and COMMAND modes by default
  sidebarExpanded: false,

  setMode: (m) => {
    const prev = get().mode;
    if (prev === m) return;
    root?.setAttribute("data-app-mode", m);
    // Auto-manage sidebar expansion per mode spec
    const expanded = m === "OBSERVE" || m === "COMMAND";
    root?.setAttribute("data-sidebar", expanded ? "expanded" : "collapsed");
    set({ mode: m, prevMode: prev, sidebarExpanded: expanded });
  },

  setCommandSubMode: (sub) => set({ commandSubMode: sub }),

  setSidebarExpanded: (v) => {
    root?.setAttribute("data-sidebar", v ? "expanded" : "collapsed");
    set({ sidebarExpanded: v });
  },

  toggleSidebar: () => {
    const next = !get().sidebarExpanded;
    root?.setAttribute("data-sidebar", next ? "expanded" : "collapsed");
    set({ sidebarExpanded: next });
  },
}));
