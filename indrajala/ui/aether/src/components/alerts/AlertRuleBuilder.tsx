import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { I } from "@/lib/icons";

/**
 * AlertRuleBuilder allows operators to define threshold conditions for triggering platform alerts.
 */
export function AlertRuleBuilder() {
  const queryClient = useQueryClient();
  const [metric, setMetric] = useState("cpu_utilization");
  const [operator, setOperator] = useState(">");
  const [threshold, setThreshold] = useState(80);
  const [duration, setDuration] = useState("5m");
  const [severity, setSeverity] = useState("warning");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const saveRuleMutation = useMutation({
    mutationFn: async (ruleData: Record<string, unknown>) => {
      const res = await fetch(`${api.platforms()}/alerts/rules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ruleData),
      });
      if (!res.ok) throw new Error("Failed to save alert rule");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["alert-rules"] });
    },
  });

  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      await saveRuleMutation.mutateAsync({ metric, operator, threshold, duration, severity });
    } catch {
      /* failure is surfaced via the mutation state */
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="panel panel-fx panel-fx-particles flex flex-col p-4 bg-bg-glass border rounded-2xl">
      <div className="panel-kicker">POLICY CONFIGURATION</div>
      <h3 className="text-sm font-semibold text-ink-hi mb-3">Create Alert Threshold Rule</h3>

      <div className="flex flex-col gap-3">
        <div>
          <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">Metric Target</label>
          <select className="input text-xs" value={metric} onChange={(e) => setMetric(e.target.value)}>
            <option value="cpu_utilization">CPU Utilization (%)</option>
            <option value="memory_utilization">Memory Utilization (%)</option>
            <option value="http_error_rate">HTTP Error Rate (%)</option>
            <option value="latency_p95">P95 Request Latency (ms)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">Operator</label>
            <select className="input text-xs" value={operator} onChange={(e) => setOperator(e.target.value)}>
              <option value=">">Greater than (&gt;)</option>
              <option value="<">Less than (&lt;)</option>
              <option value="=">Equals (=)</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">Threshold</label>
            <input
              type="number"
              className="input text-xs"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">Duration Window</label>
            <select className="input text-xs" value={duration} onChange={(e) => setDuration(e.target.value)}>
              <option value="1m">1 minute</option>
              <option value="5m">5 minutes</option>
              <option value="15m">15 minutes</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">Severity</label>
            <select className="input text-xs" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <button
          className="btn btn-sm btn-primary bg-accent-sky text-black font-semibold mt-2 flex items-center justify-center gap-1.5"
          onClick={handleSave}
          disabled={isSubmitting}
        >
          <I.check width={12} height={12} />
          {isSubmitting ? "Saving..." : "Save Rule Target"}
        </button>
      </div>
    </div>
  );
}
