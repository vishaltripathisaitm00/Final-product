import { create } from "zustand";
import { persist } from "zustand/middleware";

/** A single widget's grid position and size. */
export interface WidgetLayout {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

interface DashboardStore {
  /** Per-platform saved layouts: platformId → widget layout array. */
  layouts: Record<string, WidgetLayout[]>;
  /** Save a layout for a platform. */
  saveLayout: (platformId: string, layout: WidgetLayout[]) => void;
  /** Get the saved layout for a platform, or undefined. */
  getLayout: (platformId: string) => WidgetLayout[] | undefined;
  /** Reset the layout for a platform to defaults. */
  resetLayout: (platformId: string) => void;
}

/**
 * Dashboard layout persistence store.
 * Layouts are saved to localStorage and restored on reload.
 * A "Reset Layout" action calls resetLayout(platformId).
 */
export const useDashboardStore = create<DashboardStore>()(
  persist(
    (set, get) => ({
      layouts: {},

      saveLayout: (platformId, layout) =>
        set((s) => ({ layouts: { ...s.layouts, [platformId]: layout } })),

      getLayout: (platformId) => get().layouts[platformId],

      resetLayout: (platformId) =>
        set((s) => {
          const next = { ...s.layouts };
          delete next[platformId];
          return { layouts: next };
        }),
    }),
    { name: "aether.dashboard-layouts" },
  ),
);
