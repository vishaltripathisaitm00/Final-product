import { useModeStore, type AppMode, type CommandSubMode } from "@/stores/mode";

export function useMode() {
  const mode           = useModeStore((s) => s.mode);
  const prevMode       = useModeStore((s) => s.prevMode);
  const commandSubMode = useModeStore((s) => s.commandSubMode);
  const sidebarExpanded = useModeStore((s) => s.sidebarExpanded);
  const setMode        = useModeStore((s) => s.setMode);
  const setCommandSubMode = useModeStore((s) => s.setCommandSubMode);
  const setSidebarExpanded = useModeStore((s) => s.setSidebarExpanded);
  const toggleSidebar  = useModeStore((s) => s.toggleSidebar);

  return {
    mode,
    prevMode,
    commandSubMode,
    sidebarExpanded,
    setMode,
    setCommandSubMode,
    setSidebarExpanded,
    toggleSidebar,
    isSentinel:    mode === "SENTINEL",
    isInvestigate: mode === "INVESTIGATE",
    isObserve:     mode === "OBSERVE",
    isHeal:        mode === "HEAL",
    isCommand:     mode === "COMMAND",
  };
}

export type { AppMode, CommandSubMode };
