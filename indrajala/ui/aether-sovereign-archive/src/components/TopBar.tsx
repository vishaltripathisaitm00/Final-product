import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useSelection, useUI } from "@/lib/store";
import { findRoute, routes } from "@/lib/routes";
import { canAccessRoute, roleLabels } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { Sigil } from "./Sigil";
import { I } from "@/lib/icons";
import { api } from "@/lib/api";
import { useConnectivityStatus } from "@/hooks/useBrainCore";
import { LiveMetricsStrip } from "@/components/TopBar/LiveMetricsStrip";
import { NotificationBell } from "@/components/TopBar/NotificationBell";
import { PermissionModeSelector } from "@/components/TopBar/PermissionModeSelector";
import { PlatformSwitcher } from "@/components/layout/PlatformSwitcher";
import type { AetherNotification } from "@/stores/notifications";

interface Props {
  online: boolean;
  onOpenPalette: () => void;
}

export function TopBar({ online, onOpenPalette }: Props) {
  const navigate = useNavigate();
  const loc = useLocation();
  const cur = findRoute(loc.pathname);
  const theme = useUI((s) => s.theme);
  const toggleTheme = useUI((s) => s.toggleTheme);
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const user = useAuth((s) => s.user);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const clearSession = useAuth((s) => s.clearSession);
  const [mobileNav, setMobileNav] = useState(false);
  const visibleRoutes = routes.filter((r) => canAccessRoute(role, r.path, customPermissions));
  const profileTarget = canAccessRoute(role, "/rbac", customPermissions) ? "/rbac" : "/settings";

  const connectivity = useConnectivityStatus();
  const openNotification = (item: AetherNotification) => {
    setCtx({ title: item.title, kind: "event", data: item });
    setDrawer("open");
  };

  return (
    <>
      <header className="topbar relative z-10 flex items-center gap-2 sm:gap-3 px-3 sm:px-4 glass border-b" style={{ borderColor: "var(--border)", height: "var(--topbar-h)", maxWidth: "100%", overflowX: "clip" }}>
        <motion.button
          className="lg:hidden w-9 h-9 rounded-full border bg-bg-glass text-ink hover:bg-bg-glassHi transition"
          style={{ borderColor: "var(--border)" }}
          onClick={() => setMobileNav(!mobileNav)}
          aria-label="Menu"
          whileTap={{ scale: 0.9 }}
        >
          <I.events width={16} height={16} className="m-auto" />
        </motion.button>

        <motion.button
          className="brand flex items-center gap-3 cursor-pointer group"
          onClick={() => navigate("/dashboard")}
          aria-label="Indrajala home"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: "spring", stiffness: 400, damping: 30, mass: 0.8 }}
        >
          <Sigil />
          <span className="hidden md:flex flex-col leading-none">
            <span
              className="text-gradient-pop"
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: "0.20em",
              }}
            >
              INDRAJ<span style={{ fontWeight: 500 }}>Ā</span>LA
            </span>
            <span
              className="mt-1 uppercase"
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 9,
                letterSpacing: "0.32em",
                color: "var(--text-tertiary)",
              }}
            >
              Aether · v4
            </span>
          </span>
        </motion.button>

        <nav
          className="hidden md:flex items-center gap-2 px-3.5 py-1.5"
          style={{
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-full)",
            backdropFilter: "blur(16px) saturate(160%)",
            WebkitBackdropFilter: "blur(16px) saturate(160%)",
            fontSize: 11,
            letterSpacing: "0.04em",
          }}
          aria-label="Breadcrumb"
        >
          <span style={{ color: "var(--text-tertiary)" }}>Sanctum</span>
          <span style={{ color: "var(--accent-primary)", opacity: 0.7 }}>/</span>
          <motion.span
            key={cur.label}
            style={{ color: "var(--text-primary)", fontWeight: 500 }}
            initial={{ opacity: 0, y: -4, filter: "blur(2px)" }}
            animate={{ opacity: 1, y: 0,  filter: "blur(0px)" }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            {cur.label}
          </motion.span>
        </nav>

        <div className="flex-1" />

        {connectivity.data?.connected === false && (
          <span className="hidden md:flex chip warn">Air-gapped mode</span>
        )}

        <LiveMetricsStrip />

        {/* PlatformSwitcher — only on wide screens to keep the bar uncluttered */}
        <span className="hidden xl:flex"><PlatformSwitcher /></span>



        <span className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-pill border bg-bg-glass font-mono text-[.65rem] uppercase tracking-widest text-ink-muted" style={{ borderColor: "var(--border)" }}>
          <span
            className="w-1.5 h-1.5 rounded-full animate-pulse-soft"
            style={{
              background: online ? "var(--mint)" : "var(--rose)",
              ['--accent-pulse' as never]: online ? "rgba(78,229,177,.6)" : "rgba(255,107,139,.6)",
            }}
          />
          <span className="hidden lg:inline">{online ? "Live" : "Mock"}</span>
        </span>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PermissionModeSelector />

          <button
            className="relative inline-flex items-center w-14 h-7 rounded-pill border p-0.5 transition-colors shrink-0"
            style={{ borderColor: "var(--border)", background: "linear-gradient(135deg, rgba(77,196,255,.18), rgba(140,111,255,.20))" }}
            role="switch"
            aria-checked={theme === "light"}
            aria-label="Toggle theme"
            onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
          >
            <I.moon width={14} height={14} className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[#cbd5ff]" style={{ opacity: theme === "dark" ? 1 : 0.4 }} />
            <I.sun width={14} height={14} className="absolute right-1.5 top-1/2 -translate-y-1/2" style={{ color: "#0a1635", opacity: theme === "light" ? 1 : 0.4 }} />
            <span
              className="absolute top-0.5 w-5 h-5 rounded-full transition-[left] duration-300 ease-spring"
              style={{
                left: theme === "light" ? 28 : 2,
                background: theme === "light" ? "linear-gradient(135deg,#ffe8a8,var(--gold))" : "linear-gradient(135deg,#fff,#cbd5ff)",
                boxShadow: "0 4px 10px rgba(0,0,0,.3), 0 0 0 1px rgba(255,255,255,.2) inset",
              }}
            />
          </button>

          <NotificationBell onSelect={openNotification} />

          <motion.button
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-pill border bg-bg-glass text-left group"
            style={{ borderColor: "var(--border)" }}
            onClick={() => navigate(profileTarget)}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
          >
            <span 
              className="grid h-7 w-7 place-items-center rounded-full font-mono font-bold text-[.7rem] group-hover:shadow-[0_0_14px_rgba(6,182,212,0.6)] transition-shadow" 
              style={{ 
                background: "linear-gradient(135deg, #06b6d4, #6366f1)", 
                color: "#FFFFFF", 
                textShadow: "0 1px 1px rgba(0, 0, 0, 0.2)",
                boxShadow: "0 0 10px rgba(6, 182, 212, 0.3)"
              }}
            >
              {(user?.display_name ?? user?.username ?? "U").slice(0, 2).toUpperCase()}
            </span>
            <span className="hidden xl:block">
              <span className="block max-w-[120px] truncate text-xs font-semibold text-ink-hi">{user?.display_name ?? user?.username}</span>
              <span className="block text-[.62rem] uppercase tracking-[.12em] text-ink-muted">{roleLabels[role]}</span>
            </span>
          </motion.button>

          <button
            className="hidden sm:inline-flex btn btn-sm btn-ghost"
            onClick={() => { api.logout().catch(() => undefined); clearSession(); navigate("/login", { replace: true }); }}
          >
            Logout
          </button>
        </div>
      </header>

      <AnimatePresence>
        {mobileNav && (
          <>
            <motion.div
              className="fixed inset-0 z-40"
              style={{ background: "var(--bg-overlay)", backdropFilter: "blur(8px)" }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setMobileNav(false)}
            />
            <motion.nav
              className="fixed left-0 top-0 bottom-0 z-50 w-[280px] glass-hi border-r overflow-auto p-4 flex flex-col gap-1"
              style={{ borderColor: "var(--border)" }}
              initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
            >
              <div className="flex items-center gap-3 px-3 py-3 mb-2">
                <Sigil size={28} />
                <span className="font-display font-bold text-sm tracking-[.18em] text-ink-hi">INDRAJĀLA</span>
              </div>
              {visibleRoutes.map((r) => {
                const Icon = I[r.icon];
                const active = loc.pathname.startsWith(r.path);
                return (
                  <button
                    key={r.path}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-left transition-colors ${active ? "text-ink-hi bg-[rgba(77,196,255,.20)]" : "text-ink-muted hover:text-ink-hi hover:bg-[rgba(77,196,255,.10)]"}`}
                    onClick={() => { navigate(r.path); setMobileNav(false); }}
                  >
                    <Icon width={18} height={18} />
                    <span>{r.label}</span>
                  </button>
                );
              })}

              <div className="mt-auto pt-4 border-t flex flex-col gap-1" style={{ borderColor: "var(--border)" }}>
                <button
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-left text-ink-muted hover:text-ink-hi hover:bg-[rgba(77,196,255,.10)] transition-colors"
                  onClick={() => { setMobileNav(false); onOpenPalette(); }}
                >
                  <I.search width={18} height={18} />
                  <span>Search</span>
                </button>

                <button
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-left text-ink-muted hover:text-ink-hi hover:bg-[rgba(77,196,255,.10)] transition-colors"
                  onClick={() => { setMobileNav(false); navigate(profileTarget); }}
                >
                  <span className="grid h-5 w-5 place-items-center rounded-full font-mono font-bold text-[.5rem] text-(--on-accent)" style={{ background: "var(--grad-primary)" }}>
                    {(user?.display_name ?? user?.username ?? "U").slice(0, 2).toUpperCase()}
                  </span>
                  <span className="truncate">Profile ({user?.display_name ?? user?.username})</span>
                </button>

                <button
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-left text-rose-500 hover:text-rose-400 hover:bg-rose-950/10 transition-colors"
                  onClick={() => { setMobileNav(false); api.logout().catch(() => undefined); clearSession(); navigate("/login", { replace: true }); }}
                >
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
                  <span>Logout</span>
                </button>
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
