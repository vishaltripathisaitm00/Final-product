import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { I } from "@/lib/icons";
import { api } from "@/lib/api";
import { useToasts } from "@/lib/store";
import { fmtRelative, stableSpark } from "@/lib/utils";
import { Sparkline } from "@/components/Sparkline";

type Row = Record<string, unknown>;

export function AIOpsOperations() {
  const push = useToasts((s) => s.push);
  const qc = useQueryClient();
  const ops = useQuery({ queryKey: ["agentic", "ops"], queryFn: api.agenticOps, refetchInterval: 10_000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["agentic", "ops"] });
  const sbHealth = useQuery({ queryKey: ["sandbox", "health"], queryFn: api.sandboxHealth, refetchInterval: 30_000 });
  const [sbManifest, setSbManifest] = useState("");
  const [sbNamespace, setSbNamespace] = useState("default");
  const [sbAutoPromote, setSbAutoPromote] = useState(false);
  const [sbResult, setSbResult] = useState<Record<string, unknown> | null>(null);
  const sbPipeline = useMutation({
    mutationFn: () => api.runSandboxPipeline({ manifest_yaml: sbManifest, namespace: sbNamespace, auto_promote: sbAutoPromote }),
    onSuccess: (result) => {
      setSbResult(result.result as Record<string, unknown>);
      push({ title: result.ok ? "Pipeline passed" : "Pipeline failed", body: result.ok ? "Validate and promote stages complete." : "Check pipeline result for details.", tone: result.ok ? "ok" : "warn" });
    },
    onError: (error) => push({ title: "Pipeline error", body: error instanceof Error ? error.message : "Could not run sandbox pipeline.", tone: "err" }),
  });

  const replay = useMutation({
    mutationFn: api.replayBrainCoreKnowledge,
    onSuccess: (result) => {
      refresh();
      push({ title: "Knowledge replay attempted", body: `${result.attempted} queued operation(s) checked.`, tone: "ok" });
    },
    onError: (error) => push({ title: "Replay failed", body: error instanceof Error ? error.message : "Could not replay queue.", tone: "err" }),
  });
  const lora = useMutation({
    mutationFn: () => api.startLoraTraining({ model: "gemma2:2b", dataset: "braincore-feedback-and-scd" }),
    onSuccess: (result) => {
      refresh();
      push({ title: "LoRA job queued", body: String(result.job.id ?? "training job"), tone: "ok" });
    },
    onError: (error) => push({ title: "LoRA job failed", body: error instanceof Error ? error.message : "Could not queue training.", tone: "err" }),
  });
  const evalRun = useMutation({
    mutationFn: () => api.runModelEvaluation({ model: "gemma2:2b", target: "kubernetes-openshift-eks-aks-gke-agentic" }),
    onSuccess: (result) => {
      refresh();
      push({ title: "Evaluation completed", body: `Score ${String(result.evaluation.score ?? "-")}`, tone: "ok" });
    },
    onError: (error) => push({ title: "Evaluation failed", body: error instanceof Error ? error.message : "Could not run evaluation.", tone: "err" }),
  });
  const rollback = useMutation({
    mutationFn: (id: string) => api.rollbackAgenticExecution(id),
    onSuccess: (result) => {
      refresh();
      push({ title: "Rollback bundle prepared", body: String(result.execution.id ?? "execution"), tone: "ok" });
    },
    onError: (error) => push({ title: "Rollback failed", body: error instanceof Error ? error.message : "Could not prepare rollback.", tone: "err" }),
  });

  const summary = ops.data;
  const queued = summary?.queued_knowledge ?? [];
  const executions = summary?.executions ?? [];
  const timeline = summary?.timeline ?? [];

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">Agentic AIOps · operations</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Sandbox, Evidence & Audit</h1>
          <p className="mt-1 text-ink-muted">Durable queues, execution packages, rollback bundles, model jobs, and audit evidence.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => ops.refetch()}><I.refresh width={14} height={14} /> Refresh</button>
          <button className="btn btn-sm" onClick={() => replay.mutate()} disabled={replay.isPending}><I.refresh width={14} height={14} /> Replay queue</button>
          <button className="btn btn-sm" onClick={() => evalRun.mutate()} disabled={evalRun.isPending}><I.shield width={14} height={14} /> Run eval</button>
          <button className="btn btn-sm btn-primary" onClick={() => lora.mutate()} disabled={lora.isPending}><I.bolt width={14} height={14} /> Queue LoRA</button>
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Metric label="Queued Knowledge" value={String(queued.length)} seed="queued-knowledge" />
        <Metric label="Executions" value={String(executions.length)} seed="executions" accent="var(--mint)" />
        <Metric label="Audit Events" value={String(timeline.length)} seed="audit-events" accent="var(--gold)" />
        <Metric label="Runner Tools" value={String((summary?.sandbox_runner?.tools as unknown[] | undefined)?.length ?? 0)} seed="runner-tools" accent="var(--rose)" />
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel title="Sandbox runner" kicker="guarded execution" rows={objectRows(summary?.sandbox_runner)} />
        <Panel title="Evidence worker" kicker="screenshots and reports" rows={objectRows(summary?.evidence_worker)} />
      </section>

      <section className="panel">
        <div className="panel-h">
          <div>
            <div className="panel-kicker">Execution packages</div>
            <div className="panel-title">Plan-to-run handoffs</div>
          </div>
          <span className="chip info">{executions.length} prepared</span>
        </div>
        <div className="panel-b grid grid-cols-1 lg:grid-cols-2 gap-3">
          {executions.length === 0 ? <Empty text="No converted plans yet. Use AI Control -> Prepare execution." /> : executions.map((item) => (
            <button key={String(item.id)} className="panel panel-b text-left" onClick={() => item.id && rollback.mutate(String(item.id))}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink-hi">{String(item.objective ?? item.id)}</div>
                  <div className="mt-1 text-xs text-ink-muted">{String(item.execution_target ?? "sandbox")} · {String(item.artifact_type ?? "artifact")}</div>
                </div>
                <span className={`chip ${/failed|required/i.test(String(item.status)) ? "warn" : "ok"}`}>{String(item.status ?? "prepared").replace(/_/g, " ")}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <Info label="policy" value={String((item.policy as Row | undefined)?.passed ?? false)} />
                <Info label="rollback" value={String((item.rollback as Row | undefined)?.required ?? true)} />
                <Info label="sha" value={String((item.artifact as Row | undefined)?.sha256 ?? "-").slice(0, 12)} />
                <Info label="updated" value={relative(item.updated_at)} />
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="panel">
          <div className="panel-h">
            <div>
              <div className="panel-kicker">BrainCore queue</div>
              <div className="panel-title">Durable knowledge replay</div>
            </div>
            <span className="chip info">{queued.length} item(s)</span>
          </div>
          <div className="panel-b flex flex-col gap-2">
            {queued.length === 0 ? <Empty text="No queued fallback knowledge." /> : queued.map((item) => <QueueRow key={String(item.id)} item={item} />)}
          </div>
        </section>

        <section className="panel">
          <div className="panel-h">
            <div>
              <div className="panel-kicker">Audit timeline</div>
              <div className="panel-title">Evidence chain</div>
            </div>
            <span className="chip info">{timeline.length} events</span>
          </div>
          <div className="panel-b max-h-[520px] overflow-auto">
            {timeline.length === 0 ? <Empty text="No audit events recorded yet." /> : timeline.map((item) => <TimelineRow key={String(item.id)} item={item} />)}
          </div>
        </section>
      </section>

      <section className="panel">
        <div className="panel-h">
          <div>
            <div className="panel-kicker">Ephemeral kind cluster</div>
            <div className="panel-title">Sandbox pipeline</div>
          </div>
          <span className={`chip ${sbHealth.data?.ok ? "ok" : sbHealth.data ? "warn" : "info"}`}>
            {sbHealth.data ? (sbHealth.data.ok ? "ready" : `kind:${sbHealth.data.kind ? "✓" : "✗"} kubectl:${sbHealth.data.kubectl ? "✓" : "✗"}`) : "checking…"}
          </span>
        </div>
        <div className="panel-b flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-faint">Namespace</label>
            <input
              className="input input-sm w-48"
              value={sbNamespace}
              onChange={(e) => setSbNamespace(e.target.value)}
              placeholder="default"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-faint">Manifest YAML</label>
            <textarea
              className="input font-mono text-xs leading-relaxed"
              rows={8}
              value={sbManifest}
              onChange={(e) => setSbManifest(e.target.value)}
              placeholder={"apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: my-app\n..."}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-muted cursor-pointer select-none">
            <input type="checkbox" checked={sbAutoPromote} onChange={(e) => setSbAutoPromote(e.target.checked)} className="rounded-sm" />
            Auto-promote on validate success
          </label>
          <div className="flex items-center gap-3">
            <button
              className="btn btn-sm btn-primary"
              onClick={() => sbPipeline.mutate()}
              disabled={sbPipeline.isPending || !sbManifest.trim()}
            >
              <I.bolt width={14} height={14} /> {sbPipeline.isPending ? "Running…" : "Run pipeline"}
            </button>
            {sbResult && (
              <span className={`chip ${sbResult.validate && (sbResult.validate as Row).passed ? "ok" : "warn"}`}>
                {sbResult.validate && (sbResult.validate as Row).passed ? "validate ✓" : "validate ✗"}
              </span>
            )}
          </div>
          {sbResult && (
            <pre className="rounded-xl border p-3 font-mono text-[.7rem] text-ink-muted overflow-auto max-h-[300px]" style={{ borderColor: "var(--hairline)" }}>
              {JSON.stringify(sbResult, null, 2)}
            </pre>
          )}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, seed, accent = "var(--sky)" }: { label: string; value: string; seed: string; accent?: string }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="panel panel-b">
      <div className="panel-kicker">{label}</div>
      <div className="mt-2 font-display text-2xl font-bold text-ink-hi">{value}</div>
      <Sparkline data={stableSpark(seed, 18, 20, 95)} stroke={accent} height={28} />
    </motion.div>
  );
}

function Panel({ title, kicker, rows }: { title: string; kicker: string; rows: Array<[string, unknown]> }) {
  return (
    <section className="panel">
      <div className="panel-h">
        <div>
          <div className="panel-kicker">{kicker}</div>
          <div className="panel-title">{title}</div>
        </div>
      </div>
      <div className="panel-b grid grid-cols-1 sm:grid-cols-2 gap-2">
        {rows.map(([key, value]) => <Info key={key} label={key} value={Array.isArray(value) ? value.join(", ") : String(value ?? "-")} />)}
      </div>
    </section>
  );
}

function QueueRow({ item }: { item: Row }) {
  return (
    <div className="rounded-2xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-ink-hi">{String(item.name ?? item.id)}</div>
          <div className="text-xs text-ink-muted">{String(item.kind ?? item.source_type ?? "source")} · {relative(item.updated_at ?? item.queued_at)}</div>
        </div>
        <span className={`chip ${item.status === "replayed" ? "ok" : item.status === "failed" ? "warn" : "info"}`}>{String(item.status ?? "queued")}</span>
      </div>
    </div>
  );
}

function TimelineRow({ item }: { item: Row }) {
  return (
    <div className="border-b py-3 last:border-b-0" style={{ borderColor: "var(--hairline)" }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-ink-hi">{String(item.summary ?? item.kind ?? item.id)}</div>
          <div className="mt-1 text-xs text-ink-muted">{String(item.kind ?? "audit")} · {relative(item.ts)}</div>
        </div>
        {Boolean(item.ref_id) && <span className="font-mono text-[.65rem] text-ink-faint">{String(item.ref_id).slice(0, 18)}</span>}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-bg-glass px-3 py-2" style={{ borderColor: "var(--hairline)" }}>
      <div className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-faint">{label.replace(/_/g, " ")}</div>
      <div className="mt-1 truncate text-sm font-semibold text-ink-hi">{value}</div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border px-4 py-5 text-center text-sm text-ink-muted" style={{ borderColor: "var(--border)" }}>{text}</div>;
}

function objectRows(value: unknown): Array<[string, unknown]> {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value as Row) : [];
}

function relative(value: unknown) {
  return typeof value === "string" && value ? fmtRelative(value) : "now";
}
