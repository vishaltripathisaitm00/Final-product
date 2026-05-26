import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { fmtRelative } from "@/lib/utils";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";

export function Sessions() {
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: api.sessions, refetchInterval: REFRESH_MS });
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);
  const qc = useQueryClient();
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canManageSessions = hasPermission(role, "sessions_manage", customPermissions);

  const revoke = useMutation({
    mutationFn: (id: string) => api.revokeSession(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      push({ title: "Session revoked", body: `Session ${id} terminated.`, tone: "ok" });
    },
    onError: () => push({ title: "Revoke failed", tone: "err" }),
  });

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">Operators · sessions</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Sessions</h1>
          <p className="mt-1 text-ink-muted">Who is in the sanctum right now.</p>
        </div>
        <button className="btn btn-sm" onClick={() => sessions.refetch()}><I.refresh width={14} height={14} /> Sync</button>
      </header>

      <div className="panel panel-fx panel-fx-hex">
        <div className="panel-b overflow-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left">
                {["User", "Persona", "Started", "Last event", "Events", "IP", ...(canManageSessions ? ["Actions"] : [])].map((h) => (
                  <th key={h} className="px-3 py-2 font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted border-b" style={{ borderColor: "var(--border)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(sessions.data ?? []).map((s, i) => (
                <motion.tr
                  key={s.id}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 8) * 0.02 }}
                  className="cursor-pointer hover:bg-[rgba(120,148,255,.05)] transition-colors"
                  onClick={() => { setCtx({ title: `Session · ${s.user}`, kind: "session", data: s }); setDrawer("open"); }}
                >
                  <td className="px-3 py-3 border-b" style={{ borderColor: "var(--hairline)" }}>
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full grid place-items-center font-mono font-bold text-xs text-[var(--on-accent)]" style={{ background: "var(--grad-primary)" }}>
                        {s.user.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="text-ink-hi font-medium">{s.user}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 border-b text-ink-muted" style={{ borderColor: "var(--hairline)" }}>
                    <span className="chip">{s.persona}</span>
                  </td>
                  <td className="px-3 py-3 border-b font-mono text-ink-muted" style={{ borderColor: "var(--hairline)" }}>{fmtRelative(s.startedAt)}</td>
                  <td className="px-3 py-3 border-b font-mono text-ink-muted" style={{ borderColor: "var(--hairline)" }}>{fmtRelative(s.lastEventAt)}</td>
                  <td className="px-3 py-3 border-b font-mono tabular-nums text-ink-hi" style={{ borderColor: "var(--hairline)" }}>{s.events}</td>
                  <td className="px-3 py-3 border-b font-mono text-ink-muted" style={{ borderColor: "var(--hairline)" }}>{s.ip}</td>
                  {canManageSessions && (
                    <td className="px-3 py-3 border-b" style={{ borderColor: "var(--hairline)" }}>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={(e) => { e.stopPropagation(); revoke.mutate(s.id); }}
                        disabled={revoke.isPending}
                      >
                        Revoke
                      </button>
                    </td>
                  )}
                </motion.tr>
              ))}
            </tbody>
          </table>
          {(sessions.data?.length ?? 0) === 0 && (
            <div className="rounded-2xl border border-dashed px-5 py-10 text-center text-ink-muted text-sm" style={{ borderColor: "var(--border)" }}>
              No active sessions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
