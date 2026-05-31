"use client";

import { useState, useEffect } from "react";

/**
 * Returns true when the user has requested reduced motion via the OS
 * (prefers-reduced-motion: reduce) or a manual override stored in localStorage.
 *
 * Framer Motion respects this automatically via its `useReducedMotion` hook,
 * but this version also supports the manual override so users can toggle it
 * within the app settings without changing OS preferences.
 */
export function useReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    // Check manual override first
    const override = window.localStorage.getItem("aether.reducedMotion");
    if (override !== null) {
      setReducedMotion(override === "true");
      return;
    }

    // Fall back to OS media query
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);

    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return reducedMotion;
}

/** Persist the user's manual reduced-motion preference */
export function setReducedMotionPreference(value: boolean): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem("aether.reducedMotion", String(value));
    // Dispatch a storage event so other tabs pick it up
    window.dispatchEvent(new StorageEvent("storage", { key: "aether.reducedMotion", newValue: String(value) }));
  }
}
