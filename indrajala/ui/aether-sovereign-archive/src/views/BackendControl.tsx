import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";
import { DataTable } from "@/components/DataTable";
import { Modal } from "@/components/Modal";
import type { BackendAction, BackendResourceGroup } from "@/lib/types";

export function BackendControl() {
  const qc = useQueryClient();
  const summary = useQuery({ queryKey: ["backend-summary"], queryFn: api.backendSummary, refetchInterval: 15_000 });
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const [active, setActive] = useState<string>("all");
  const [actionOpen, setActionOpen] = useState(false);
  const [selectedActionId, setSelectedActionId] = useState("");
  const [payloadText, setPayloadText] = useState("{}");

  const groups = summary.data?.groups ?? [];
  const actions = summary.data?.actions ?? [];
  const visible = useMemo(() => active === "all" ? groups : groups.filter((g) => g.id === active), [active, groups]);
  const totalRecords = groups.reduce((sum, group) => sum + group.count, 0);
  const available = groups.filter((group) => group.status === "ok").length;
  const selectedAction = actions.find((action) => action.id === selectedActionId) ?? actions[0];
  const activeActions = active === "all" ? actions : actions.filter((action) => action.resource === active);
  const canRunActions = hasPermission(role, "backend_actions", customPermissions);

  const open = (title: string, data: unknown) => {
    setCtx({ title, kind: "info", data });
    setDrawer("open");
  };

  const openAction = (action?: BackendAction, seed?: Record<string, unknown>) => {
    if (!canRunActions) {
      push({ title: "Action blocked", body: "Your role can inspect backend resources but cannot run control-plane actions.", tone: "warn" });
      return;
    }
    const next = action ?? activeActions[0] ?? actions[0];
    if (!next) {
      push({ title: "No backend actions", body: "The Rust action registry is empty.", tone: "warn" });
      return;
    }
    setSelectedActionId(next.id);
    setPayloadText(JSON.stringify({ ...next.payloadExample, ...(seed ?? {}) }, null, 2));
    setActionOpen(true);
  };

  const runAction = useMutation({
    mutationFn: async () => {
      if (!selectedAction) throw new Error("Choose a backend action.");
      const payload = JSON.parse(payloadText) as Record<string, unknown>;
      return api.runBackendAction(selectedAction.id, payload);
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["backend-summary"] });
      qc.invalidateQueries({ queryKey: ["platforms"] });
      qc.invalidateQueries({ queryKey: ["healings"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      open(`Action · ${selectedAction?.label ?? "Backend"}`, result);
      push({ title: "Backend action completed", body: selectedAction?.label, tone: "ok" });
    },
    onError: (err) => {
      push({ title: "Backend action failed", body: err instanceof Error ? err.message : "Check action payload.", tone: "err" });
    },
  });

  const onActionChange = (id: string) => {
    const next = actions.find((action) => action.id === id);
    setSelectedActionId(id);
    if (next) setPayloadText(JSON.stringify(next.payloadExample, null, 2));
  };

  return (
    <div className="flex flex-col gap-5 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="panel-kicker">Runtime · backend bridge</div>
          <h1 className="mt-1 font-display text-3xl md:text-4xl font-bold tracking-tight text-ink-hi">Backend Control</h1>
          <p className="mt-1 max-w-3xl text-ink-muted">Every Rust backend collection exposed through one AETHER operator surface.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => summary.refetch()}><I.refresh width={14} height={14} /> Sync</button>
          {canRunActions && <button className="btn btn-sm" onClick={() => openAction(activeActions[0])}><I.bolt width={14} height={14} /> Action console</button>}
          <button className="btn btn-sm btn-primary" onClick={() => open("Backend bridge", summary.data?.bridge ?? {})}><I.connector width={14} height={14} /> Inspect bridge</button>
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Metric label="Bridge" value={summary.data?.health ? "online" : "fallback"} tone={summary.data?.health ? "ok" : "warn"} />
        <Metric label="Resources" value={String(groups.length)} tone="info" />
        <Metric label="Available" value={String(available)} tone="ok" />
        <Metric label="Records" value={String(totalRecords)} tone="violet" />
      </section>

      <section className="panel panel-fx panel-fx-hex">
        <div className="panel-h flex-wrap gap-3">
          <div>
            <div className="panel-kicker">Backend · resources</div>
            <div className="panel-title">Live collections</div>
          </div>
        </div>
        <div className="px-5 pt-1 pb-3">
          <div className="tabs-scroll" role="tablist" aria-label="Backend resource filter">
            <button className="tab-pill" aria-selected={active === "all"} onClick={() => setActive("all")}>all</button>
            {groups.map((group) => (
              <button key={group.id} className="tab-pill" aria-selected={active === group.id} onClick={() => setActive(group.id)}>
                {group.label}
              </button>
            ))}
          </div>
        </div>
        <div className="panel-b flex flex-col gap-4">
          {summary.isError ? (
            <div className="rounded-2xl border border-dashed px-5 py-10 text-center text-ink-muted" style={{ borderColor: "var(--border)" }}>
              Backend summary could not be loaded.
            </div>
          ) : (
            visible.map((group) => (
              <motion.div
                key={group.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-3xl border bg-[rgba(120,148,255,.035)] p-3"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                  <div>
                    <div className="font-semibold text-ink-hi">{group.label}</div>
                    <div className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">{group.path}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canRunActions && actionsFor(group, actions).slice(0, 2).map((action) => (
                      <button key={action.id} className="btn btn-sm" onClick={() => openAction(action)}>
                        <I.bolt width={12} height={12} /> {action.label}
                      </button>
                    ))}
                    <button className={`chip ${group.status === "ok" ? "ok" : "warn"}`} onClick={() => open(group.label, group)}>
                      {group.status} · {group.count}
                    </button>
                  </div>
                </div>
                <DataTable
                  data={group.items.slice(0, 25)}
                  rowKey={(row) => String(row.id ?? row.name ?? row.title ?? JSON.stringify(row).slice(0, 40))}
                  onRowClick={(row) => open(`${group.label} record`, row)}
                  emptyMessage={group.error ?? `No ${group.label.toLowerCase()} records returned.`}
                  columns={columnsFor(group, actions, openAction, canRunActions)}
                  pageSize={8}
                />
              </motion.div>
            ))
          )}
        </div>
      </section>

      <Modal open={actionOpen && canRunActions} onClose={() => setActionOpen(false)} title="Backend action console" wide actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setActionOpen(false)}>Close</button>
          <button className="btn btn-sm btn-primary" disabled={runAction.isPending || !selectedAction} onClick={() => runAction.mutate()}>
            <I.bolt width={12} height={12} /> {runAction.isPending ? "Running..." : "Run action"}
          </button>
        </>
      }>
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
          <div className="flex flex-col gap-3">
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted">Action</label>
            <select className="input" value={selectedAction?.id ?? ""} onChange={(event) => onActionChange(event.target.value)}>
              {(activeActions.length ? activeActions : actions).map((action) => (
                <option key={action.id} value={action.id}>{action.label}</option>
              ))}
            </select>
            {selectedAction && (
              <div className="rounded-2xl border px-4 py-3 text-sm text-ink-muted" style={{ borderColor: "var(--border)" }}>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="chip info">{selectedAction.method}</span>
                  <span className="chip">{selectedAction.resource}</span>
                </div>
                <div className="font-mono text-xs break-all text-ink-hi">{selectedAction.path}</div>
                <p className="mt-2">{selectedAction.description}</p>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted">JSON payload</label>
            <textarea
              className="input textarea min-h-[340px] font-mono text-xs"
              spellCheck={false}
              value={payloadText}
              onChange={(event) => setPayloadText(event.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: "ok" | "warn" | "info" | "violet" }) {
  return (
    <button className="panel panel-fx panel-fx-cross panel-b text-left">
      <span className={`chip ${tone}`}>{label}</span>
      <div className="mt-3 font-display text-2xl font-bold text-ink-hi">{value}</div>
    </button>
  );
}

function actionsFor(group: BackendResourceGroup, actions: BackendAction[]) {
  return actions.filter((action) => action.resource === group.id);
}

function columnsFor(group: BackendResourceGroup, actions: BackendAction[], openAction: (action?: BackendAction, seed?: Record<string, unknown>) => void, canRunActions: boolean) {
  const groupActions = actionsFor(group, actions);
  const items = group.items;
  const keys = Array.from(new Set(items.flatMap((item) => Object.keys(item)))).filter((key) => !["password", "token", "secret", "kubeconfig"].includes(key.toLowerCase()));
  const selected = (keys.length ? keys : ["status", "summary"]).slice(0, 5);
  const columns = selected.map((key) => ({
    key,
    label: key.replace(/_/g, " "),
    render: (row: Record<string, unknown>) => formatCell(row[key]),
  }));
  if (canRunActions && groupActions.length > 0) {
    columns.push({
      key: "__actions",
      label: "actions",
      render: (row: Record<string, unknown>) => (
        <div className="flex flex-wrap gap-1">
          {groupActions.slice(0, 2).map((action) => (
            <button
              key={action.id}
              className="chip info"
              onClick={(event) => {
                event.stopPropagation();
                openAction(action, seedPayload(action, row));
              }}
            >
              {action.method}
            </button>
          ))}
        </div>
      ),
    });
  }
  return columns;
}

function seedPayload(action: BackendAction, row: Record<string, unknown>) {
  const seed: Record<string, unknown> = {};
  for (const param of action.pathParams ?? []) {
    if (row[param] !== undefined) seed[param] = row[param];
    else if (param === "id" && row.id !== undefined) seed.id = row.id;
  }
  return seed;
}

function formatCell(value: unknown) {
  if (value === undefined || value === null || value === "") return <span className="text-ink-faint">—</span>;
  if (typeof value === "boolean") return <span className={value ? "text-accent-mint" : "text-ink-muted"}>{value ? "yes" : "no"}</span>;
  if (typeof value === "number") return <span className="font-mono">{value.toLocaleString()}</span>;
  if (Array.isArray(value)) return <span className="font-mono text-xs">{value.slice(0, 3).join(", ")}</span>;
  if (typeof value === "object") return <code className="font-mono text-xs text-ink-muted">{JSON.stringify(value).slice(0, 90)}</code>;
  return <span className="text-ink">{String(value)}</span>;
}
