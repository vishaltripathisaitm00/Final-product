import { useEffect, useRef, useState, createContext, useContext, type ReactNode } from "react";
import type { Theme } from "@/lib/store";

export type AccentColor = "cyan" | "amber" | "terracotta";

interface AetherThemeContextProps {
  theme: Theme;
  accent: AccentColor;
  setAccent: (accent: AccentColor) => void;
}

const AetherThemeContext = createContext<AetherThemeContextProps | undefined>(undefined);

export function useAetherTheme() {
  const context = useContext(AetherThemeContext);
  if (!context) {
    throw new Error("useAetherTheme must be used within an AetherThemeProvider");
  }
  return context;
}

interface AetherThemeProviderProps {
  children: ReactNode;
  theme: Theme;
}

/**
 * AETHER v5 — Theme Provider
 *
 * 1. Syncs Zustand `theme` state to the `data-theme` attribute on <html>.
 * 2. On theme change (after first mount), runs a circular clip-path wipe
 *    using the View Transitions API where supported. The wipe origin is
 *    captured from the most recent pointer/keyboard event so the animation
 *    feels like it radiates from the toggle button the user just clicked.
 * 3. Falls back gracefully (no animation) for browsers without
 *    `document.startViewTransition` (Firefox / older Safari).
 * 4. Supports a context hook to switch accent colors dynamically.
 *
 * The CSS keyframes that drive the wipe live in `aether-tokens.css` under
 * the `::view-transition-*` selectors; this component only sets the CSS
 * variables `--ae-tx` / `--ae-ty` that those keyframes consume.
 */

type ViewTransitionStart = (callback: () => void) => {
  ready: Promise<void>;
  finished: Promise<void>;
};

export function AetherThemeProvider({ children, theme }: AetherThemeProviderProps) {
  const firstRender = useRef(true);
  const [accent, setAccentState] = useState<AccentColor>("cyan");
  const lastPointer = useRef<{ x: number; y: number }>({
    x: typeof window !== "undefined" ? window.innerWidth / 2 : 0,
    y: typeof window !== "undefined" ? window.innerHeight / 2 : 0,
  });

  const setAccent = (newAccent: AccentColor) => {
    setAccentState(newAccent);
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.setAttribute("data-theme-accent", newAccent);
      const val = newAccent === "terracotta" ? "var(--sov-terra-500)" : `var(--sov-${newAccent}-500)`;
      root.style.setProperty("--sov-active-accent", val);
    }
  };

  // Track only pointer position (mouse / touch / pen). Keyboard-triggered
  // toggles fall back to the most-recent pointer location, which is a
  // better default than the screen centre and avoids resetting on every
  // keystroke (e.g. while typing in inputs).
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointermove", onPointer);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // Skip the wipe on first paint (rehydration handled by index.html).
    if (firstRender.current) {
      firstRender.current = false;
      root.setAttribute("data-theme", theme);
      return;
    }

    const apply = () => root.setAttribute("data-theme", theme);

    const startViewTransition = (
      document as unknown as { startViewTransition?: ViewTransitionStart }
    ).startViewTransition;
    if (!prefersReduced && typeof startViewTransition === "function") {
      const { x, y } = lastPointer.current;
      // Pass the click coordinates to the keyframes via custom props.
      root.style.setProperty("--ae-tx", `${x}px`);
      root.style.setProperty("--ae-ty", `${y}px`);
      startViewTransition.call(document, apply);
    } else {
      apply();
    }
  }, [theme]);

  return (
    <AetherThemeContext.Provider value={{ theme, accent, setAccent }}>
      {children}
    </AetherThemeContext.Provider>
  );
}

