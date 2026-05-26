import { useEffect } from "react";
import { useModeStore } from "@/stores/mode";

interface Options {
  onOpenPalette: () => void;
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
  jumpMap: Record<string, string>;
  canAccess: (path: string) => boolean;
}

export function useKeyboardShortcuts({
  onOpenPalette,
  onToggleTheme,
  onNavigate,
  jumpMap,
  canAccess,
}: Options) {
  useEffect(() => {
    const seq: string[] = [];
    let t: ReturnType<typeof setTimeout> | null = null;
    const reset = () => { seq.length = 0; t = null; };

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA"].includes(tag)) return;

      // Ctrl+K / Cmd+K or "/" — command palette
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || e.key === "/") {
        e.preventDefault();
        onOpenPalette();
        return;
      }

      // Escape → Sentinel mode
      if (e.key === "Escape") {
        useModeStore.getState().setMode("SENTINEL");
        return;
      }

      // T — toggle theme
      if (e.key.toLowerCase() === "t" && !e.metaKey && !e.ctrlKey) {
        onToggleTheme();
        return;
      }

      // R — reload
      if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) {
        window.location.reload();
        return;
      }

      // `g x` jump shortcuts
      if (e.key.length === 1) {
        seq.push(e.key.toLowerCase());
        if (t) clearTimeout(t);
        t = setTimeout(reset, 700);
        const last2 = seq.slice(-2).join(" ");
        if (jumpMap[last2] && canAccess(jumpMap[last2]!)) {
          onNavigate(jumpMap[last2]!);
          reset();
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpenPalette, onToggleTheme, onNavigate, jumpMap, canAccess]);
}
