/**
 * Keyboard shortcut definitions for INDRAJĀLA Aether UI.
 * Consumed by useKeyboardShortcuts hook and the CommandPalette.
 */

export type ShortcutAction =
  | "open-command"
  | "open-narada"
  | "goto-dashboard"
  | "goto-agents"
  | "goto-cards"
  | "goto-security"
  | "goto-settings"
  | "toggle-theme"
  | "close-panel"
  | "approve-action"
  | "dismiss-alert";

export interface KeyboardShortcut {
  action: ShortcutAction;
  keys: string[];
  label: string;
  category: "navigation" | "oracle" | "governance" | "global";
  /** If true, event.preventDefault() is called before firing the handler */
  preventDefault?: boolean;
}

export const SHORTCUTS: KeyboardShortcut[] = [
  // Global
  { action: "open-command",    keys: ["Meta+k", "Control+k"], label: "Open command palette",  category: "global",     preventDefault: true },
  { action: "toggle-theme",    keys: ["Meta+Shift+t"],        label: "Toggle dark/light mode", category: "global" },
  { action: "close-panel",     keys: ["Escape"],              label: "Close panel / dismiss",  category: "global" },

  // Navigation
  { action: "goto-dashboard",  keys: ["g d"],  label: "Go to Dashboard",       category: "navigation" },
  { action: "goto-agents",     keys: ["g a"],  label: "Go to Agents",          category: "navigation" },
  { action: "goto-cards",      keys: ["g c"],  label: "Go to Incident Cards",  category: "navigation" },
  { action: "goto-security",   keys: ["g s"],  label: "Go to Security Gates",  category: "navigation" },
  { action: "goto-settings",   keys: ["g ,"],  label: "Go to Settings",        category: "navigation" },

  // Nārada oracle
  { action: "open-narada",     keys: ["Meta+j", "Control+j"], label: "Open Nārada Oracle",   category: "oracle", preventDefault: true },

  // Governance
  { action: "approve-action",  keys: ["Meta+Enter"],           label: "Approve pending action", category: "governance", preventDefault: true },
  { action: "dismiss-alert",   keys: ["Meta+Backspace"],        label: "Dismiss alert",          category: "governance", preventDefault: true },
];

/** Normalize a KeyboardEvent into a shortcut key string like "Meta+k" */
export function eventToKey(e: KeyboardEvent): string {
  const mods: string[] = [];
  if (e.metaKey)  mods.push("Meta");
  if (e.ctrlKey)  mods.push("Control");
  if (e.shiftKey) mods.push("Shift");
  if (e.altKey)   mods.push("Alt");
  mods.push(e.key);
  return mods.join("+");
}

/** Find a shortcut matching the given key combo */
export function findShortcut(combo: string): KeyboardShortcut | undefined {
  return SHORTCUTS.find((s) => s.keys.indexOf(combo) !== -1);
}
