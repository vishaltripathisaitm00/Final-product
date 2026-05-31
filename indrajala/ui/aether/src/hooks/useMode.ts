"use client";

import { useState, useCallback } from "react";

export type SovereignMode = "SENTINEL" | "INVESTIGATE" | "OBSERVE" | "HEAL" | "COMMAND";

const MODE_ORDER: SovereignMode[] = ["SENTINEL", "INVESTIGATE", "OBSERVE", "HEAL", "COMMAND"];

interface UseModeReturn {
  mode: SovereignMode;
  setMode: (m: SovereignMode) => void;
  nextMode: () => void;
  prevMode: () => void;
  isMode: (m: SovereignMode) => boolean;
  modeIndex: number;
}

/**
 * Manages the active Sovereign Shell mode with stable callbacks.
 * The optional `initial` param defaults to SENTINEL.
 */
export function useMode(initial: SovereignMode = "SENTINEL"): UseModeReturn {
  const [mode, setModeState] = useState<SovereignMode>(initial);

  const setMode = useCallback((m: SovereignMode) => setModeState(m), []);

  const nextMode = useCallback(() => {
    setModeState((current) => {
      const idx = MODE_ORDER.indexOf(current);
      return MODE_ORDER[(idx + 1) % MODE_ORDER.length];
    });
  }, []);

  const prevMode = useCallback(() => {
    setModeState((current) => {
      const idx = MODE_ORDER.indexOf(current);
      return MODE_ORDER[(idx - 1 + MODE_ORDER.length) % MODE_ORDER.length];
    });
  }, []);

  const isMode = useCallback((m: SovereignMode) => mode === m, [mode]);

  const modeIndex = MODE_ORDER.indexOf(mode);

  return { mode, setMode, nextMode, prevMode, isMode, modeIndex };
}
