import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type Theme = "dark" | "light";
export type RailMode = "collapsed" | "expanded";
export type DrawerMode = "open" | "closed";
export type PermissionMode = "plan" | "auto" | "full_access";

interface UIState {
  theme: Theme;
  railPinned: boolean;
  drawer: DrawerMode;
  rightPanelOpen: boolean;
  density: "comfortable" | "compact";
  motion: "full" | "reduced";
  apiBase: string;
  voicePreset: string;
  voicePitch: number;
  voiceRate: number;
  permissionMode: PermissionMode;
  setTheme: (t: Theme) => void;
  toggleTheme: (origin?: { x: number; y: number }) => void;
  setRailPinned: (b: boolean) => void;
  setDrawer: (d: DrawerMode) => void;
  setRightPanelOpen: (b: boolean) => void;
  setDensity: (d: "comfortable" | "compact") => void;
  setMotion: (m: "full" | "reduced") => void;
  setApiBase: (s: string) => void;
  setVoicePreset: (s: string) => void;
  setVoicePitch: (n: number) => void;
  setVoiceRate: (n: number) => void;
  setPermissionMode: (m: PermissionMode) => void;
}

const root = typeof document !== "undefined" ? document.documentElement : null;

// Immediately stamp default data-* attributes so CSS grid selectors fire on
// first render, before the persist middleware has rehydrated from localStorage.
if (root) {
  if (!root.hasAttribute("data-drawer"))  root.setAttribute("data-drawer",  "closed");
  if (!root.hasAttribute("data-rail"))    root.setAttribute("data-rail",    "collapsed");
  if (!root.hasAttribute("data-theme"))   root.setAttribute("data-theme",   "light");
  if (!root.hasAttribute("data-density")) root.setAttribute("data-density", "comfortable");
}

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      theme: (root?.getAttribute("data-theme") as Theme) ?? "light",
      railPinned: root?.getAttribute("data-rail") === "expanded",
      drawer: (root?.getAttribute("data-drawer") as DrawerMode) ?? "closed",
      rightPanelOpen: false,
      density: "comfortable",
      motion: "full",
      apiBase: "",
      voicePreset: "en-IN-Chirp3-HD-Kore",
      voicePitch: 0.0,
      voiceRate: 0.92,
      permissionMode: "auto" as PermissionMode,
      setTheme: (t) => {
        root?.setAttribute("data-theme", t);
        set({ theme: t });
      },
      toggleTheme: () => {
        const next: Theme = get().theme === "dark" ? "light" : "dark";
        root?.setAttribute("data-theme", next);
        set({ theme: next });
      },
      setRailPinned: (b) => {
        root?.setAttribute("data-rail", b ? "expanded" : "collapsed");
        set({ railPinned: b });
      },
      setDrawer: (d) => {
        root?.setAttribute("data-drawer", d);
        set({ drawer: d });
      },
      setRightPanelOpen: (b) => set({ rightPanelOpen: b }),
      setDensity: (d) => {
        root?.setAttribute("data-density", d);
        set({ density: d });
      },
      setMotion: (m) => {
        root?.classList.toggle("reduce-motion", m === "reduced");
        set({ motion: m });
      },
      setApiBase: (s) => set({ apiBase: s }),
      setVoicePreset: (s) => set({ voicePreset: s }),
      setVoicePitch: (n) => set({ voicePitch: n }),
      setVoiceRate: (n) => set({ voiceRate: n }),
      setPermissionMode: (m) => set({ permissionMode: m }),
    }),
    {
      name: "aether.ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        theme: s.theme,
        railPinned: s.railPinned,
        // Drawer state is intentionally NOT persisted — it should only open
        // when the operator explicitly clicks a panel/row to inspect it.
        density: s.density,
        motion: s.motion,
        apiBase: s.apiBase,
        voicePreset: s.voicePreset,
        voicePitch: s.voicePitch,
        voiceRate: s.voiceRate,
        permissionMode: s.permissionMode,
      }),
      onRehydrateStorage: () => (state) => {
        if (!root) return;
        // `state` is null on first visit (empty localStorage); fall back to defaults.
        const t  = state?.theme      ?? "light";
        const rp = state?.railPinned ?? false;
        const d  = state?.density    ?? "comfortable";
        const m  = state?.motion     ?? "full";
        root.setAttribute("data-theme",   t);
        root.setAttribute("data-rail",    rp ? "expanded" : "collapsed");
        root.setAttribute("data-drawer",  "closed");
        root.setAttribute("data-density", d);
        root.classList.toggle("reduce-motion", m === "reduced");
      },
    },
  ),
);

interface DrawerCtx {
  title: string;
  kind: "platform" | "event" | "healing" | "session" | "key" | "oracle" | "kpi" | "info" | null;
  data: unknown;
}
interface SelState {
  ctx: DrawerCtx;
  setCtx: (c: Partial<DrawerCtx>) => void;
  clear: () => void;
}
export const useSelection = create<SelState>((set) => ({
  ctx: { title: "Select something…", kind: null, data: null },
  setCtx: (c) => set((s) => ({ ctx: { ...s.ctx, ...c } as DrawerCtx })),
  clear: () => set({ ctx: { title: "Select something…", kind: null, data: null } }),
}));

interface ToastItem { id: string; title: string; body?: string; tone?: "ok" | "warn" | "err" | "info" }
interface ToastState { toasts: ToastItem[]; push: (t: Omit<ToastItem, "id">) => void; dismiss: (id: string) => void; }
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (t) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts, { id, ...t }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 4200);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
