import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Aurora } from "@/components/Aurora";
import { Rail } from "@/components/Rail";
import { TopBar } from "@/components/TopBar";
import { Drawer } from "@/components/Drawer";
import { CommandBar } from "@/components/CommandBar";
import { Palette } from "@/components/Palette";
import { ToastHost } from "@/components/ToastHost";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const Dashboard = lazy(() => import("@/views/Dashboard").then((m) => ({ default: m.Dashboard })));
const Platforms = lazy(() => import("@/views/Platforms").then((m) => ({ default: m.Platforms })));
const PlatformDashboard = lazy(() => import("@/views/PlatformDashboard").then((m) => ({ default: m.PlatformDashboard })));
const Events = lazy(() => import("@/views/Events").then((m) => ({ default: m.Events })));
const Oracle = lazy(() => import("@/views/Oracle").then((m) => ({ default: m.Oracle })));
const Healings = lazy(() => import("@/views/Healings").then((m) => ({ default: m.Healings })));
const Sessions = lazy(() => import("@/views/Sessions").then((m) => ({ default: m.Sessions })));
const Terminal = lazy(() => import("@/views/Terminal"));
const Keys = lazy(() => import("@/views/Keys").then((m) => ({ default: m.Keys })));
const Insights = lazy(() => import("@/views/Insights").then((m) => ({ default: m.Insights })));
const Settings = lazy(() => import("@/views/Settings").then((m) => ({ default: m.Settings })));
const BackendControl = lazy(() => import("@/views/BackendControl").then((m) => ({ default: m.BackendControl })));
const BrainCore = lazy(() => import("@/views/BrainCore").then((m) => ({ default: m.BrainCore })));
import { Login } from "@/views/Login";
import { RBAC } from "@/views/RBAC";
const Agents = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Agents })));
const Assets = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Assets })));
const Automation = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Automation })));
const Connectors = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Connectors })));
const DevTools = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.DevTools })));
const Docs = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Docs })));
const Governance = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Governance })));
const Incidents = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Incidents })));
const Observability = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Observability })));
const Portal = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Portal })));
const Recovery = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Recovery })));
const Security = lazy(() => import("@/views/DomainWorkspace").then((m) => ({ default: m.Security })));
import { api } from "@/lib/api";
import { canAccessRoute, firstAllowedPath } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { REFRESH_MS } from "@/lib/qc";
import { useUI } from "@/lib/store";
import { stopSpeech } from "@/lib/tts";

export default function App() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const toggleTheme = useUI((s) => s.toggleTheme);
  const setDrawer = useUI((s) => s.setDrawer);
  const drawer = useUI((s) => s.drawer);
  const setRailPinned = useUI((s) => s.setRailPinned);
  const railPinned = useUI((s) => s.railPinned);
  const token = useAuth((s) => s.token);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const isAuthenticated = useAuth((s) => s.isAuthenticated);
  const setSession = useAuth((s) => s.setSession);
  const clearSession = useAuth((s) => s.clearSession);
  const cursor = useRef<HTMLDivElement>(null);

  const m = useQuery({ queryKey: ["metrics"], queryFn: api.metrics, refetchInterval: REFRESH_MS });
  const me = useQuery({ queryKey: ["auth-me", token], queryFn: api.me, enabled: !!token, retry: false, refetchInterval: 60_000 });
  const online = !m.isError && !!m.data;

  useEffect(() => {
    if (!token) return;
    if (me.data?.authenticated && me.data.user) {
      setSession({ token, user: me.data.user, capabilities: me.data.capabilities, source: me.data.source ?? "local" });
    } else if (me.data && !me.data.authenticated) {
      clearSession();
    }
  }, [clearSession, me.data, setSession, token]);

  useEffect(() => {
    if (me.isError && token) clearSession();
  }, [clearSession, me.isError, token]);

  const prevPath = useRef(location.pathname);
  useEffect(() => {
    if (prevPath.current !== "/login") {
      stopSpeech();
    }
    prevPath.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    const seq: string[] = [];
    let t: ReturnType<typeof setTimeout> | null = null;
    const reset = () => { seq.length = 0; t = null; };
    const onKey = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen(true); return; }
      if (e.key === "/") { e.preventDefault(); setPaletteOpen(true); return; }
      if (e.key === "Escape") { setPaletteOpen(false); return; }
      if (e.key === "[") { setDrawer(drawer === "open" ? "closed" : "open"); return; }
      if (e.key === "]") { setRailPinned(!railPinned); return; }
      if (e.key.toLowerCase() === "t") { toggleTheme(); return; }
      if (e.key.toLowerCase() === "r") { window.location.reload(); return; }
      if (e.key.length === 1) {
        seq.push(e.key.toLowerCase());
        if (t) clearTimeout(t);
        t = setTimeout(reset, 700);
        const last2 = seq.slice(-2).join(" ");
        const map: Record<string, string> = {
          "g d": "/dashboard", "g p": "/platforms", "g e": "/events", "g o": "/oracle",
          "g h": "/healings", "g x": "/security", "g a": "/automation", "g c": "/connectors",
          "g v": "/governance", "g m": "/assets", "g b": "/observability", "g w": "/docs",
          "g n": "/incidents", "g r": "/recovery", "g u": "/agents", "g l": "/portal",
          "g t": "/devtools", "g y": "/backend", "g q": "/rbac", "g s": "/sessions", "g k": "/keys", "g i": "/insights", "g z": "/ai/control", "g j": "/terminal", "g ,": "/settings",
        };
        if (map[last2] && canAccessRoute(role, map[last2]!, customPermissions)) { navigate(map[last2]!); reset(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, toggleTheme, setDrawer, setRailPinned, drawer, railPinned, role, customPermissions]);

  useEffect(() => {
    const el = cursor.current;
    if (!el || matchMedia("(hover: none)").matches) return;
    const onMove = (e: MouseEvent) => {
      el.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%,-50%) scale(1)`;
    };
    const onDown = () => { el.style.transform += " scale(.8)"; };
    const onUp = () => {};
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  if (location.pathname === "/login") {
    if (isAuthenticated) return <Navigate to={firstAllowedPath(role, customPermissions)} replace />;
    return (
      <>
        <Login />
        <ToastHost />
      </>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (location.pathname !== "/" && !canAccessRoute(role, location.pathname, customPermissions)) {
    return <Navigate to={firstAllowedPath(role, customPermissions)} replace />;
  }

  return (
    <>
      <Aurora />
      <div ref={cursor} className="aether-cursor" aria-hidden />
      <div className="shell">
        <TopBar online={online} onOpenPalette={() => setPaletteOpen(true)} />
        <div className="shell-body">
          <Rail />
          <main className="aether-main overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-7" tabIndex={-1}>
            <AnimatePresence mode="wait">
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="aether-route"
              >
                <ErrorBoundary resetKey={location.pathname}>
                <Suspense fallback={<div className="text-slate-400 text-sm px-2 py-6">Loading…</div>}>
                <Routes>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<Dashboard onOpenPalette={() => setPaletteOpen(true)} />} />
                  <Route path="/platforms" element={<Platforms />} />
                  <Route path="/platforms/:id" element={<PlatformDashboard />} />
                  <Route path="/events" element={<Events />} />
                  <Route path="/oracle" element={<Oracle />} />
                  <Route path="/ai/*" element={<BrainCore />} />
                  <Route path="/healings" element={<Healings />} />
                  <Route path="/security" element={<Security />} />
                  <Route path="/automation" element={<Automation />} />
                  <Route path="/connectors" element={<Connectors />} />
                  <Route path="/governance" element={<Governance />} />
                  <Route path="/assets" element={<Assets />} />
                  <Route path="/observability" element={<Observability />} />
                  <Route path="/incidents" element={<Incidents />} />
                  <Route path="/recovery" element={<Recovery />} />
                  <Route path="/agents" element={<Agents />} />
                  <Route path="/portal" element={<Portal />} />
                  <Route path="/docs" element={<Docs />} />
                  <Route path="/devtools" element={<DevTools />} />
	                  <Route path="/backend" element={<BackendControl />} />
	                  <Route path="/rbac" element={<RBAC />} />
                  <Route path="/sessions" element={<Sessions />} />
                  <Route path="/terminal" element={<Terminal />} />
                  {/* Legacy /terminal/agentic — execution now lives inside Oracle's Workbench. Redirect any old links. */}
                  <Route path="/terminal/agentic" element={<Navigate to="/oracle" replace />} />
                  <Route path="/keys" element={<Keys />} />
                  <Route path="/insights" element={<Insights />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
                </Suspense>
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </main>
          <Drawer />
        </div>
        {/* The /terminal route ships its own NĀRADA composer; hiding the
            global CommandBar there avoids a duplicated input strip and gives
            the workspace the full vertical budget it needs. */}
        {location.pathname !== "/terminal" && <CommandBar metrics={m.data} online={online} />}
      </div>
      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ToastHost />
    </>
  );
}
