interface ServiceItem {
  name: string;
  status: "up" | "degraded" | "down";
  latency: number;
  uptime: string;
}

interface ServiceStatusTableProps {
  services?: ServiceItem[];
  platformId: string;
}

const STATUS_STYLE: Record<ServiceItem["status"], { color: string; bg: string }> = {
  up:       { color: "var(--sov-success)",         bg: "rgba(34,211,160,0.1)" },
  degraded: { color: "var(--sov-amber-500)",        bg: "rgba(245,158,11,0.1)" },
  down:     { color: "var(--sov-error)",            bg: "rgba(239,68,68,0.1)" },
};

export function ServiceStatusTable({ services = [] }: ServiceStatusTableProps) {
  const data: ServiceItem[] = services.length > 0 ? services : [
    { name: "auth-service",      status: "up",       latency: 24,  uptime: "99.98%" },
    { name: "payment-gateway",   status: "degraded", latency: 184, uptime: "99.85%" },
    { name: "notification-hub",  status: "up",       latency: 12,  uptime: "100.00%" },
    { name: "search-api",        status: "up",       latency: 45,  uptime: "99.95%" },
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
          background: "var(--sov-cyan-500)",
          borderRadius: "var(--sov-radius) var(--sov-radius) 0 0",
        }}
      />
      <div
        className="type-data"
        style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-3)", paddingTop: "var(--sov-space-1)" }}
      >
        SERVICE TOPOLOGY & HEALTH
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
        <table style={{ width: "100%", textAlign: "left", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--sov-border-hairline)" }}>
              {["Service", "Status", "Latency", "Uptime"].map((h, i) => (
                <th
                  key={h}
                  className="type-data"
                  style={{
                    padding: "6px 0",
                    color: "var(--sov-text-muted)",
                    textAlign: i > 1 ? "right" : i === 1 ? "center" : "left",
                    fontWeight: 600,
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((srv, i) => {
              const s = STATUS_STYLE[srv.status];
              return (
                <tr
                  key={i}
                  style={{
                    borderBottom: "1px solid var(--sov-border-hairline)",
                    transition: "background 120ms",
                  }}
                >
                  <td
                    style={{
                      padding: "8px 0",
                      fontFamily: "var(--font-sovereign-mono)",
                      fontSize: 11,
                      color: "var(--sov-text-primary)",
                      fontWeight: 600,
                    }}
                  >
                    {srv.name}
                  </td>
                  <td style={{ padding: "8px 0", textAlign: "center" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 6px",
                        borderRadius: "var(--sov-radius)",
                        fontSize: 9,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.1em",
                        color: s.color,
                        background: s.bg,
                        border: `1px solid ${s.color}40`,
                        fontFamily: "var(--font-sovereign-mono)",
                      }}
                    >
                      {srv.status}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: "8px 0",
                      textAlign: "right",
                      fontFamily: "var(--font-sovereign-mono)",
                      fontSize: 11,
                      color: "var(--sov-text-primary)",
                    }}
                  >
                    {srv.latency} ms
                  </td>
                  <td
                    style={{
                      padding: "8px 0",
                      textAlign: "right",
                      fontFamily: "var(--font-sovereign-mono)",
                      fontSize: 11,
                      color: "var(--sov-text-muted)",
                    }}
                  >
                    {srv.uptime}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
