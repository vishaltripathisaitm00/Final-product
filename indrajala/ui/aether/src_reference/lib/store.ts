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
  setDensity: (d: "comfortable" | "compact") => void;
  setMotion: (m: "full" | "reduced") => void;
  setApiBase: (s: string) => void;
  setVoicePreset: (s: string) => void;
  setVoicePitch: (n: number) => void;
  setVoiceRate: (n: number) => void;
  setPermissionMode: (m: PermissionMode) => void;
}

const root = typeof document !== "undefined" ? document.documentElement : null;

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
      theme: (root?.getAttribute("data-theme") as Theme) ?? "dark",
      railPinned: root?.getAttribute("data-rail") === "expanded",
      drawer: (root?.getAttribute("data-drawer") as DrawerMode) ?? "closed",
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
      toggleTheme: (origin) => {
        const next: Theme = get().theme === "dark" ? "light" : "dark";
        if (root && origin && !root.classList.contains("reduce-motion")) {
          const wipe = document.createElement("div");
          wipe.className = "theme-wipe";
          wipe.style.left = `${origin.x}px`;
          wipe.style.top = `${origin.y}px`;
          wipe.style.opacity = "1";
          document.body.appendChild(wipe);
          requestAnimationFrame(() => {
            const r = Math.hypot(window.innerWidth, window.innerHeight) * 2.4;
            wipe.style.width = `${r}px`;
            wipe.style.height = `${r}px`;
          });
          setTimeout(() => {
            root.setAttribute("data-theme", next);
            set({ theme: next });
            wipe.style.opacity = "0";
            setTimeout(() => wipe.remove(), 320);
          }, 220);
        } else {
          root?.setAttribute("data-theme", next);
          set({ theme: next });
        }
      },
      setRailPinned: (b) => {
        root?.setAttribute("data-rail", b ? "expanded" : "collapsed");
        set({ railPinned: b });
      },
      setDrawer: (d) => {
        root?.setAttribute("data-drawer", d);
        set({ drawer: d });
      },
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
        if (!root || !state) return;
        root.setAttribute("data-theme", state.theme);
        root.setAttribute("data-rail", state.railPinned ? "expanded" : "collapsed");
        root.setAttribute("data-drawer", "closed");
        root.setAttribute("data-density", state.density);
        root.classList.toggle("reduce-motion", state.motion === "reduced");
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
