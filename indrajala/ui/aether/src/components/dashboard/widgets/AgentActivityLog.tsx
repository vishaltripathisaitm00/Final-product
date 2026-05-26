import { I } from "@/lib/icons";

interface LogEntry {
  id: string;
  agent: string;
  action: string;
  timestamp: string;
}

interface AgentActivityLogProps {
  logs?: LogEntry[];
  platformId: string;
}

export function AgentActivityLog({ logs = [] }: AgentActivityLogProps) {
  const data: LogEntry[] = logs.length > 0 ? logs : [
    { id: "1", agent: "narada-heal-0",       action: "Scanning for StatefulSet crash loops...",               timestamp: "3s ago"  },
    { id: "2", agent: "narada-security-1",   action: "Auditing compliance benchmarks against CIS-K8s...",     timestamp: "12s ago" },
    { id: "3", agent: "narada-telemetry-2",  action: "Regenerating active dashboard topology mapping...",     timestamp: "45s ago" },
  ];

  return (
    <div
      style={{
        background: "var(--sov-d1)",
        border: "1px solid var(--sov-border-hairline)",
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-4)",
        height: "100%",
        minHeight: 220,
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Top accent stripe */}
      <div
        style={{
          position: "absolute",
          top: 0, left: 0, right: 0,
          height: 2,
          background: "var(--sov-terracotta-500)",
          borderRadius: "var(--sov-radius) var(--sov-radius) 0 0",
        }}
      />
      <div
        className="type-data"
        style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-3)", paddingTop: "var(--sov-space-1)" }}
      >
        AGENT ACTIVITY LOG
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "var(--sov-space-2)", overflowY: "auto" }}>
        {data.map((log) => (
          <div
            key={log.id}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              padding: "var(--sov-space-2) var(--sov-space-3)",
              borderRadius: "var(--sov-radius)",
              background: "var(--sov-d2)",
              border: "1px solid var(--sov-border-hairline)",
            }}
          >
            <div
              style={{
                padding: 5,
                borderRadius: "var(--sov-radius)",
                background: "rgba(6,182,212,0.1)",
                color: "var(--sov-cyan-400)",
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              <I.oracle width={12} height={12} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    fontFamily: "var(--font-sovereign-mono)",
                    fontWeight: 700,
                    color: "var(--sov-text-primary)",
                    fontSize: 10,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {log.agent}
                </span>
                <span
                  className="type-data"
                  style={{ color: "var(--sov-text-muted)", flexShrink: 0 }}
                >
                  {log.timestamp}
                </span>
              </div>
              <p
                style={{
                  marginTop: 3,
                  color: "var(--sov-text-secondary)",
                  lineHeight: 1.4,
                  fontSize: 11,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {log.action}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
