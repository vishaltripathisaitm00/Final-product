"use client";

import { useEffect, useCallback, useRef } from "react";
import { eventToKey, findShortcut, type ShortcutAction } from "@/lib/shortcuts";

type ActionHandlers = Partial<Record<ShortcutAction, () => void>>;

/**
 * Registers global keyboard shortcut handlers.
 * Handlers are keyed by ShortcutAction string — see lib/shortcuts.ts for the full list.
 *
 * Automatically cleans up on unmount. Handlers are stable-wrapped so you can
 * pass inline functions without triggering re-registration on every render.
 *
 * Usage:
 *   useKeyboardShortcuts({
 *     "open-command": () => setCommandOpen(true),
 *     "toggle-theme": () => toggleTheme(),
 *   });
 */
export function useKeyboardShortcuts(handlers: ActionHandlers): void {
  // Stable ref so we never need to re-add/remove the event listener when handlers change
  const handlersRef = useRef<ActionHandlers>(handlers);
  handlersRef.current = handlers;

  const onKeyDown = useCallback((e: KeyboardEvent) => {
    // Skip when user is typing in an input/textarea/contenteditable
    const target = e.target as HTMLElement;
    const isEditing =
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable;

    if (isEditing) return;

    const combo = eventToKey(e);
    const shortcut = findShortcut(combo);
    if (!shortcut) return;

    const handler = handlersRef.current[shortcut.action];
    if (!handler) return;

    if (shortcut.preventDefault) e.preventDefault();
    handler();
  }, []);

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);
}
