// AETHER v4 — Rail (left navigation sidebar).
//
// Collapsed 60px / expanded 240px. Glass surface. Heavy micro-animations.
// Role badge pinned to the bottom (spec §6.3). Sections grouped under
// kicker headers (spec §3.2).

import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { routes } from "@/lib/routes";
import { useUI } from "@/lib/store";
import { canAccessRoute, roleLabels } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";
import { springs } from "@/lib/springs";
import { sidebarItemVariants } from "@/lib/variants";
import { api } from "@/lib/api";

interface Props {
  onOpenPalette: () => void;
}

export function Rail({ onOpenPalette }: Props) {
  const navigate = useNavigate();
  const loc = useLocation();
  const railPinned = useUI((s) => s.railPinned);
  const setRailPinned = useUI((s) => s.setRailPinned);
  const user = useAuth((s) => s.user);
  const role = useAuth((s) => s.role);
  const clearSession = useAuth((s) => s.clearSession);
  const customPermissions = useAuth((s) => s.customPermissions);
  const visibleRoutes = routes.filter((r) => canAccessRoute(role, r.path, customPermissions));
  const profileTarget = canAccessRoute(role, "/rbac", customPermissions) ? "/rbac" : "/settings";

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
          <span className="rail-label flex-1 text-left">{railPinned ? "Unpin" : "Pin sidebar"}</span>
        </button>

        <button
          className="rail-item group"
          onClick={onOpenPalette}
          title="Search · jump · ask oracle"
        >
          <span className="w-5 h-5 inline-flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
            <I.search width={18} height={18} />
          </span>
          <span className="rail-label flex-1 text-left">Search</span>
          <span className="rail-label kbd opacity-70">⌘K</span>
          <RailTooltip label="Search" hint="Search · jump · ask oracle" />
        </button>

        <button
          className="rail-item group flex items-center"
          onClick={() => navigate(profileTarget)}
          title={user?.display_name ?? user?.username ?? "User Profile"}
        >
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono font-bold text-[.6rem] text-(--on-accent) transition-shadow group-hover:shadow-[0_0_10px_rgba(77,196,255,.35)]" style={{ background: "var(--grad-primary)" }}>
            {(user?.display_name ?? user?.username ?? "U").slice(0, 2).toUpperCase()}
          </span>
          <span className="rail-label flex-1 flex flex-col leading-tight text-left min-w-0 ml-1">
            <span className="block truncate text-[11px] font-semibold text-ink-hi">{user?.display_name ?? user?.username}</span>
            <span className="block text-[.55rem] uppercase tracking-[.08em] text-ink-muted truncate">{roleLabels[role]}</span>
          </span>
          <RailTooltip label={user?.display_name ?? user?.username ?? "Profile"} hint={roleLabels[role]} />
        </button>

        <button
          className="rail-item group text-rose-500 hover:text-rose-400 hover:bg-rose-950/20"
          onClick={() => { api.logout().catch(() => undefined); clearSession(); navigate("/login", { replace: true }); }}
          title="Logout"
        >
          <span className="w-5 h-5 inline-flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              width={18}
              height={18}
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </span>
          <span className="rail-label flex-1 text-left">Logout</span>
          <RailTooltip label="Logout" hint="Exit session" />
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
