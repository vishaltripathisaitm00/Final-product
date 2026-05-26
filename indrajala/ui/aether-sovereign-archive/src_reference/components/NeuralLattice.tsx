// AETHER v4 — NeuralLattice (Cosmic Constellation)
//
// Animated platform-topology constellation with depth + ambience even when
// only a single node is connected. Layers (back → front):
//
//   1. Hexagonal grid pattern (SVG <pattern>) — gives the canvas a sense
//      of mesh. Fades from center outward via radial mask.
//   2. Twinkling starfield — 80 randomly-placed dots with staggered
//      opacity loops. Makes the canvas feel alive between nodes.
//   3. Phantom orbits — 5 concentric curved paths, two of which rotate.
//      Each path carries a small "comet" that sweeps the orbit.
//   4. Radar sweep — a slowly-rotating conic gradient pinned to the hub,
//      sweeping every ~8s. Pure CSS, theme-aware.
//   5. Real edges + flowing packets between hub and every platform node.
//   6. Multi-layer node glow halos (3 rings of decreasing opacity).
//
// Theme-aware: every fill/stroke references CSS variables, so the canvas
// reads correctly in both Noir and Lumen.

import { useMemo, useState, useId } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { HoverTip } from "./HoverTip";
import { fmtInt, fmtRelative } from "@/lib/utils";
import type { Platform } from "@/lib/types";

interface Props {
  platforms: Platform[];
  hub: { healthy: number; degraded: number; down: number; total: number };
}

export function NeuralLattice({ platforms, hub }: Props) {
  const nav = useNavigate();
  const [hoverId, setHoverId] = useState<string | null>(null);
  const uid = useId().replace(/[^a-z0-9]/gi, "");

  const W = 520;
  const H = 360;
  const CX = W / 2;
  const CY = H / 2;
  const R  = Math.min(W, H) * 0.34;

  // Stars — deterministic seed so they don't reshuffle every render.
  const stars = useMemo(() => {
    const list: Array<{ x: number; y: number; r: number; delay: number; dur: number }> = [];
    let seed = 7;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < 90; i++) {
      list.push({
        x: rng() * W,
        y: rng() * H,
        r: 0.4 + rng() * 1.4,
        delay: rng() * 3,
        dur: 1.8 + rng() * 3,
      });
    }
    return list;
  }, []);

  const ordered = useMemo(() => {
    const rank = (s: string) => s === "unreachable" ? 0 : s === "degraded" ? 1 : s === "syncing" ? 2 : 3;
    return [...platforms].sort((a, b) => rank(a.status) - rank(b.status));
  }, [platforms]);

  const nodes = useMemo(() => ordered.slice(0, 14).map((p, i, arr) => {
    const angle = -Math.PI / 2 + (i / Math.max(1, arr.length)) * Math.PI * 2;
    return {
      p,
      x: CX + Math.cos(angle) * R,
      y: CY + Math.sin(angle) * R,
      angle,
      tone:
        p.status === "healthy" ? "ok" :
        p.status === "degraded" || p.status === "syncing" ? "warn" :
        "err",
    };
  }), [ordered]);

  // Phantom orbits — radii fractions of R
  const orbitRadii = [0.35, 0.55, 0.78, 1.0, 1.18];

  // Comets — small particles that sweep around an orbit
  const comets = orbitRadii.slice(0, 3);

  return (
    <div className="lattice">
      <svg viewBox={`0 0 ${W} ${H}`} className="lattice-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* Hex grid pattern */}
          <pattern id={`lattice-hex-${uid}`} width="32" height="28" patternUnits="userSpaceOnUse" patternTransform="translate(0 0)">
            <path
              d="M 16 0 L 32 8 L 32 20 L 16 28 L 0 20 L 0 8 Z"
              fill="none"
              stroke="var(--accent-primary)"
              strokeOpacity="0.10"
              strokeWidth="0.5"
            />
          </pattern>
          <radialGradient id={`lattice-hex-mask-${uid}`} cx="50%" cy="50%" r="60%">
            <stop offset="0%"   stopColor="#000" stopOpacity="1" />
            <stop offset="60%"  stopColor="#000" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#000" stopOpacity="0" />
          </radialGradient>
          <mask id={`lattice-hex-fade-${uid}`}>
            <rect width={W} height={H} fill={`url(#lattice-hex-mask-${uid})`} />
          </mask>

          {/* Radar sweep gradient (rotating) */}
          <radialGradient id={`lattice-radar-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%"  stopColor="var(--accent-primary)" stopOpacity="0.35" />
            <stop offset="60%" stopColor="var(--accent-primary)" stopOpacity="0" />
          </radialGradient>

          {/* Hub halo */}
          <radialGradient id={`lattice-hub-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%"  stopColor="var(--accent-primary)" stopOpacity="0.6" />
            <stop offset="60%" stopColor="var(--status-purple)"  stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--status-purple)" stopOpacity="0" />
          </radialGradient>

          {/* Edge gradient */}
          <linearGradient id={`lattice-edge-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%"   stopColor="var(--accent-primary)" stopOpacity="0.06" />
            <stop offset="50%"  stopColor="var(--accent-primary)" stopOpacity="0.6" />
            <stop offset="100%" stopColor="var(--status-purple)"  stopOpacity="0.06" />
          </linearGradient>

          <filter id={`lattice-glow-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" />
          </filter>

          {/* Conic-sweep emulation: rotate this gradient around the hub */}
          <linearGradient id={`lattice-sweep-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%"   stopColor="var(--accent-primary)" stopOpacity="0" />
            <stop offset="80%"  stopColor="var(--accent-primary)" stopOpacity="0.30" />
            <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* ░ Layer 1: hexagonal grid (masked to fade outward) */}
        <g mask={`url(#lattice-hex-fade-${uid})`}>
          <rect width={W} height={H} fill={`url(#lattice-hex-${uid})`} />
        </g>

        {/* ░ Layer 2: twinkling starfield */}
        <g className="lattice-stars">
          {stars.map((s, i) => (
            <motion.circle
              key={i}
              cx={s.x}
              cy={s.y}
              r={s.r}
              fill="var(--text-secondary)"
              animate={{ opacity: [0.05, 0.6, 0.05] }}
              transition={{ duration: s.dur, repeat: Infinity, delay: s.delay, ease: "easeInOut" }}
            />
          ))}
        </g>

        {/* ░ Layer 3: phantom orbits */}
        <g transform={`translate(${CX} ${CY})`}>
          {orbitRadii.map((k, i) => (
            <motion.circle
              key={`orbit-${i}`}
              cx={0} cy={0} r={R * k}
              fill="none"
              stroke="var(--border-default)"
              strokeOpacity={0.25 - i * 0.03}
              strokeDasharray={i % 2 === 0 ? "1 5" : "2 8"}
              strokeWidth={0.7}
              animate={i % 2 === 0 ? { rotate: 360 } : { rotate: -360 }}
              transition={{ duration: 30 + i * 8, repeat: Infinity, ease: "linear" }}
              style={{ transformOrigin: "center" }}
            />
          ))}
          {/* Comets sweeping orbits */}
          {comets.map((k, i) => (
            <motion.g
              key={`comet-${i}`}
              animate={{ rotate: 360 }}
              transition={{ duration: 14 + i * 6, repeat: Infinity, ease: "linear" }}
              style={{ transformOrigin: "center" }}
            >
              <circle
                cx={R * k}
                cy={0}
                r={2.5}
                fill="var(--accent-primary)"
                style={{ filter: "drop-shadow(0 0 6px var(--accent-primary))" }}
              />
              {/* trailing arc */}
              <path
                d={`M ${R * k * Math.cos(-0.6)} ${R * k * Math.sin(-0.6)} A ${R * k} ${R * k} 0 0 1 ${R * k} 0`}
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 6px var(--accent-glow))" }}
              />
            </motion.g>
          ))}
        </g>

        {/* ░ Layer 4: rotating radar sweep beam */}
        <motion.g
          animate={{ rotate: 360 }}
          transition={{ duration: 9, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: `${CX}px ${CY}px` }}
        >
          <rect
            x={CX}
            y={CY - 1}
            width={R * 1.25}
            height={2}
            fill={`url(#lattice-sweep-${uid})`}
            opacity="0.85"
          />
        </motion.g>

        {/* Faint scanned area trail behind the beam */}
        <motion.circle
          cx={CX} cy={CY}
          r={R * 1.18}
          fill={`url(#lattice-radar-${uid})`}
          animate={{ opacity: [0.15, 0.35, 0.15] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
        />

        {/* Hub halo */}
        <motion.circle
          cx={CX} cy={CY} r={50}
          fill={`url(#lattice-hub-${uid})`}
          animate={{ r: [50, 58, 50] }}
          transition={{ duration: 3.8, repeat: Infinity, ease: "easeInOut" }}
        />

        {/* ░ Layer 5: edges + flowing packets */}
        {nodes.map(({ p, x, y, tone }, idx) => {
          const active = hoverId === p.id;
          const colorVar = tone === "err" ? "error" : tone === "warn" ? "warning" : "success";
          const strokeColor = `var(--status-${colorVar})`;
          return (
            <g key={p.id}>
              <line
                x1={CX} y1={CY} x2={x} y2={y}
                stroke={active ? strokeColor : `url(#lattice-edge-${uid})`}
                strokeWidth={active ? 1.6 : 0.9}
                strokeLinecap="round"
                style={{ transition: "stroke 220ms, stroke-width 220ms" }}
              />
              {/* Outbound packet */}
              <motion.circle
                cx={CX} cy={CY}
                r={2.4}
                fill={strokeColor}
                style={{ filter: `drop-shadow(0 0 6px ${strokeColor})` }}
                animate={{ cx: [CX, x], cy: [CY, y], opacity: [0, 1, 0] }}
                transition={{ duration: 2.2 + (idx % 4) * 0.3, repeat: Infinity, ease: "linear", delay: idx * 0.18 }}
              />
              {/* Inbound echo */}
              <motion.circle
                cx={x} cy={y}
                r={1.5}
                fill="var(--accent-primary)"
                style={{ filter: "drop-shadow(0 0 4px var(--accent-primary))" }}
                animate={{ cx: [x, CX], cy: [y, CY], opacity: [0, 0.7, 0] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: "easeIn", delay: idx * 0.25 + 1.1 }}
              />
            </g>
          );
        })}

        {/* ░ Hub core */}
        <circle cx={CX} cy={CY} r={30} fill="var(--bg-base)" stroke="var(--border-focus)" />
        <circle cx={CX} cy={CY} r={30} fill="none" stroke="var(--accent-primary)" strokeOpacity="0.55" strokeWidth="0.8" filter={`url(#lattice-glow-${uid})`} />
        {/* inner ticking ring */}
        <motion.circle
          cx={CX} cy={CY} r={22}
          fill="none"
          stroke="var(--accent-primary)"
          strokeOpacity="0.6"
          strokeWidth="0.8"
          strokeDasharray="2 4"
          animate={{ rotate: 360 }}
          transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: `${CX}px ${CY}px` }}
        />
        <text x={CX} y={CY - 2} textAnchor="middle" className="lattice-hub-num">{fmtInt(hub.total)}</text>
        <text x={CX} y={CY + 12} textAnchor="middle" className="lattice-hub-label">nodes</text>

        {/* ░ Layer 6: nodes with multi-layer halos */}
        {nodes.map(({ p, x, y, tone }) => {
          const colorVar = tone === "err" ? "error" : tone === "warn" ? "warning" : "success";
          const color = `var(--status-${colorVar})`;
          const glow  = `var(--glow-${colorVar})`;
          const active = hoverId === p.id;
          return (
            <HoverTip
              key={p.id}
              title={`Platform · ${p.name}`}
              rows={[
                ["Type",      `${p.type} · ${p.region}`],
                ["Status",    p.status],
                ["Latency",   `${Math.round(p.latencyMs)} ms`],
                ["Signal",    `${Math.round(p.signalStrength ?? 0)}%`],
                ["Nodes",     fmtInt(p.nodeCount ?? 0)],
                ["Workloads", fmtInt(p.workloadCount ?? 0)],
                ["Last sync", fmtRelative(p.lastSyncAt ?? p.updatedAt)],
              ]}
              hint="Click to open this platform."
            >
              <g
                className="lattice-node"
                onMouseEnter={() => setHoverId(p.id)}
                onMouseLeave={() => setHoverId(null)}
                onClick={() => nav(`/platforms/${encodeURIComponent(p.id)}`)}
                style={{ cursor: "pointer" }}
              >
                {/* outermost soft halo */}
                <motion.circle
                  cx={x} cy={y} r={active ? 24 : 20}
                  fill={glow}
                  animate={tone === "err" ? { r: [20, 26, 20], opacity: [0.6, 1, 0.6] } : tone === "warn" ? { r: [20, 23, 20], opacity: [0.6, 0.9, 0.6] } : { opacity: [0.6, 0.8, 0.6] }}
                  transition={{ duration: tone === "err" ? 1.2 : 2.2, repeat: Infinity, ease: "easeInOut" }}
                />
                {/* mid ring */}
                <motion.circle
                  cx={x} cy={y} r={active ? 14 : 11}
                  fill="none"
                  stroke={color}
                  strokeWidth="1.2"
                  strokeOpacity={active ? 1 : 0.7}
                  animate={{ strokeDasharray: ["0 999", "12 12", "0 999"] }}
                  transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                />
                {/* core dot */}
                <circle cx={x} cy={y} r={5.5} fill={color} style={{ filter: `drop-shadow(0 0 10px ${color})` }} />
                <circle cx={x} cy={y} r={2.2} fill="var(--bg-base)" />
                {/* label */}
                <text x={x} y={y + 32} textAnchor="middle" className="lattice-node-label">
                  {truncate(p.name, 14)}
                </text>
              </g>
            </HoverTip>
          );
        })}
      </svg>

      {/* Floating hub readout */}
      <div className="lattice-hub-card">
        <span className="lattice-hub-chip ok"><span /> {hub.healthy} healthy</span>
        <span className="lattice-hub-chip warn"><span /> {hub.degraded} degraded</span>
        <span className="lattice-hub-chip err"><span /> {hub.down} down</span>
      </div>
    </div>
  );
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}
