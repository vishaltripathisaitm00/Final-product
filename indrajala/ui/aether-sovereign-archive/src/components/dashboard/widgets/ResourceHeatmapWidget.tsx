interface ResourceHeatmapWidgetProps {
  nodes?: Array<{ name: string; cpu: number; memory: number; storage: number }>;
  platformId: string;
}

/**
 * ResourceHeatmapWidget displays CPU, Memory, and Storage allocation across nodes in a pixel-perfect grid.
 */
export function ResourceHeatmapWidget({ nodes = [] }: ResourceHeatmapWidgetProps) {
  // If no data, use mock data
  const data = nodes.length > 0 ? nodes : [
    { name: "node-01", cpu: 82, memory: 74, storage: 61 },
    { name: "node-02", cpu: 45, memory: 88, storage: 49 },
    { name: "node-03", cpu: 91, memory: 95, storage: 80 },
    { name: "node-04", cpu: 12, memory: 34, storage: 22 },
    { name: "node-05", cpu: 65, memory: 58, storage: 71 },
    { name: "node-06", cpu: 38, memory: 44, storage: 40 },
  ];

  const getStyle = (value: number) => {
    if (value >= 90) return { bg: "rgba(239, 68, 68, 0.15)", border: "rgba(239, 68, 68, 0.3)", text: "#ef4444" }; // Critical
    if (value >= 75) return { bg: "rgba(245, 158, 11, 0.15)", border: "rgba(245, 158, 11, 0.3)", text: "var(--sov-amber-500)" };  // Warning
    return { bg: "rgba(78, 205, 196, 0.15)", border: "rgba(78, 205, 196, 0.3)", text: "var(--sov-cyan-400)" }; // Healthy
  };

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
      <div
        className="text-micro"
        style={{
          color: "var(--sov-text-muted)",
          letterSpacing: "0.1em",
          marginBottom: "var(--sov-space-3)",
          textTransform: "uppercase",
        }}
      >
        NODE RESOURCE ALLOCATION
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--sov-border-hairline)" }}>
              <th className="text-micro" style={{ padding: "8px 0", color: "var(--sov-text-muted)" }}>Node</th>
              <th className="text-micro" style={{ padding: "8px 0", textAlign: "center", color: "var(--sov-text-muted)" }}>CPU</th>
              <th className="text-micro" style={{ padding: "8px 0", textAlign: "center", color: "var(--sov-text-muted)" }}>Memory</th>
              <th className="text-micro" style={{ padding: "8px 0", textAlign: "center", color: "var(--sov-text-muted)" }}>Storage</th>
            </tr>
          </thead>
          <tbody>
            {data.map((node, i) => (
              <tr
                key={i}
                style={{
                  borderBottom: "1px solid var(--sov-border-hairline)",
                  transition: "background 150ms ease",
                }}
              >
                <td
                  style={{
                    padding: "10px 0",
                    fontFamily: "var(--font-sovereign-code)",
                    fontSize: 12,
                    fontWeight: 500,
                    color: "var(--sov-text-primary)",
                  }}
                >
                  {node.name}
                </td>
                <td style={{ padding: "10px 0", textAlign: "center" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontFamily: "var(--font-sovereign-mono)",
                      fontSize: 10,
                      fontWeight: 700,
                      backgroundColor: getStyle(node.cpu).bg,
                      border: `1px solid ${getStyle(node.cpu).border}`,
                      color: getStyle(node.cpu).text,
                      borderRadius: 4,
                      padding: "2px 6px",
                    }}
                  >
                    {node.cpu}%
                  </span>
                </td>
                <td style={{ padding: "10px 0", textAlign: "center" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontFamily: "var(--font-sovereign-mono)",
                      fontSize: 10,
                      fontWeight: 700,
                      backgroundColor: getStyle(node.memory).bg,
                      border: `1px solid ${getStyle(node.memory).border}`,
                      color: getStyle(node.memory).text,
                      borderRadius: 4,
                      padding: "2px 6px",
                    }}
                  >
                    {node.memory}%
                  </span>
                </td>
                <td style={{ padding: "10px 0", textAlign: "center" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontFamily: "var(--font-sovereign-mono)",
                      fontSize: 10,
                      fontWeight: 700,
                      backgroundColor: getStyle(node.storage).bg,
                      border: `1px solid ${getStyle(node.storage).border}`,
                      color: getStyle(node.storage).text,
                      borderRadius: 4,
                      padding: "2px 6px",
                    }}
                  >
                    {node.storage}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
