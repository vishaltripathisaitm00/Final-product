import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useUI, useSelection, useToasts } from "@/lib/store";
import { api } from "@/lib/api";
import { hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";
import { fmtRelative } from "@/lib/utils";

const DRAWER_MIN_W = 320;
const DRAWER_MAX_W = 720;
const DRAWER_DEFAULT_W = 380;
const DRAWER_WIDTH_KEY = "aether.drawerWidth";

function readPersistedDrawerWidth(): number {
  if (typeof window === "undefined") return DRAWER_DEFAULT_W;
  const raw = Number(window.localStorage.getItem(DRAWER_WIDTH_KEY));
  return Number.isFinite(raw) && raw >= DRAWER_MIN_W && raw <= DRAWER_MAX_W ? raw : DRAWER_DEFAULT_W;
}

export function Drawer() {
  const drawer = useUI((s) => s.drawer);
  const setDrawer = useUI((s) => s.setDrawer);
  const ctx = useSelection((s) => s.ctx);
  const clear = useSelection((s) => s.clear);

  // Safety: on first mount of the shell, force the drawer closed and
  // selection cleared. Prevents stale state from a prior session
  // showing an empty drawer on page load.
  useEffect(() => {
    if (drawer === "open" && !ctx.kind) {
      setDrawer("closed");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const push = useToasts((s) => s.push);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"overview" | "activity" | "wisdom">("overview");
  const [drawerWidth, setDrawerWidth] = useState<number>(readPersistedDrawerWidth);
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);

  // Mirror the React-owned width onto the CSS variable so the grid column
  // tracks it without re-rendering the whole shell.
  useEffect(() => {
    document.documentElement.style.setProperty("--drawer-w", `${drawerWidth}px`);
    window.localStorage.setItem(DRAWER_WIDTH_KEY, String(drawerWidth));
  }, [drawerWidth]);

  function onResizeStart(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    dragRef.current = { startX: event.clientX, startW: drawerWidth };
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      // Handle is on the LEFT edge of the drawer; dragging left widens it.
      const delta = dragRef.current.startX - e.clientX;
      const next = Math.max(DRAWER_MIN_W, Math.min(DRAWER_MAX_W, dragRef.current.startW + delta));
      setDrawerWidth(next);
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  function onResizeKey(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 12;
    const next = event.key === "ArrowLeft" ? drawerWidth + step : drawerWidth - step;
    setDrawerWidth(Math.max(DRAWER_MIN_W, Math.min(DRAWER_MAX_W, next)));
  }
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canAdvanceHealing = hasPermission(role, "healing_execute", customPermissions);
  const canManageSessions = hasPermission(role, "sessions_manage", customPermissions);
  const canManageKeys = hasPermission(role, "keys_manage", customPermissions);

  const copyId = async () => {
    if (!ctx.kind) {
      push({ title: "No context selected", body: "Open a card or row first.", tone: "warn" });
      return;
    }
    const data = (ctx.data ?? {}) as Record<string, unknown>;
    const id = String(data.id ?? data.fingerprint ?? data.source ?? ctx.title);
    try { await navigator.clipboard.writeText(id); push({ title: "Copied", body: id, tone: "ok" }); }
    catch { push({ title: "Copy unavailable", body: id, tone: "warn" }); }
  };

  const advanceHeal = useMutation({
    mutationFn: (id: string) => api.advanceHealing(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["healings"] }); push({ title: "Healing advanced", tone: "ok" }); },
  });
  const revokeSession = useMutation({
    mutationFn: (id: string) => api.revokeSession(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sessions"] }); push({ title: "Session revoked", tone: "ok" }); clear(); },
  });
  const rotateKey = useMutation({
    mutationFn: (id: string) => api.rotateKey(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["keys"] }); push({ title: "Key rotating", tone: "info" }); },
  });
  const revokeKey = useMutation({
    mutationFn: (id: string) => api.revokeKey(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["keys"] }); push({ title: "Key revoked", tone: "ok" }); },
  });

  const data = (ctx.data ?? {}) as Record<string, unknown>;
  const id = String(data.id ?? "");

  return (
    <>
      <button type="button" className="drawer-scrim" aria-label="Close context drawer" onClick={() => setDrawer("closed")} />
      <aside
        className="drawer relative flex flex-col glass border-l overflow-hidden"
        style={{
          borderColor: "var(--border)",
          transform: drawer === "closed" ? "translateX(20px)" : "none",
          opacity: drawer === "closed" ? 0 : 1,
          pointerEvents: drawer === "closed" ? "none" : "auto",
          transition: "transform 360ms cubic-bezier(.16,1,.3,1), opacity 280ms ease",
        }}
        aria-label="Context drawer"
      >
        <button
          type="button"
          className="drawer-resize-handle"
          aria-label="Resize context drawer"
          aria-orientation="vertical"
          aria-valuemin={DRAWER_MIN_W}
          aria-valuemax={DRAWER_MAX_W}
          aria-valuenow={drawerWidth}
          onMouseDown={onResizeStart}
          onKeyDown={onResizeKey}
          tabIndex={drawer === "open" ? 0 : -1}
        />
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center gap-2 text-ink-hi font-display font-semibold text-base min-w-0">
            <span className="chip info">Context</span>
            <span className="truncate">{ctx.title}</span>
          </div>
          <button className="w-9 h-9 rounded-full border bg-bg-glass text-ink hover:bg-bg-glassHi transition" style={{ borderColor: "var(--border)" }} onClick={() => setDrawer("closed")} aria-label="Close drawer">
            <I.close width={16} height={16} className="m-auto" />
          </button>
        </div>
        <div className="px-4 py-2 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="tabs" role="tablist">
            {(["overview", "activity", "wisdom"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-auto px-4 py-4 scroll-fade">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${tab}-${ctx.title}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {ctx.kind ? <DrawerBody tab={tab} /> : (
                <div className="rounded-2xl border border-dashed px-5 py-6 text-center text-ink-muted text-sm" style={{ borderColor: "var(--border)" }}>
                  Select a card, row, or KPI to inspect it here.
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="px-4 py-3 border-t flex flex-wrap gap-2" style={{ borderColor: "var(--border)" }}>
          {ctx.kind === "healing" && canAdvanceHealing && id && data.status !== "restored" && (
            <button className="btn btn-sm btn-primary" onClick={() => advanceHeal.mutate(id)} disabled={advanceHeal.isPending}>
              <I.bolt width={12} height={12} /> Advance
            </button>
          )}
          {ctx.kind === "session" && canManageSessions && id && (
            <button className="btn btn-sm btn-danger" onClick={() => revokeSession.mutate(id)} disabled={revokeSession.isPending}>
              Revoke session
            </button>
          )}
          {ctx.kind === "key" && canManageKeys && id && data.status === "active" && (
            <>
              <button className="btn btn-sm" onClick={() => rotateKey.mutate(id)} disabled={rotateKey.isPending}>
                <I.refresh width={12} height={12} /> Rotate
              </button>
              <button className="btn btn-sm btn-danger" onClick={() => revokeKey.mutate(id)} disabled={revokeKey.isPending}>
                Revoke
              </button>
            </>
          )}
          {ctx.kind === "platform" && (
            <button className="btn btn-sm" onClick={() => navigate("/platforms")}>View all platforms</button>
          )}
          {ctx.kind === "event" && (
            <button className="btn btn-sm" onClick={() => navigate("/events")}>View all events</button>
          )}
          {ctx.kind === "oracle" && (
            <button className="btn btn-sm" onClick={() => navigate("/oracle")}>Open Oracle</button>
          )}
          <button className="btn btn-sm btn-ghost" disabled={!ctx.kind} onClick={copyId}><I.copy width={14} height={14} /> Copy id</button>
          <button className="btn btn-sm btn-ghost" disabled={!ctx.kind} onClick={() => { clear(); push({ title: "Context cleared", tone: "info" }); }}>Clear</button>
        </div>
      </aside>
    </>
  );
}

function DrawerBody({ tab }: { tab: "overview" | "activity" | "wisdom" }) {
  const ctx = useSelection((s) => s.ctx);
  const data = (ctx.data ?? {}) as Record<string, unknown>;
  const timeline = [
    data.updatedAt && ["Updated", String(data.updatedAt)],
    data.lastEventAt && ["Last event", String(data.lastEventAt)],
    data.lastUsedAt && ["Last used", String(data.lastUsedAt)],
    data.createdAt && ["Created", String(data.createdAt)],
    data.startedAt && ["Started", String(data.startedAt)],
    data.ts && ["Signal received", String(data.ts)],
  ].filter(Boolean) as [string, string][];
  const activity: [string, string][] = timeline.length ? timeline : [["Selected", new Date().toISOString()]];
  if (tab === "wisdom") {
    const status = String(data.status ?? data.level ?? data.severity ?? "observed");
    return (
      <div className="flex flex-col gap-3">
        <blockquote className="rounded-2xl border-l-4 px-4 py-3 italic font-serif text-base text-ink-muted leading-relaxed" style={{ borderColor: "var(--gold)", background: "rgba(246,196,83,.08)" }}>
          This {ctx.kind} is {status}; inspect the fields, then follow the newest timestamp before escalating.
        </blockquote>
        <div className="rounded-2xl border px-4 py-3 text-sm text-ink-muted" style={{ borderColor: "var(--border)", background: "rgba(120,148,255,.05)" }}>
          Linked panels update this drawer in place, so operators can compare signals without losing the current page.
        </div>
      </div>
    );
  }
  if (tab === "activity") {
    return (
      <ul className="flex flex-col gap-2">
        {activity.map(([label, ts]) => (
          <li key={`${label}:${ts}`} className="flex gap-3 text-sm">
            <span className="w-2 h-2 mt-2 rounded-full bg-accent-sky shrink-0" />
            <div>
              <div className="text-ink">{label} · {ctx.kind}</div>
              <div className="text-ink-faint text-xs font-mono">{fmtRelative(ts)}</div>
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div>
      {Object.entries(data).map(([k, v]) => (
        <div
          key={k}
          className="grid gap-3 py-2.5 border-b last:border-b-0 text-sm items-start"
          style={{ borderColor: "var(--hairline)", gridTemplateColumns: "minmax(0, 7.5rem) minmax(0, 1fr)" }}
        >
          <span className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted leading-snug wrap-break-word pt-1">
            {k}
          </span>
          <div className="min-w-0">
            <DrawerValue value={v} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Renders a single field value in the context drawer.
 *
 *   • primitives                  → plain text, no wrapping
 *   • short arrays of primitives  → chip row
 *   • everything else (objects /
 *     deep arrays / huge blobs)   → indented JSON in a soft-wrapped pre with
 *                                   a bounded scroll viewport so the panel
 *                                   never needs horizontal scrolling
 */
function DrawerValue({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return <span className="text-ink-faint">—</span>;
  }
  if (typeof value !== "object") {
    return <span className="text-ink-hi wrap-break-word">{String(value)}</span>;
  }
  if (Array.isArray(value) && value.length > 0 && value.every((x) => typeof x === "string" || typeof x === "number")) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.map((item, i) => (
          <span key={i} className="chip text-[.7rem] font-mono">{String(item)}</span>
        ))}
      </div>
    );
  }
  let pretty: string;
  try {
    pretty = JSON.stringify(value, null, 2);
  } catch {
    pretty = String(value);
  }
  return (
    <pre
      className="font-mono text-[.72rem] leading-relaxed text-ink-muted rounded-lg border px-3 py-2 max-h-72 overflow-y-auto overflow-x-hidden"
      style={{
        borderColor: "var(--hairline)",
        background: "rgba(120,148,255,.04)",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        overflowWrap: "anywhere",
      }}
    >
      {pretty}
    </pre>
  );
}
