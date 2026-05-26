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
import { Modal } from "@/components/Modal";

export function Keys() {
  const keys = useQuery({ queryKey: ["keys"], queryFn: api.keys, refetchInterval: REFRESH_MS });
  const push = useToasts((s) => s.push);
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const qc = useQueryClient();
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canManageKeys = hasPermission(role, "keys_manage", customPermissions);
  const [showCreate, setShowCreate] = useState(false);
  const [newScope, setNewScope] = useState("read");
  const [newOwner, setNewOwner] = useState("");
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  const rotate = useMutation({
    mutationFn: (id: string) => api.rotateKey(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["keys"] }); push({ title: "Key rotating", body: "New fingerprint will appear in 2s.", tone: "info" }); },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.revokeKey(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["keys"] }); push({ title: "Key revoked", tone: "ok" }); },
  });
  const create = useMutation({
    mutationFn: () => api.createKey(newScope.split(",").map((s) => s.trim()), newOwner || "operator"),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["keys"] }); push({ title: "Key created", tone: "ok" }); setShowCreate(false); setNewScope("read"); setNewOwner(""); },
  });

  const toggleReveal = (id: string) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">Identity · keys</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">API keys</h1>
          <p className="mt-1 text-ink-muted">Credentials that authorize the lattice.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-sm" onClick={() => keys.refetch()}><I.refresh width={14} height={14} /> Sync</button>
          {canManageKeys && <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}><I.plus width={14} height={14} /> New key</button>}
        </div>
      </header>

      <div className="panel panel-fx panel-fx-hex">
        <div className="panel-b overflow-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left">
                {["Fingerprint", "Owner", "Scope", "Status", "Created", "Last used", "Actions"].map((h) => (
                  <th key={h} className="px-3 py-2 font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted border-b" style={{ borderColor: "var(--border)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(keys.data ?? []).map((k, i) => {
                const tone = k.status === "active" ? "ok" : k.status === "revoked" ? "err" : "warn";
                return (
                  <motion.tr
                    key={k.id}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i, 8) * 0.02 }}
                    className="cursor-pointer hover:bg-[rgba(120,148,255,.05)] transition-colors"
                    onClick={() => { setCtx({ title: `Key · ${k.fingerprint}`, kind: "key", data: k }); setDrawer("open"); }}
                  >
                    <td className="px-3 py-3 border-b font-mono text-ink-hi" style={{ borderColor: "var(--hairline)" }}>
                      <div className="flex items-center gap-2">
                        <span>{revealed.has(k.id) ? k.fingerprint : `${k.fingerprint.slice(0, 6)}••••••`}</span>
                        <button className="text-ink-muted hover:text-ink-hi transition-colors" onClick={(e) => { e.stopPropagation(); toggleReveal(k.id); }} title={revealed.has(k.id) ? "Hide" : "Reveal"}>
                          <I.observability width={14} height={14} />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-3 border-b text-ink" style={{ borderColor: "var(--hairline)" }}>{k.ownedBy}</td>
                    <td className="px-3 py-3 border-b" style={{ borderColor: "var(--hairline)" }}>
                      <div className="flex flex-wrap gap-1">{k.scope.map((s) => <span key={s} className="chip">{s}</span>)}</div>
                    </td>
                    <td className="px-3 py-3 border-b" style={{ borderColor: "var(--hairline)" }}><span className={`chip ${tone}`}>{k.status}</span></td>
                    <td className="px-3 py-3 border-b font-mono text-ink-muted" style={{ borderColor: "var(--hairline)" }}>{fmtRelative(k.createdAt)}</td>
                    <td className="px-3 py-3 border-b font-mono text-ink-muted" style={{ borderColor: "var(--hairline)" }}>{fmtRelative(k.lastUsedAt)}</td>
                    <td className="px-3 py-3 border-b" style={{ borderColor: "var(--hairline)" }}>
                      <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {canManageKeys && k.status === "active" && (
                          <>
                            <button className="btn btn-sm" onClick={() => rotate.mutate(k.id)} disabled={rotate.isPending}><I.refresh width={12} height={12} /> Rotate</button>
                            <button className="btn btn-danger btn-sm" onClick={() => revoke.mutate(k.id)} disabled={revoke.isPending}>Revoke</button>
                          </>
                        )}
                        <button className="btn btn-sm btn-ghost" onClick={() => { navigator.clipboard.writeText(k.fingerprint); push({ title: "Copied", body: k.fingerprint, tone: "ok" }); }}>
                          <I.copy width={12} height={12} />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={showCreate && canManageKeys} onClose={() => setShowCreate(false)} title="Create API key" actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setShowCreate(false)}>Cancel</button>
          <button className="btn btn-sm btn-primary" onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? "Creating…" : "Create key"}</button>
        </>
      }>
        <div className="flex flex-col gap-4">
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Scopes (comma separated)</label>
            <input className="input" value={newScope} onChange={(e) => setNewScope(e.target.value)} placeholder="read, write, admin" />
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Owner</label>
            <input className="input" value={newOwner} onChange={(e) => setNewOwner(e.target.value)} placeholder="operator" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
