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
import type { Healing, HealingPlanInput, HealingStatus } from "@/lib/types";

const COLS: { id: HealingStatus; title: string; tone: string }[] = [
  { id: "detected", title: "Detected", tone: "amber" },
  { id: "planned", title: "Planned", tone: "info" },
  { id: "executing", title: "Executing", tone: "violet" },
  { id: "verified", title: "Verified", tone: "gold" },
  { id: "restored", title: "Restored", tone: "ok" },
];

export function Healings() {
  const heals = useQuery({ queryKey: ["healings"], queryFn: api.healings, refetchInterval: REFRESH_MS });
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<HealingPlanInput>({ target: "", action: "restart", dry_run: true, reason: "" });
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const canExecute = hasPermission(role, "healing_execute", customPermissions);
  const qc = useQueryClient();

  const advance = useMutation({
    mutationFn: (id: string) => api.advanceHealing(id),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["healings"] });
      push({
        title: result.evidence ? "Healing advanced with evidence" : "Healing advanced",
        body: result.evidence ? "Automated completion screenshot evidence was captured." : undefined,
        tone: "ok",
      });
    },
    onError: () => push({ title: "Advance failed", tone: "err" }),
  });
  const createPlan = useMutation({
    mutationFn: api.createHealing,
    onSuccess: (plan) => {
      qc.invalidateQueries({ queryKey: ["healings"] });
      qc.invalidateQueries({ queryKey: ["backend-summary"] });
      setCreateOpen(false);
      setForm({ target: "", action: "restart", dry_run: true, reason: "" });
      setCtx({ title: `Healing · ${plan.title}`, kind: "healing", data: plan });
      setDrawer("open");
      push({ title: "Healing plan created", body: plan.title, tone: "ok" });
    },
    onError: (err) => push({ title: "Plan creation failed", body: err instanceof Error ? err.message : "Check target/action.", tone: "err" }),
  });

  const grouped = COLS.map((c) => ({ ...c, items: (heals.data ?? []).filter((h) => h.status === c.id) }));

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">Heal · pipeline</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Self-healing</h1>
          <p className="mt-1 text-ink-muted">Every detected drift, planned response, and restored equilibrium.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => heals.refetch()}><I.refresh width={14} height={14} /> Sync</button>
          {canExecute && <button className="btn btn-sm btn-primary" onClick={() => setCreateOpen(true)}><I.plus width={14} height={14} /> New plan</button>}
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {grouped.map((c) => (
          <div key={c.id} className="panel panel-fx panel-fx-waves p-3 flex flex-col gap-2 min-h-[200px]">
            <div className="flex items-center justify-between font-mono text-[.7rem] uppercase tracking-[.18em]">
              <span className={`text-accent-${c.tone === "ok" ? "mint" : c.tone === "violet" ? "violet" : c.tone === "gold" ? "gold" : c.tone === "info" ? "sky" : "amber"}`}>{c.title}</span>
              <span className="text-ink-faint">{c.items.length}</span>
            </div>
            <div className="flex flex-col gap-2">
              {c.items.map((h) => (
                <Card key={h.id} h={h}
                  onSelect={() => { setCtx({ title: `Healing · ${h.title}`, kind: "healing", data: h }); setDrawer("open"); }}
                  onAdvance={() => advance.mutate(h.id)}
                  advancing={advance.isPending}
                  canAdvance={canExecute}
                />
              ))}
              {c.items.length === 0 && <div className="text-[.78rem] text-ink-faint italic">— quiet —</div>}
            </div>
          </div>
        ))}
      </div>

      <Modal open={createOpen && canExecute} onClose={() => setCreateOpen(false)} title="Create healing plan" actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setCreateOpen(false)}>Cancel</button>
          <button className="btn btn-sm btn-primary" disabled={createPlan.isPending || !form.target.trim() || !form.action.trim()} onClick={() => createPlan.mutate(cleanPlan(form))}>
            <I.bolt width={12} height={12} /> {createPlan.isPending ? "Creating..." : "Create plan"}
          </button>
        </>
      }>
        <div className="flex flex-col gap-3">
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Target</label>
            <input className="input" value={form.target} onChange={(event) => setForm((next) => ({ ...next, target: event.target.value }))} placeholder="prod/api-gateway or platform id" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {["restart", "drain-node", "redeploy-workload", "rotate-secret", "apply-config", "diagnose"].map((action) => (
              <button key={action} className={`btn btn-sm justify-start ${form.action === action ? "btn-primary" : ""}`} onClick={() => setForm((next) => ({ ...next, action }))}>
                {action}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3" style={{ borderColor: "var(--border)" }}>
            <span>
              <span className="block text-sm font-semibold text-ink-hi">Dry run first</span>
              <span className="block text-xs text-ink-muted">Plan safely before applying mutations.</span>
            </span>
            <button role="switch" aria-checked={!!form.dry_run} className="switch shrink-0" onClick={(event) => { event.preventDefault(); setForm((next) => ({ ...next, dry_run: !next.dry_run })); }} />
          </label>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Reason</label>
            <textarea className="input textarea" value={form.reason ?? ""} onChange={(event) => setForm((next) => ({ ...next, reason: event.target.value }))} placeholder="why this remediation is being planned" />
          </div>
        </div>
      </Modal>
    </div>
  );
}

function cleanPlan(form: HealingPlanInput): HealingPlanInput {
  return Object.fromEntries(
    Object.entries(form).filter(([, value]) => typeof value !== "string" || value.trim() !== "").map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
  ) as HealingPlanInput;
}

function Card({ h, onSelect, onAdvance, advancing, canAdvance: allowed }: { h: Healing; onSelect: () => void; onAdvance: () => void; advancing: boolean; canAdvance: boolean }) {
  const tone = h.severity === "critical" ? "err" : h.severity === "high" ? "warn" : h.severity === "med" ? "info" : "ok";
  const canAdvance = allowed && h.status !== "restored";
  return (
    <motion.div
      whileHover={{ y: -2 }}
      className="rounded-2xl border bg-bg-glass p-3 text-left transition-shadow hover:shadow-lift-2"
      style={{ borderColor: "var(--border)" }}
    >
      <button onClick={onSelect} className="w-full text-left">
        <div className="flex items-start gap-2">
          <div className="text-ink-hi font-semibold text-sm flex-1 leading-snug">{h.title}</div>
          <span className={`chip ${tone}`}>{h.severity}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {h.steps.map((s) => (
            <span key={s.name} className={`chip ${s.ok ? "ok" : ""}`} title={s.name}>
              {s.ok ? "✓" : "•"} {s.name}
            </span>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between text-ink-muted font-mono text-[.7rem]">
          <span>{h.platform}</span>
          <span>{fmtRelative(h.updatedAt)}</span>
        </div>
      </button>
      {canAdvance && (
        <button
          className="btn btn-primary btn-sm w-full mt-2"
          onClick={(e) => { e.stopPropagation(); onAdvance(); }}
          disabled={advancing}
        >
          <I.bolt width={12} height={12} /> Advance →
        </button>
      )}
    </motion.div>
  );
}
