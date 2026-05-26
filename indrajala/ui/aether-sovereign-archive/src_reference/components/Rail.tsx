// AETHER v4 — Rail (left navigation sidebar).
//
// Collapsed 60px / expanded 240px. Glass surface. Heavy micro-animations.
// Role badge pinned to the bottom (spec §6.3). Sections grouped under
// kicker headers (spec §3.2).

import { NavLink, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { routes } from "@/lib/routes";
import { useUI } from "@/lib/store";
import { canAccessRoute } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";
import { springs } from "@/lib/springs";
import { sidebarItemVariants } from "@/lib/variants";

export function Rail() {
  const loc = useLocation();
  const railPinned = useUI((s) => s.railPinned);
  const setRailPinned = useUI((s) => s.setRailPinned);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const visibleRoutes = routes.filter((r) => canAccessRoute(role, r.path, customPermissions));

  return (
    <aside
      className="rail relative flex flex-col gap-1 border-r overflow-y-auto overflow-x-hidden p-2.5"
      style={{
        borderColor: "var(--border-default)",
        background: "var(--bg-glass)",
        backdropFilter: "blur(28px) saturate(180%)",
        WebkitBackdropFilter: "blur(28px) saturate(180%)",
      }}
      onMouseEnter={() => document.documentElement.setAttribute("data-rail", "expanded")}
      onMouseLeave={() => document.documentElement.setAttribute("data-rail", railPinned ? "expanded" : "collapsed")}
      aria-label="Primary navigation"
    >
      <SectionHeader>Sanctum</SectionHeader>
      <nav className="flex flex-col gap-0.5">
        {visibleRoutes.map((r, idx) => {
          const Icon = I[r.icon];
          const active = loc.pathname.startsWith(r.path);
          return (
            <motion.div
              key={r.path}
              variants={sidebarItemVariants}
              initial="initial"
              animate="animate"
              custom={idx}
              transition={{ ...springs.smooth, delay: idx * 0.025 }}
            >
              <NavLink to={r.path} className="rail-item group" aria-current={active ? "page" : undefined}>
                <span className="w-5 h-5 inline-flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
                  <Icon width={18} height={18} />
                </span>
                <span className="rail-label flex-1 transition-opacity">{r.label}</span>
                {r.kbd && <span className="rail-label kbd opacity-70">{r.kbd}</span>}
                <RailTooltip label={r.label} hint={r.hint} />
                {active && (
                  <motion.span
                    layoutId="rail-active-bg"
                    className="absolute inset-0 rounded-[10px] pointer-events-none"
                    style={{
                      background: "var(--accent-glow)",
                      boxShadow: "inset 0 0 0 1px var(--border-focus)",
                    }}
                    transition={springs.smooth}
                  />
                )}
              </NavLink>
            </motion.div>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-1">
        <SectionHeader>Tools</SectionHeader>
        <button
          className="rail-item group"
          onClick={() => setRailPinned(!railPinned)}
          aria-pressed={railPinned}
          title={railPinned ? "Unpin sidebar" : "Pin sidebar"}
        >
          <motion.span
            className="w-5 h-5 inline-flex items-center justify-center"
            animate={{ rotate: railPinned ? 45 : 0 }}
            transition={springs.snappy}
          >
            <I.pin width={18} height={18} />
          </motion.span>
          <span className="rail-label flex-1">{railPinned ? "Unpin" : "Pin sidebar"}</span>
        </button>

      </div>

      <style>{`
        .rail .rail-label {
          opacity: 0;
          transform: translateX(-6px);
          transition: opacity 280ms cubic-bezier(.16,1,.3,1), transform 280ms cubic-bezier(.16,1,.3,1);
          white-space: nowrap;
        }
        :root[data-rail="expanded"] .rail .rail-label { opacity: 1; transform: none; }
        .rail-tooltip {
          position: absolute;
          left: calc(100% + 10px);
          top: 50%;
          transform: translateY(-50%) translateX(-4px);
          padding: 6px 12px;
          background: var(--bg-glass-heavy);
          border: 1px solid var(--border-strong-v4);
          border-radius: var(--radius-md);
          font-size: 12px;
          color: var(--text-primary);
          opacity: 0;
          pointer-events: none;
          box-shadow: var(--shadow-3);
          transition: opacity 160ms cubic-bezier(.16,1,.3,1), transform 160ms cubic-bezier(.16,1,.3,1);
          white-space: nowrap;
          z-index: 30;
          backdrop-filter: blur(18px);
        }
        :root[data-rail="collapsed"] .rail-item:hover .rail-tooltip {
          opacity: 1;
          transform: translateY(-50%) translateX(0);
        }
        :root[data-rail="expanded"] .rail-tooltip { display: none; }
      `}</style>
    </aside>
  );
}

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rail-label px-2.5 pt-2.5 pb-1.5 transition-opacity"
      style={{
        fontFamily: "var(--font-mono)",
        fontSize: 10,
        letterSpacing: "0.18em",
        textTransform: "uppercase",
        color: "var(--text-tertiary)",
      }}
    >
      {children}
    </div>
  );
}

function RailTooltip({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="rail-tooltip">
      <b style={{ color: "var(--text-primary)" }}>{label}</b>
      <span className="ml-2" style={{ color: "var(--text-secondary)" }}>{hint}</span>
    </span>
  );
}
