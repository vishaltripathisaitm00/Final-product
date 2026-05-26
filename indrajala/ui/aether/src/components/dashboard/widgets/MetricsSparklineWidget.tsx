import { useEffect, useState } from "react";
import { Sparkline } from "@/components/Sparkline";

interface MetricsSparklineWidgetProps {
  platformId: string;
}

export function MetricsSparklineWidget({ platformId: _platformId }: MetricsSparklineWidgetProps) {
  const [cpuHistory, setCpuHistory] = useState<number[]>([45, 48, 52, 49, 58, 62, 60, 68, 70]);
  const [ramHistory, setRamHistory] = useState<number[]>([72, 74, 73, 75, 76, 75, 77, 78, 78]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCpuHistory((prev) => {
        const next = [...prev.slice(1)];
        const last = prev[prev.length - 1] ?? 50;
        next.push(Math.max(10, Math.min(100, last + Math.floor(Math.random() * 11) - 5)));
        return next;
      });
      setRamHistory((prev) => {
        const next = [...prev.slice(1)];
        const last = prev[prev.length - 1] ?? 70;
        next.push(Math.max(10, Math.min(100, last + Math.floor(Math.random() * 5) - 2)));
        return next;
      });
    }, 3000);
    return () => clearInterval(timer);
  }, []);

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
        gap: "var(--sov-space-3)",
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
        style={{ color: "var(--sov-text-muted)", paddingTop: "var(--sov-space-1)" }}
      >
        LIVE PERFORMANCE SIGNALS
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-4)", flex: 1 }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--sov-text-primary)" }}>Cluster CPU Usage</span>
            <span style={{ fontFamily: "var(--font-sovereign-mono)", fontSize: 12, fontWeight: 700, color: "var(--sov-cyan-400)" }}>
              {cpuHistory[cpuHistory.length - 1]}%
            </span>
          </div>
          <div style={{ height: 40 }}>
            <Sparkline data={cpuHistory} height={40} stroke="var(--sov-cyan-500)" fill="rgba(6,182,212,0.1)" />
          </div>
        </div>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--sov-text-primary)" }}>Cluster RAM Memory</span>
            <span style={{ fontFamily: "var(--font-sovereign-mono)", fontSize: 12, fontWeight: 700, color: "var(--sov-amber-400, var(--sov-amber-500))" }}>
              {ramHistory[ramHistory.length - 1]}%
            </span>
          </div>
          <div style={{ height: 40 }}>
            <Sparkline data={ramHistory} height={40} stroke="var(--sov-amber-500)" fill="rgba(245,158,11,0.1)" />
          </div>
        </div>
      </div>
    </div>
  );
}
