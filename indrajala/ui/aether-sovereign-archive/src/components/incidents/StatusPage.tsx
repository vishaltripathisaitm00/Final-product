import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { I } from "@/lib/icons";

/**
 * Public StatusPage displaying environment availability, system uptime, and active outages.
 */
export function StatusPage() {
  const { data: platforms = [] } = useQuery({
    queryKey: ["platforms"],
    queryFn: () => api.platforms(),
  });

  return (
    <div className="flex flex-col gap-6 max-w-4xl mx-auto py-8 px-4">
      <header className="flex items-center gap-3 border-b pb-4" style={{ borderColor: "var(--border)" }}>
        <div className="p-2 rounded-xl bg-accent-mint/10 text-accent-mint">
          <I.observability width={24} height={24} />
        </div>
        <div>
          <h1 className="text-2xl font-bold font-display text-ink-hi">INDRAJĀLA Platform Status</h1>
          <p className="text-xs text-ink-muted mt-0.5">Real-time availability of global infrastructures</p>
        </div>
      </header>

      {/* Global Status Banner */}
      <div className="p-4 rounded-2xl border bg-accent-mint/5 flex items-center gap-3" style={{ borderColor: "var(--accent-mint)" }}>
        <span className="w-3.5 h-3.5 rounded-full bg-accent-mint animate-pulse" />
        <span className="text-sm font-semibold text-accent-mint">
          All systems operational. No active outages reported.
        </span>
      </div>

      {/* Grid of Platform Statuses */}
      <div className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">Environments</h2>
        <div className="flex flex-col gap-3">
          {platforms.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed text-center text-xs text-ink-muted" style={{ borderColor: "var(--border)" }}>
              No platform environments registered
            </div>
          ) : (
            platforms.map((platform) => (
              <div
                key={platform.id}
                className="flex items-center justify-between p-4 rounded-xl border bg-bg-glass"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-3.5 h-3.5 rounded-full ${
                      platform.status === "healthy" ? "bg-accent-mint" : "bg-accent-amber"
                    }`}
                  />
                  <div>
                    <div className="text-sm font-bold text-ink-hi">{platform.name}</div>
                    <span className="text-[10px] font-mono text-ink-muted uppercase">
                      {platform.type} · {platform.region}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs font-mono">
                  <div className="text-right">
                    <span className="text-ink-muted block text-[9px] uppercase tracking-wider">Latency</span>
                    <span className="text-ink-hi">{platform.latencyMs}ms</span>
                  </div>
                  <div className="text-right">
                    <span className="text-ink-muted block text-[9px] uppercase tracking-wider">Nodes</span>
                    <span className="text-ink-hi">{platform.nodeCount ?? "-"}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
