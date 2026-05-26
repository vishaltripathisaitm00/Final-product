// AETHER v4 — StreamChart
//
// Animated multi-series area chart used as the Dashboard hero panel.
// Three stacked-area streams driven by the recent /metrics spark data:
// req/s, p95 latency, error rate. Pure SVG; no chart-lib dependency.
// Each stream draws in with stroke-dashoffset and a gradient fill that
// breathes via CSS animation. Live "now" cursor pings at the right edge.

import { AnimatePresence, motion } from "framer-motion";
import { useId, useMemo, useRef, useState } from "react";

interface Series {
  label: string;
  data: number[];
  color: string;
  glow: string;
  unit?: string;
}

interface Props {
  series: Series[];
  /** Optional headline metric shown top-right. */
  current?: { value: string; unit?: string; trend?: string; tone?: "ok" | "warn" | "err" };
}

export function StreamChart({ series, current }: Props) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Normalise every series into 0..1 against its own peak; we render
  // them stacked visually but each on its own band so they don't
  // collide. Bands divide the 0..H plot into N horizontal stripes.
  const W = 800;
  const H = 220;
  const PAD = 18;
  const N = Math.max(1, series.length);
  const bandH = (H - PAD * 2) / N;

  const paths = useMemo(() => {
    return series.map((s, idx) => {
      const data = s.data.length > 1 ? s.data : [0, 0];
      const max = Math.max(1e-6, Math.max(...data));
      const min = Math.min(...data);
      const range = Math.max(1e-6, max - min);
      const n = data.length;
      const top = PAD + idx * bandH;
      const bottom = top + bandH - 6;
      const pts = data.map((v, i) => {
        const x = PAD + ((W - PAD * 2) * i) / (n - 1);
        const norm = (v - min) / range;
        const y = bottom - norm * (bandH - 14);
        return [x, y] as [number, number];
      });
      const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
      const area = `${line} L${PAD + (W - PAD * 2)},${bottom} L${PAD},${bottom} Z`;
      const lastY = pts[pts.length - 1]?.[1] ?? bottom;
      return { line, area, top, bottom, bandH, lastY, ...s };
    });
  }, [series, bandH]);

  return (
    <div className="stream-chart">
      <header className="stream-chart-head">
        <div className="stream-chart-legend">
          {series.map((s) => (
            <span key={s.label} className="stream-chart-legend-item">
              <span className="stream-chart-dot" style={{ background: s.color, boxShadow: `0 0 10px ${s.color}` }} />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
        {current && (
          <div className="stream-chart-current">
            <span className="text-eyebrow">Now</span>
            <span className="stream-chart-value">
              {current.value}
              {current.unit && <span className="stream-chart-unit"> {current.unit}</span>}
            </span>
            {current.trend && <span className={`stream-chart-trend ${current.tone ?? "ok"}`}>{current.trend}</span>}
          </div>
        )}
      </header>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="stream-chart-svg"
        preserveAspectRatio="none"
        onMouseMove={(e) => {
          const svg = svgRef.current;
          if (!svg) return;
          const rect = svg.getBoundingClientRect();
          // Map screen X → viewBox X
          const xViewBox = ((e.clientX - rect.left) / rect.width) * W;
          // Find dominant series (the longest) to compute index
          const longest = series.reduce((a, b) => (b.data.length > a.data.length ? b : a), series[0] ?? { data: [] });
          const n = longest.data.length;
          if (n < 2) return;
          const norm = Math.max(0, Math.min(1, (xViewBox - PAD) / (W - PAD * 2)));
          const idx = Math.round(norm * (n - 1));
          setHoverIdx(idx);
          setHoverX(PAD + ((W - PAD * 2) * idx) / (n - 1));
        }}
        onMouseLeave={() => { setHoverIdx(null); setHoverX(null); }}
      >
        <defs>
          {paths.map((p, i) => (
            <linearGradient key={`g-${i}`} id={`stream-${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor={p.color} stopOpacity="0.45" />
              <stop offset="100%" stopColor={p.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
          <pattern id={`grid-${uid}`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(99,102,241,0.07)" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill={`url(#grid-${uid})`} />

        {paths.map((p, i) => (
          <g key={i}>
            <motion.path
              d={p.area}
              fill={`url(#stream-${uid}-${i})`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, delay: i * 0.12, ease: [0.16, 1, 0.3, 1] }}
            />
            <motion.path
              d={p.line}
              fill="none"
              stroke={p.color}
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ filter: `drop-shadow(0 0 6px ${p.glow})` }}
              initial={{ pathLength: 0, opacity: 0.7 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.1, delay: i * 0.12, ease: [0.16, 1, 0.3, 1] }}
            />
            {/* Live cursor on the right edge */}
            <motion.circle
              cx={W - PAD}
              cy={p.lastY}
              r="3.5"
              fill={p.color}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: [0.4, 1, 0.4], scale: [0.6, 1.2, 0.6] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut", delay: i * 0.2 }}
              style={{ filter: `drop-shadow(0 0 8px ${p.color})` }}
            />
            <line
              x1={W - PAD} y1={p.top}
              x2={W - PAD} y2={p.bottom}
              stroke={p.color}
              strokeOpacity="0.18"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
            {/* Cursor-tracked point + crosshair */}
            {hoverIdx !== null && p.data[hoverIdx] !== undefined && (() => {
              const n = p.data.length;
              const x = PAD + ((W - PAD * 2) * hoverIdx) / (n - 1);
              const max = Math.max(1e-6, Math.max(...p.data));
              const min = Math.min(...p.data);
              const range = Math.max(1e-6, max - min);
              const norm = (p.data[hoverIdx]! - min) / range;
              const y = (p.bottom) - norm * (p.bandH - 14);
              return (
                <g key={`hover-${i}`} pointerEvents="none">
                  <circle cx={x} cy={y} r="4.5" fill={p.color} stroke="var(--bg-base)" strokeWidth="1.5" style={{ filter: `drop-shadow(0 0 8px ${p.color})` }} />
                </g>
              );
            })()}
          </g>
        ))}

        {/* Vertical crosshair line + sample-index pill */}
        {hoverX !== null && hoverIdx !== null && (
          <g pointerEvents="none">
            <line
              x1={hoverX} y1={PAD - 4}
              x2={hoverX} y2={H - PAD + 4}
              stroke="var(--accent-primary)"
              strokeOpacity="0.5"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
          </g>
        )}
      </svg>

      {/* Cursor readout — floats above the SVG using % position */}
      <AnimatePresence>
        {hoverIdx !== null && hoverX !== null && (() => {
          const longest = series.reduce((a, b) => (b.data.length > a.data.length ? b : a), series[0] ?? { data: [] });
          const n = Math.max(2, longest.data.length);
          const xPct = (hoverX / W) * 100;
          // Place the readout to the right of the cursor unless past the
          // 65% mark — then flip it to the left side so it stays visible.
          const flip = xPct > 65;
          return (
            <motion.div
              key="readout"
              initial={{ opacity: 0, y: 4, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.96 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="stream-chart-readout"
              style={{
                left: flip ? `calc(${xPct}% - 8px)` : `calc(${xPct}% + 14px)`,
                transform: flip ? "translateX(-100%)" : undefined,
              }}
            >
              <div className="stream-chart-readout-head">
                <span className="text-eyebrow">Sample {hoverIdx + 1} / {n}</span>
              </div>
              <ul className="stream-chart-readout-rows">
                {series.map((s) => {
                  const v = s.data[hoverIdx];
                  const display = v === undefined ? "—" : Number.isInteger(v) ? String(v) : v.toFixed(2);
                  return (
                    <li key={s.label}>
                      <span className="stream-chart-readout-dot" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} />
                      <span className="stream-chart-readout-label">{s.label}</span>
                      <span className="stream-chart-readout-val">{display}{s.unit ? ` ${s.unit}` : ""}</span>
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
