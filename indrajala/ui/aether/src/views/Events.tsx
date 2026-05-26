import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { fmtRelative } from "@/lib/utils";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";
import type { Level } from "@/lib/types";

const LEVELS = ["all", "INFO", "WARN", "ERROR", "DEBUG"] as const;
type Tab = (typeof LEVELS)[number];

export function Events() {
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const events = useQuery({
    queryKey: ["events", { level: tab === "all" ? undefined : tab, limit: 200 }],
    queryFn: () => api.events({ limit: 200, level: tab === "all" ? undefined : (tab as Level) }),
    refetchInterval: REFRESH_MS,
  });
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);
  const qc = useQueryClient();
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canAcknowledge = hasPermission(role, "events_ack", customPermissions);

  const ack = useMutation({
    mutationFn: (id: string) => api.acknowledgeEvent(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["events"] }); push({ title: "Event acknowledged", tone: "ok" }); },
  });

  const filtered = (events.data ?? []).filter((e) =>
    !search.trim() || `${e.source} ${e.message}`.toLowerCase().includes(search.toLowerCase())
  );

  const counts = {
    all: events.data?.length ?? 0,
    error: events.data?.filter((e) => e.level === "ERROR").length ?? 0,
    warn: events.data?.filter((e) => e.level === "WARN").length ?? 0,
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="panel-kicker">Stream · events</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Events</h1>
          <p className="mt-1 text-ink-muted">Every signal the lattice has felt in the last horizon.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-pill border bg-bg-glass min-w-[220px]" style={{ borderColor: "var(--border)" }}>
            <I.search width={14} height={14} className="text-ink-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events…" className="flex-1 bg-transparent text-sm text-ink-hi placeholder:text-ink-muted focus:outline-hidden" />
          </div>
          <div className="tabs">
            {LEVELS.map((l) => (
              <button key={l} className="tab" aria-selected={tab === l} onClick={() => setTab(l)}>{l}</button>
            ))}
          </div>
          <button className="btn btn-sm btn-ghost" onClick={() => events.refetch()}><I.refresh width={14} height={14} /> Sync</button>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="panel panel-fx panel-fx-particles tilt-3d panel-b"><div className="text-eyebrow">Total</div><div className="mt-1 font-display text-2xl font-bold text-ink-hi">{counts.all}</div></div>
        <div className="panel panel-fx panel-fx-waves tilt-3d panel-b"><div className="text-eyebrow text-accent-rose">Errors</div><div className="mt-1 font-display text-2xl font-bold text-accent-rose">{counts.error}</div></div>
        <div className="panel panel-fx panel-fx-scan tilt-3d panel-b"><div className="text-eyebrow text-accent-amber">Warnings</div><div className="mt-1 font-display text-2xl font-bold text-accent-amber">{counts.warn}</div></div>
      </div>

      <div className="panel panel-fx panel-fx-hex">
        <div className="panel-b">
          <ul className="flex flex-col gap-1.5">
            {filtered.map((e, i) => {
              const tone = e.level === "ERROR" ? "err" : e.level === "WARN" ? "warn" : e.level === "DEBUG" ? "info" : "ok";
              return (
                <motion.li
                  key={e.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 8) * 0.012 }}
                >
                  <div className="event-row w-full grid grid-cols-[64px_1fr_auto] sm:grid-cols-[64px_140px_1fr_88px_auto] items-center gap-2 px-3 py-2 rounded-2xl border border-transparent bg-[rgba(120,148,255,.04)] hover:border-line-strong hover:bg-bg-glassHi transition-all duration-150 ease-micro text-left">
                    <span className={`chip ${tone} justify-center`}>{e.level}</span>
                    <span className="hidden sm:block font-mono text-xs text-accent-sky truncate">{e.source}</span>
                    <button className="text-sm text-ink truncate text-left" onClick={() => { setCtx({ title: `Event · ${e.source}`, kind: "event", data: e }); setDrawer("open"); }}>
                      {e.message}
                    </button>
                    <span className="hidden sm:block text-right font-mono text-xs text-ink-faint">{fmtRelative(e.ts)}</span>
                    <div className="flex gap-1">
                      {canAcknowledge && (e.level === "ERROR" || e.level === "WARN") ? (
                        <button className="btn btn-sm btn-ghost" onClick={() => ack.mutate(e.id)} disabled={ack.isPending} title="Acknowledge">
                          ✓
                        </button>
                      ) : null}
                    </div>
                  </div>
                </motion.li>
              );
            })}
            {filtered.length === 0 && (
              <div className="rounded-2xl border border-dashed px-5 py-10 text-center text-ink-muted text-sm" style={{ borderColor: "var(--border)" }}>
                No events for this filter.
              </div>
            )}
          </ul>
        </div>
        <div className="panel-f">
          <span className="font-mono text-xs">{filtered.length} events shown</span>
        </div>
      </div>
    </div>
  );
}
