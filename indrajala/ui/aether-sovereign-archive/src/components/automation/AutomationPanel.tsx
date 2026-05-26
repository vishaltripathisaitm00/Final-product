import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { I } from "@/lib/icons";
import { useToasts } from "@/lib/store";
import { AlertRuleBuilder } from "@/components/alerts/AlertRuleBuilder";

/** Human-readable cron expression preview. */
function cronPreview(expr: string): string {
  const parts = expr.trim().split(/\s+/);
  if (parts.length < 5) return expr;
  const [min, hr, dom, , dow] = parts;
  if (min === "0" && hr === "*") return "Every hour, on the hour";
  if (min === "*/5") return "Every 5 minutes";
  if (min === "*/15") return "Every 15 minutes";
  if (min === "0" && hr !== "*" && dom === "*" && dow === "*") return `Daily at ${hr}:00`;
  if (dow === "1-5" && min === "0") return `Weekdays at ${hr}:00`;
  return expr;
}

interface AutomationJob {
  id: string;
  name: string;
  cron: string;
  action: string;
  status: "active" | "paused" | "failed";
  lastRun: string | null;
  nextRun: string | null;
}

/**
 * AutomationPanel — cron-job builder + job list + embedded AlertRuleBuilder.
 */
export function AutomationPanel() {
  const push = useToasts((s) => s.push);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"jobs" | "alerts">("jobs");
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [cron, setCron] = useState("0 * * * *");
  const [action, setAction] = useState("health_check");

  const { data: workflows = [], isLoading } = useQuery({
    queryKey: ["automation-workflows"],
    queryFn: () => api.automationWorkflows(),
    staleTime: 15_000,
  });

  // Map automation workflows → AutomationJob shape
  const jobs: AutomationJob[] = workflows.map((w) => ({
    id: w.id,
    name: w.name,
    cron: w.trigger === "schedule" ? "0 * * * *" : w.trigger,
    action: w.steps?.[0]?.type ?? "detect",
    status: w.status === "enabled" ? "active" : w.status === "paused" ? "paused" : "failed",
    lastRun: w.lastRunAt ?? null,
    nextRun: w.nextRunAt ?? null,
  }));

  const toggleMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.toggleWorkflow(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["automation-workflows"] });
      push({ title: "Workflow updated", tone: "ok" });
    },
  });

  const handleCreateJob = () => {
    // Simulated — the real API would be POST /api/automation/jobs
    push({
      title: "Job created",
      body: `${name} scheduled: ${cronPreview(cron)}`,
      tone: "ok",
    });
    setShowForm(false);
    setName("");
    setCron("0 * * * *");
    setAction("health_check");
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">Operations · Automation</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">
            Automation Panel
          </h1>
          <p className="mt-1 text-ink-muted text-sm">
            Scheduled jobs, cron builder, and alert rule configuration.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="btn btn-sm btn-primary"
            onClick={() => setShowForm(!showForm)}
          >
            <I.plus width={14} height={14} /> New Job
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex gap-1 border-b" style={{ borderColor: "var(--border)" }}>
        {(["jobs", "alerts"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-xs font-mono uppercase tracking-wider border-b-2 transition-colors ${
              tab === t
                ? "border-accent-sky text-accent-sky font-bold"
                : "border-transparent text-ink-muted hover:text-ink-hi"
            }`}
          >
            {t === "jobs" ? "Scheduled Jobs" : "Alert Rules"}
          </button>
        ))}
      </div>

      {tab === "alerts" ? (
        <AlertRuleBuilder />
      ) : (
        <>
          {/* Create Job Form */}
          {showForm && (
            <div className="panel panel-b p-4 flex flex-col gap-3">
              <div className="panel-kicker">CREATE NEW JOB</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
                    Job Name
                  </label>
                  <input
                    className="input text-xs"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Daily Health Scan"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
                    Cron Expression
                  </label>
                  <input
                    className="input text-xs font-mono"
                    value={cron}
                    onChange={(e) => setCron(e.target.value)}
                    placeholder="0 * * * *"
                  />
                  <span className="text-[9px] text-ink-muted mt-0.5 block">
                    {cronPreview(cron)}
                  </span>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
                    Action Type
                  </label>
                  <select
                    className="input text-xs"
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                  >
                    <option value="health_check">Health Check</option>
                    <option value="generate_report">Generate Report</option>
                    <option value="create_ticket">Create Ticket</option>
                    <option value="model_retrain">Model Retrain</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <button className="btn btn-sm" onClick={() => setShowForm(false)}>
                  Cancel
                </button>
                <button
                  className="btn btn-sm btn-primary"
                  disabled={!name.trim()}
                  onClick={handleCreateJob}
                >
                  <I.check width={12} height={12} /> Create
                </button>
              </div>
            </div>
          )}

          {/* Jobs Table */}
          <div className="panel panel-b overflow-hidden">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="w-6 h-6 rounded-full border-2 border-accent-sky border-t-transparent animate-spin" />
              </div>
            ) : jobs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-ink-muted">
                <I.automation width={32} height={32} className="mb-2 opacity-40" />
                <span className="text-sm">No scheduled jobs configured</span>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-ink-muted" style={{ borderColor: "var(--border)" }}>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Schedule</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3">Last Run</th>
                    <th className="px-4 py-3 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <tr
                      key={job.id}
                      className="border-b hover:bg-bg-glass transition-colors"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <td className="px-4 py-3 font-semibold text-ink-hi">{job.name}</td>
                      <td className="px-4 py-3 font-mono text-ink-muted">
                        {cronPreview(job.cron)}
                      </td>
                      <td className="px-4 py-3 text-ink-muted capitalize">
                        {job.action.replace(/_/g, " ")}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            job.status === "active"
                              ? "bg-accent-mint/10 text-accent-mint"
                              : job.status === "paused"
                              ? "bg-accent-amber/10 text-accent-amber"
                              : "bg-accent-rose/10 text-accent-rose"
                          }`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-ink-muted">
                        {job.lastRun ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          className="btn btn-xs btn-ghost"
                          onClick={() =>
                            toggleMutation.mutate({
                              id: job.id,
                              status: job.status === "active" ? "paused" : "enabled",
                            })
                          }
                        >
                          {job.status === "active" ? "Pause" : "Resume"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
