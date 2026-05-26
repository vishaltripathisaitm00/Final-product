import { motion } from "framer-motion";
import { useId } from "react";

interface Props {
  value: number;
  size?: number;
  stroke?: string;
  thickness?: number;
  label?: string;
  glow?: boolean;
}

export function Ring({ value, size = 96, stroke = "var(--sky)", thickness = 7, label, glow = true }: Props) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const pct = Math.round(v * 100);
  const gid = useId();

  return (
    <div style={{ width: size, height: size, position: "relative", display: "inline-block" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <defs>
          <linearGradient id={`rg-${gid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={stroke} />
            <stop offset="100%" stopColor={stroke} stopOpacity={0.4} />
          </linearGradient>
          {glow && (
            <filter id={`gl-${gid}`}>
              <feGaussianBlur in="SourceGraphic" stdDeviation="3" />
            </filter>
          )}
        </defs>
        {/* Background track */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(120,148,255,.1)" strokeWidth={thickness} />
        {/* Tick marks */}
        {[...Array(12)].map((_, i) => {
          const angle = (i / 12) * 360;
          const x1 = size / 2 + (r - 4) * Math.cos((angle * Math.PI) / 180);
          const y1 = size / 2 + (r - 4) * Math.sin((angle * Math.PI) / 180);
          const x2 = size / 2 + (r + 4) * Math.cos((angle * Math.PI) / 180);
          const y2 = size / 2 + (r + 4) * Math.sin((angle * Math.PI) / 180);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(120,148,255,.08)" strokeWidth={0.5} />;
        })}
        {/* Glow layer */}
        {glow && (
          <motion.circle
            cx={size / 2} cy={size / 2} r={r}
            fill="none" stroke={stroke} strokeWidth={thickness + 6} strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - v) }}
            transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
            filter={`url(#gl-${gid})`}
            opacity={0.4}
          />
        )}
        {/* Main arc */}
        <motion.circle
          cx={size / 2} cy={size / 2} r={r}
          fill="none" stroke={`url(#rg-${gid})`} strokeWidth={thickness} strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      {/* Center label */}
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
        <div className="flex flex-col items-center">
          <motion.span
            className="font-mono text-lg font-bold text-ink-hi tabular-nums"
            key={pct}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            {label ?? `${pct}%`}
          </motion.span>
        </div>
      </div>
    </div>
  );
}
