import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { platformSpark, stableSpark } from "@/lib/utils";
import { Sparkline } from "@/components/Sparkline";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { canAccessRoute, hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";
import { Modal } from "@/components/Modal";
import type { ConnectPlatformInput, Platform } from "@/lib/types";

const STATUSES = ["all", "healthy", "degraded", "syncing", "unreachable"] as const;
type Status = (typeof STATUSES)[number];

const PLATFORM_TYPES = [
  { value: "kubernetes", label: "Vanilla K8s" },
  { value: "eks", label: "EKS" },
  { value: "aks", label: "AKS" },
  { value: "gke", label: "GKE" },
  { value: "openshift", label: "OpenShift" },
] as const;

const emptyConnectForm: ConnectPlatformInput = {
  name: "",
  platform_type: "kubernetes",
  api_url: "",
  token: "",
  username: "",
  password: "",
  kubeconfig: "",
};

export function Platforms() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const platforms = useQuery({ queryKey: ["platforms"], queryFn: api.platforms, refetchInterval: REFRESH_MS });
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Status>("all");
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectForm, setConnectForm] = useState<ConnectPlatformInput>(emptyConnectForm);
  const [detailPlatform, setDetailPlatform] = useState<Platform | null>(null);
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canManagePlatforms = hasPermission(role, "platforms_manage", customPermissions);
  const canRunHealing = hasPermission(role, "healing_execute", customPermissions);
  const canViewRbac = canAccessRoute(role, "/rbac", customPermissions);

  const connectMutation = useMutation({
    mutationFn: api.connectPlatform,
    onSuccess: (platform) => {
      qc.invalidateQueries({ queryKey: ["platforms"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      qc.invalidateQueries({ queryKey: ["backend-summary"] });
      setConnectOpen(false);
      setConnectForm(emptyConnectForm);
      setCtx({ title: `Platform · ${platform.name}`, kind: "platform", data: platform });
      setDrawer("open");
      push({ title: "Platform connected", body: `${platform.name} is now visible in the lattice.`, tone: "ok" });
    },
    onError: (err) => {
      push({ title: "Connection failed", body: err instanceof Error ? err.message : "Could not connect platform.", tone: "err" });
    },
  });
  const disconnectMutation = useMutation({
    mutationFn: api.disconnectPlatform,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platforms"] });
      qc.invalidateQueries({ queryKey: ["backend-summary"] });
      setDetailPlatform(null);
      push({ title: "Platform disconnected", tone: "ok" });
    },
    onError: (err) => {
      push({ title: "Disconnect failed", body: err instanceof Error ? err.message : "Could not disconnect platform.", tone: "err" });
    },
  });

  const filtered = useMemo(() => {
    const list = platforms.data ?? [];
    return list.filter((p) =>
      (tab === "all" || p.status === tab) &&
      (q.trim() === "" || `${p.name} ${p.type} ${p.region} ${p.ownedBy}`.toLowerCase().includes(q.toLowerCase())),
    );
  }, [platforms.data, q, tab]);

  const counts = useMemo(() => {
    const all = platforms.data ?? [];
    return {
      healthy: all.filter((p) => p.status === "healthy").length,
      degraded: all.filter((p) => p.status === "degraded" || p.status === "syncing").length,
      unreachable: all.filter((p) => p.status === "unreachable").length,
      total: all.length,
    };
  }, [platforms.data]);

  const openDetail = (p: Platform) => {
    navigate(`/platforms/${encodeURIComponent(p.id)}`);
    setCtx({ title: `Platform · ${p.name}`, kind: "platform", data: p });
    setDrawer("open");
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="panel-kicker">Lattice · platforms</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Platforms</h1>
          <p className="mt-1 text-ink-muted">Every connected system reflected in the net of Indra.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-pill border bg-bg-glass min-w-[260px]" style={{ borderColor: "var(--border-strong)" }}>
            <I.search width={14} height={14} className="text-ink-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search platforms…" className="flex-1 bg-transparent text-sm text-ink-hi placeholder:text-ink-muted focus:outline-hidden" />
          </div>
          <div className="tabs">
            {STATUSES.map((s) => (
              <button key={s} className="tab" aria-selected={tab === s} onClick={() => setTab(s)}>{s}</button>
            ))}
          </div>
          {canViewRbac && <button className="btn btn-sm" onClick={() => navigate("/rbac")}><I.governance width={14} height={14} /> RBAC</button>}
          <button className="btn btn-sm" onClick={() => platforms.refetch()}><I.refresh width={14} height={14} /> Sync</button>
          {canManagePlatforms && <button className="btn btn-sm btn-primary" onClick={() => setConnectOpen(true)}><I.plus width={14} height={14} /> Connect</button>}
        </div>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <SumCard label="Total" value={counts.total} accent="var(--sky)" />
        <SumCard label="Healthy" value={counts.healthy} accent="var(--mint)" />
        <SumCard label="Degraded" value={counts.degraded} accent="var(--amber)" />
        <SumCard label="Unreachable" value={counts.unreachable} accent="var(--rose)" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((p, i) => (
          <Card key={p.id} p={p} index={i} canHeal={canRunHealing} onSelect={() => openDetail(p)} onQuickAction={(action) => {
            if (action === "Heal") {
              navigate("/healings");
              push({ title: `Healing context · ${p.name}`, body: "Create a remediation plan from the Self-healing board.", tone: "info" });
              return;
            }
            if (action === "View logs") {
              navigate(`/platforms/${encodeURIComponent(p.id)}#events`);
              return;
            }
            // "Health check" and any other generic quick-action: surface
            // the platform record in the side drawer for context.
            setCtx({ title: `${action} · ${p.name}`, kind: "platform", data: { ...p, action } });
            setDrawer("open");
            push({ title: `${action} · ${p.name}`, body: `${action} context opened for ${p.name}.`, tone: "info" });
          }} />
        ))}
        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed px-5 py-10 text-center text-ink-muted text-sm col-span-full" style={{ borderColor: "var(--border)" }}>
            No platforms match those filters.
          </div>
        )}
      </div>

      <Modal open={connectOpen && canManagePlatforms} onClose={() => setConnectOpen(false)} title="Connect new platform" actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setConnectOpen(false)}>Cancel</button>
          <button
            className="btn btn-sm btn-primary"
            disabled={connectMutation.isPending || !connectForm.name.trim()}
            onClick={() => connectMutation.mutate(cleanConnectPayload(connectForm))}
          >
            {connectMutation.isPending ? "Connecting..." : "Connect platform"}
          </button>
        </>
      }>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted">Bind directly into the Rust backend bridge when it is running, with local AETHER fallback for offline work.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PLATFORM_TYPES.map((type) => (
              <button
                key={type.value}
                className={`btn btn-sm text-left justify-start ${connectForm.platform_type === type.value ? "btn-primary" : ""}`}
                onClick={() => setConnectForm((form) => ({ ...form, platform_type: type.value }))}
              >
                {type.label}
              </button>
            ))}
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Name</label>
            <input className="input" value={connectForm.name} onChange={(e) => setConnectForm((form) => ({ ...form, name: e.target.value }))} placeholder="e.g. prod-k8s, payments-eks" />
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">API URL / endpoint</label>
            <input className="input" value={connectForm.api_url ?? ""} onChange={(e) => setConnectForm((form) => ({ ...form, api_url: e.target.value }))} placeholder="https://api.cluster.example:6443 or connection URL" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Username</label>
              <input className="input" value={connectForm.username ?? ""} onChange={(e) => setConnectForm((form) => ({ ...form, username: e.target.value }))} placeholder="optional" />
            </div>
            <div>
              <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Password</label>
              <input className="input" type="password" value={connectForm.password ?? ""} onChange={(e) => setConnectForm((form) => ({ ...form, password: e.target.value }))} placeholder="optional" />
            </div>
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Token</label>
            <input className="input" type="password" value={connectForm.token ?? ""} onChange={(e) => setConnectForm((form) => ({ ...form, token: e.target.value }))} placeholder="bearer/API token, optional" />
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Kubeconfig</label>
            <textarea className="input textarea" value={connectForm.kubeconfig ?? ""} onChange={(e) => setConnectForm((form) => ({ ...form, kubeconfig: e.target.value }))} placeholder="paste kubeconfig when connecting Kubernetes/OpenShift" />
          </div>
        </div>
      </Modal>

      <Modal open={!!detailPlatform} onClose={() => setDetailPlatform(null)} title={detailPlatform ? `Platform · ${detailPlatform.name}` : ""} wide actions={
        detailPlatform && (
          <>
            <button className="btn btn-sm" onClick={() => { push({ title: "Health check triggered", body: `Running diagnostics on ${detailPlatform.name}…`, tone: "info" }); }}>
              <I.bolt width={12} height={12} /> Health check
            </button>
            <button className="btn btn-sm" onClick={() => { push({ title: "Logs opened", body: `Streaming ${detailPlatform.name} logs…`, tone: "info" }); }}>
              <I.events width={12} height={12} /> View logs
            </button>
            {canManagePlatforms && <button className="btn btn-sm btn-danger" disabled={disconnectMutation.isPending} onClick={() => disconnectMutation.mutate(detailPlatform.id)}>
              {disconnectMutation.isPending ? "Disconnecting..." : "Disconnect"}
            </button>}
          </>
        )
      }>
        {detailPlatform && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                ["Type", detailPlatform.type],
                ["Region", detailPlatform.region],
                ["Status", detailPlatform.status],
                ["Latency", `${detailPlatform.latencyMs}ms`],
                ["Signal", String(detailPlatform.signalStrength)],
                ["Owner", detailPlatform.ownedBy],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl border px-3 py-2" style={{ borderColor: "var(--hairline)" }}>
                  <div className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted">{k}</div>
                  <div className="mt-1 text-sm font-semibold text-ink-hi">{v}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">{detailPlatform.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div>
            <Sparkline data={platformSpark(detailPlatform) ?? stableSpark(detailPlatform.id, 28, 20, 98)} stroke="var(--sky)" fill="rgba(95,200,255,.18)" height={80} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function cleanConnectPayload(form: ConnectPlatformInput): ConnectPlatformInput {
  return Object.fromEntries(
    Object.entries(form).filter(([, value]) => typeof value !== "string" || value.trim() !== "").map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
  ) as ConnectPlatformInput;
}

function SumCard({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="panel panel-b">
      <div className="font-mono text-[.66rem] uppercase tracking-[.18em]" style={{ color: accent }}>{label}</div>
      <div className="mt-1 font-display text-2xl font-bold text-ink-hi">{value}</div>
    </motion.div>
  );
}

function Card({ p, index, canHeal, onSelect, onQuickAction }: { p: Platform; index: number; canHeal: boolean; onSelect: () => void; onQuickAction: (action: string) => void }) {
  const tone = p.status === "healthy" ? "ok" : p.status === "degraded" || p.status === "syncing" ? "warn" : "err";
  // Prefer real CPU history from the Rust backend's 15s discovery sync;
  // fall back to a deterministic placeholder only when no samples exist.
  const realSpark = platformSpark(p);
  const sparkData = realSpark ?? stableSpark(`${p.id}:${p.signalStrength}`, 18, 36, 98);
  const sparkCaption = realSpark ? `CPU · last ${realSpark.length} samples` : "Awaiting samples";
  const sparkLast = sparkData[sparkData.length - 1] ?? 0;
  const signal = Math.round(typeof p.signalStrength === "number" ? p.signalStrength : 0);
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.03, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -4, scale: 1.01 }}
      className="panel panel-fx panel-fx-scan connected-card"
      style={{ cursor: "pointer" }}
    >
      <div className="panel-b" onClick={onSelect}>
        <div className="flex items-center gap-3">
          <span className="grid place-items-center w-10 h-10 rounded-xl font-mono font-bold text-accent-violet" style={{ background: "rgba(139,109,255,.18)" }}>
            {p.type.slice(0, 2).toUpperCase()}
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-ink-hi font-semibold truncate">{p.name}</div>
            <div className="font-mono text-[.7rem] uppercase tracking-[.14em] text-ink-muted">{p.type} · {p.region}</div>
          </div>
          <span className={`chip ${tone}`}>{p.status}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div><div className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">Nodes</div><b className="font-mono text-ink-hi">{p.nodeCount ?? 0}</b></div>
          <div><div className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">Workloads</div><b className="font-mono text-ink-hi">{p.workloadCount ?? 0}</b></div>
          <div><div className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">Signal</div><b className="font-mono text-ink-hi">{signal}%</b></div>
        </div>
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          {p.tags.map((t) => <span key={t} className="chip">{t}</span>)}
        </div>
        <div className="mt-3">
          <div className="flex items-center justify-between mb-1">
            <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted">{sparkCaption}</span>
            <span className="font-mono text-[.7rem] text-ink-hi">{Math.round(sparkLast)}%</span>
          </div>
          <Sparkline data={sparkData} stroke="var(--sky)" fill="rgba(95,200,255,.18)" height={32} />
        </div>
      </div>
      <div className="panel-f">
        <button className="btn btn-sm btn-primary" onClick={(e) => { e.stopPropagation(); onSelect(); }}><I.dashboard width={12} height={12} /> Dashboard</button>
        <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); onQuickAction("Health check"); }}><I.bolt width={12} height={12} /> Check</button>
        <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); onQuickAction("View logs"); }}><I.events width={12} height={12} /> Logs</button>
        {canHeal && <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); onQuickAction("Heal"); }}><I.heal width={12} height={12} /> Heal</button>}
      </div>
    </motion.div>
  );
}
