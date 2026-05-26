interface AlertItem {
  id: string;
  title: string;
  severity: "critical" | "warning" | "info";
  timestamp: string;
  message: string;
}

interface AlertTimelineWidgetProps {
  alerts?: AlertItem[];
  platformId: string;
}

const SEVERITY_COLOR: Record<AlertItem["severity"], string> = {
  critical: "var(--sov-error)",
  warning:  "var(--sov-amber-500)",
  info:     "var(--sov-cyan-400)",
};

export function AlertTimelineWidget({ alerts = [] }: AlertTimelineWidgetProps) {
  const data: AlertItem[] = alerts.length > 0 ? alerts : [
    {
      id: "a1",
      title: "StatefulSet Restart Loop",
      severity: "critical",
      timestamp: "10m ago",
      message: "Database-replica cluster pod experienced OOMKilled",
    },
    {
      id: "a2",
      title: "High API Latency Peak",
      severity: "warning",
      timestamp: "24m ago",
      message: "Ingress controller latency exceeded 350ms average threshold",
    },
    {
      id: "a3",
      title: "SSL Certificate Rotated",
      severity: "info",
      timestamp: "1h ago",
      message: "Nārada auto-remediation successfully rotated gateway SSL certs",
    },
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
          background: "var(--sov-error)",
          borderRadius: "var(--sov-radius) var(--sov-radius) 0 0",
        }}
      />
      <div
        className="type-data"
        style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-3)", paddingTop: "var(--sov-space-1)" }}
      >
        INCIDENT ALERT TIMELINE
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "var(--sov-space-4)", overflowY: "auto" }}>
        {data.map((alert, idx) => (
          <div key={alert.id} style={{ position: "relative", display: "flex", gap: 12, fontSize: 12 }}>
            {/* Timeline connector */}
            {idx !== data.length - 1 && (
              <div
                style={{
                  position: "absolute",
                  left: 7,
                  top: 18,
                  bottom: -22,
                  width: 2,
                  background: "var(--sov-border-hairline)",
                }}
              />
            )}
            {/* Status dot */}
            <div style={{ position: "relative", display: "flex", alignItems: "flex-start", paddingTop: 2 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  border: `2px solid ${SEVERITY_COLOR[alert.severity]}`,
                  background: "var(--sov-d0)",
                  flexShrink: 0,
                  zIndex: 1,
                  display: "block",
                  boxShadow: `0 0 6px ${SEVERITY_COLOR[alert.severity]}60`,
                }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontWeight: 600, color: "var(--sov-text-primary)", fontSize: 12 }}>{alert.title}</span>
                <span
                  className="type-data"
                  style={{ color: "var(--sov-text-muted)", flexShrink: 0 }}
                >
                  {alert.timestamp}
                </span>
              </div>
              <p style={{ marginTop: 3, color: "var(--sov-text-secondary)", lineHeight: 1.4, fontSize: 11 }}>{alert.message}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
