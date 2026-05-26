import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type OperatorMode = "audited" | "autonomous";

interface OperatorModeState {
  mode: OperatorMode;
  pending: boolean;
  error: string | null;
  source: "server" | "local";
  setMode: (mode: OperatorMode, source?: "server" | "local") => void;
  setPending: (pending: boolean) => void;
  setError: (error: string | null) => void;
}

/** Top-bar autonomy mode store, persisted for air-gapped operation. */
export const useOperatorMode = create<OperatorModeState>()(
  persist(
    (set) => ({
      mode: "audited",
      pending: false,
      error: null,
      source: "local",
      setMode: (mode, source = "local") => set({ mode, source, error: null }),
      setPending: (pending) => set({ pending }),
      setError: (error) => set({ error, source: "local" }),
    }),
    {
      name: "aether.operator-mode",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ mode: state.mode, source: state.source }),
    },
  ),
);
