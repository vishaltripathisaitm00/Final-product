import { useCallback, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { useModeStore, type AppMode } from "@/stores/mode";
import { spaces, type SpaceDef } from "@/lib/spaces";
import { Sigil } from "@/components/Sigil";
import { useUI } from "@/lib/store";

const spring = { type: "spring" as const, stiffness: 300, damping: 30 };

export function Sidebar() {
  const mode          = useModeStore((s) => s.mode);
  const setMode       = useModeStore((s) => s.setMode);
  const expanded      = useUI((s) => s.railPinned);
  const toggleSidebar = () => useUI.getState().setRailPinned(!expanded);
  const location      = useLocation();
  const [hovered, setHovered] = useState(false);
  const isExpanded    = expanded || hovered;

  // Map Space key to corresponding sovereign AppMode
  const getSpaceMode = (spaceKey: string): AppMode => {
    switch (spaceKey) {
      case "overview":
      case "infrastructure":
        return "OBSERVE";
      case "operations":
        return "HEAL";
      case "intelligence":
        return "INVESTIGATE";
      case "system":
      case "security":
      case "connectors":
      case "governance":
        return "COMMAND";
      default:
        return "SENTINEL";
    }
  };

  const handleNav = useCallback((space: SpaceDef) => {
    const targetMode = getSpaceMode(space.key);
    
    // If navigating to system / governance, update sub-mode
    if (space.key === "governance") {
      useModeStore.getState().setCommandSubMode("governance");
    } else if (space.key === "operations") {
      useModeStore.getState().setCommandSubMode("automation");
    } else if (space.key === "system") {
      useModeStore.getState().setCommandSubMode("terminal");
    }

    setMode(targetMode);
  }, [setMode]);

  return (
    <aside
      className="sov-sidebar"
      aria-label="Primary navigation"
      data-sidebar={isExpanded ? "expanded" : "collapsed"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex",
        flexDirection: "column",
        background: "var(--sov-d2)",
        borderRight: "1px solid var(--sov-border-hairline)",
        height: "100%",
        transition: "width 0.2s ease-in-out",
        width: isExpanded ? 240 : 56,
        overflow: "hidden",
      }}
    >
      {/* Brand Header with premium animated Sigil */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 var(--sov-space-3)",
          borderBottom: "1px solid var(--sov-border-hairline)",
          minHeight: 56,
          flexShrink: 0,
        }}
      >
        <motion.div
          style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-2)", cursor: "pointer", minWidth: 0 }}
          onClick={toggleSidebar}
          title={isExpanded ? "Collapse sidebar" : "Expand sidebar"}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 32, height: 32 }}>
            <Sigil size={26} />
          </div>
          <AnimatePresence>
            {isExpanded && (
              <motion.span
                key="brand-name"
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                transition={spring}
                style={{
                  fontFamily: "var(--font-sovereign-display)",
                  fontWeight: 700,
                  fontSize: 13,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--sov-cyan-400)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  marginLeft: 4,
                }}
              >
                INDRAJĀLA
              </motion.span>
            )}
          </AnimatePresence>
        </motion.div>

        <AnimatePresence>
          {isExpanded && (
            <motion.button
              key="collapse-btn"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={spring}
              onClick={toggleSidebar}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--sov-text-muted)",
                padding: 4,
                borderRadius: "var(--sov-radius)",
                display: "flex",
                alignItems: "center",
              }}
              aria-label="Collapse sidebar"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden>
                <path d="m15 18-6-6 6-6"/>
              </svg>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Dynamic Nav items loaded directly from the spaces configuration */}
      <nav
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--sov-space-1)",
          padding: "var(--sov-space-2)",
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
        }}
        role="navigation"
      >
        {spaces.map((space, idx) => {
          const Icon = I[space.icon] || I.dashboard;
          const active = location.pathname.startsWith(space.path);
          
          // Determine section labels to group components logically
          let sectionHeader = null;
          if (idx === 0) sectionHeader = "Cockpit";
          else if (idx === 1) sectionHeader = "Monitor";
          else if (idx === 2) sectionHeader = "Operate";
          else if (idx === 4) sectionHeader = "Control";

          return (
            <div key={space.key}>
              {sectionHeader && isExpanded && (
                <div
                  className="text-micro"
                  style={{
                    color: "var(--sov-text-muted)",
                    padding: "10px 10px 4px",
                    letterSpacing: "0.15em",
                    textTransform: "uppercase",
                    fontSize: 8,
                    fontWeight: 600,
                  }}
                >
                  {sectionHeader}
                </div>
              )}
              
              <div style={{ position: "relative" }}>
                <Link
                  to={space.path}
                  onClick={() => handleNav(space)}
                  className="sov-sidebar-icon-btn"
                  aria-current={active ? "page" : undefined}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "var(--sov-space-3)",
                    padding: "var(--sov-space-2) var(--sov-space-3)",
                    borderRadius: "var(--sov-radius)",
                    color: active ? "var(--sov-text-primary)" : "var(--sov-text-muted)",
                    background: active ? "var(--sov-d1)" : "transparent",
                    borderLeft: active ? "2px solid var(--sov-cyan-500)" : "2px solid transparent",
                    paddingLeft: active ? "calc(var(--sov-space-3) - 2px)" : undefined,
                    textDecoration: "none",
                    transition: "all 0.15s ease",
                    cursor: "pointer",
                    width: "100%",
                  }}
                >
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      color: active ? "var(--sov-cyan-400)" : "inherit",
                    }}
                    aria-hidden="true"
                  >
                    <Icon width={18} height={18} />
                  </span>
                  
                  {isExpanded && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: active ? 600 : 500,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {space.label}
                    </span>
                  )}

                  {!isExpanded && (
                    <span className="sov-tooltip" role="tooltip">
                      {space.label}
                    </span>
                  )}
                </Link>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Sentinel status strip at bottom */}
      <div
        style={{
          padding: "var(--sov-space-2)",
          borderTop: "1px solid var(--sov-border-hairline)",
          flexShrink: 0,
          background: "var(--sov-d3)",
        }}
      >
        <button
          className="sov-sidebar-icon-btn"
          aria-current={mode === "SENTINEL" ? "true" : undefined}
          aria-label="Sentinel — active home view"
          onClick={() => setMode("SENTINEL")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--sov-space-3)",
            padding: "var(--sov-space-2) var(--sov-space-3)",
            borderRadius: "var(--sov-radius)",
            color: mode === "SENTINEL" ? "var(--sov-text-primary)" : "var(--sov-text-muted)",
            background: mode === "SENTINEL" ? "var(--sov-d1)" : "transparent",
            borderLeft: mode === "SENTINEL" ? "2px solid var(--sov-cyan-500)" : "2px solid transparent",
            paddingLeft: mode === "SENTINEL" ? "calc(var(--sov-space-3) - 2px)" : undefined,
            cursor: "pointer",
            width: "100%",
            border: "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 18, height: 18 }}>
            <Sigil size={14} />
          </div>
          
          {isExpanded && (
            <span
              style={{
                fontSize: 12,
                fontWeight: mode === "SENTINEL" ? 600 : 500,
                color: mode === "SENTINEL" ? "var(--sov-cyan-400)" : undefined,
              }}
            >
              Sentinel
            </span>
          )}
          
          {!isExpanded && (
            <span className="sov-tooltip" role="tooltip">Sentinel</span>
          )}
        </button>
      </div>
    </aside>
  );
}
