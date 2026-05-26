import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "@/lib/api";

export type PermissionMode = "audited" | "autonomous";

interface PermissionStore {
  mode: PermissionMode;
  syncing: boolean;
  /** Toggle between audited and autonomous, persisting to backend. */
  setMode: (mode: PermissionMode) => Promise<void>;
}

/**
 * Operator permission mode store.
 * Persisted locally; always synced to /api/config/mode on change.
 * Used by PermissionModeSelector in the TopBar and enforced by the healing pipeline.
 */
export const usePermissionStore = create<PermissionStore>()(
  persist(
    (set) => ({
      mode: "audited",
      syncing: false,

      setMode: async (mode) => {
        set({ syncing: true });
        try {
          await api.setOperatorMode(mode);
          set({ mode, syncing: false });
        } catch {
          set({ syncing: false });
        }
      },
    }),
    { name: "aether.permission-mode" },
  ),
);
