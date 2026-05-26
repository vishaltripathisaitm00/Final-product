import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { CommandBar } from "@/components/CommandBar";
import { Palette } from "@/components/Palette";
import { ToastHost } from "@/components/ToastHost";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SpaceView } from "@/components/SpaceView";
import { AetherThemeProvider } from "@/components/theme/ThemeProvider";
import { SovereignShell } from "@/components/sovereign/SovereignShell";
import { Drawer } from "@/components/Drawer";
import { Login } from "@/views/Login";
import { spaces, legacyRedirects } from "@/lib/spaces";
import { api } from "@/lib/api";
import { canAccessRoute, firstAllowedPath } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { REFRESH_MS } from "@/lib/qc";
import { useUI } from "@/lib/store";
import { stopSpeech } from "@/lib/tts";
import { useAetherRealtime } from "@/hooks/useAetherRealtime";
import { markMetricsDisconnected, publishMetrics } from "@/stores/metrics";

// Platform drill-down keeps its own top-level route — it is a detail view, not
// a Space. Platform lists inside the Infrastructure Space link straight to it.
const PlatformDashboard = lazy(() =>
  import("@/views/PlatformDashboard").then((m) => ({ default: m.PlatformDashboard })),
);

// `g`-prefixed jump shortcuts, derived from the Space registry.
const jumpMap: Record<string, string> = Object.fromEntries(
  spaces.map((s) => [s.kbd, s.path]),
);

export default function App() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useUI((s) => s.theme);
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
  useAetherRealtime(isAuthenticated);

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

  useEffect(() => {
    if (m.data) publishMetrics(m.data);
    if (m.isError) markMetricsDisconnected();
  }, [m.data, m.isError]);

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
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setDrawer("closed");
        return;
      }
      if (e.key === "[") { setDrawer(drawer === "open" ? "closed" : "open"); return; }
      if (e.key === "]") { setRailPinned(!railPinned); return; }
      if (e.key.toLowerCase() === "t") { toggleTheme(); return; }
      if (e.key.toLowerCase() === "r") { window.location.reload(); return; }
      if (e.key.length === 1) {
        seq.push(e.key.toLowerCase());
        if (t) clearTimeout(t);
        t = setTimeout(reset, 700);
        const last2 = seq.slice(-2).join(" ");
        if (jumpMap[last2] && canAccessRoute(role, jumpMap[last2]!, customPermissions)) {
          navigate(jumpMap[last2]!);
          reset();
        }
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
      <AetherThemeProvider theme={theme}>
        <Login />
        <ToastHost />
      </AetherThemeProvider>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (location.pathname !== "/" && !canAccessRoute(role, location.pathname, customPermissions)) {
    return <Navigate to={firstAllowedPath(role, customPermissions)} replace />;
  }

  const isTerminal = location.pathname.startsWith("/system/terminal");

  return (
    <AetherThemeProvider theme={theme}>
      <div ref={cursor} className="aether-cursor" aria-hidden />
      <SovereignShell>
        <main
          className="aether-main ij-net overflow-y-auto overflow-x-hidden min-w-0"
          style={{ flex: 1, minWidth: 0, padding: "16px 24px" }}
          tabIndex={-1}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="aether-route w-full min-w-0"
              style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}
            >
              <ErrorBoundary resetKey={location.pathname}>
                <Suspense fallback={<div className="text-slate-400 text-sm px-2 py-6">Loading…</div>}>
                  <Routes>
                    <Route path="/" element={<Navigate to="/overview" replace />} />
                    {spaces.map((space) => (
                      <Route
                        key={space.key}
                        path={`${space.path}/*`}
                        element={<SpaceView space={space} />}
                      />
                    ))}
                    <Route path="/platforms/:id" element={<PlatformDashboard />} />
                    {Object.entries(legacyRedirects).map(([from, to]) => (
                      <Route key={from} path={from} element={<Navigate to={to} replace />} />
                    ))}
                    <Route path="/ai/*" element={<Navigate to="/intelligence/local-ai" replace />} />
                    <Route path="/terminal/agentic" element={<Navigate to="/intelligence/oracle" replace />} />
                    <Route path="*" element={<Navigate to="/overview" replace />} />
                  </Routes>
                </Suspense>
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
        {!isTerminal && <CommandBar metrics={m.data} online={online} />}
      </SovereignShell>
      <Drawer />
      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ToastHost />
    </AetherThemeProvider>
  );
}
