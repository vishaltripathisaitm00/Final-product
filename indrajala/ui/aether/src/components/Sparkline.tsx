import { useMemo, useId } from "react";
import { motion } from "framer-motion";

interface Props {
  data: number[];
  stroke?: string;
  fill?: string;
  height?: number;
  smooth?: boolean;
  area?: boolean;
  animate?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Sparkline({ data, stroke = "var(--sky)", fill: _fill = "rgba(77,196,255,.20)", height = 40, smooth = true, area = true, animate = true }: Props) {
  const gid = useId();
  const { d, dArea, w, h, empty } = useMemo(() => {
    const w = 100; const h = 100;
    // Sanitize: drop NaN / Infinity, ensure at least 2 points.
    const clean = (data ?? []).filter((n) => typeof n === "number" && Number.isFinite(n));
    if (clean.length < 2) {
      // Flat placeholder line at 60% — chart still renders so the slot
      // doesn't visually collapse when history is missing.
      const flatY = h * 0.6;
      const d = `M 0 ${flatY} L ${w} ${flatY}`;
      return { d, dArea: `${d} L ${w} ${h} L 0 ${h} Z`, w, h, empty: true };
    }
    const min = Math.min(...clean), max = Math.max(...clean);
    const span = max - min || 1;
    const step = w / Math.max(1, clean.length - 1);
    const pts = clean.map((v, i) => [i * step, h - ((v - min) / span) * h * 0.85 - h * 0.075] as const);
    let d = `M ${pts[0]![0]} ${pts[0]![1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i]!;
      const [px, py] = pts[i - 1]!;
      if (smooth) {
        const cx = (px + x) / 2;
        d += ` C ${cx} ${py} ${cx} ${y} ${x} ${y}`;
      } else {
        d += ` L ${x} ${y}`;
      }
    }
    const dArea = `${d} L ${pts[pts.length - 1]![0]} ${h} L 0 ${h} Z`;
    return { d, dArea, w, h, empty: false };
  }, [data, smooth]);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={`sf-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity={0.3} />
          <stop offset="100%" stopColor={stroke} stopOpacity={0} />
        </linearGradient>
        <linearGradient id={`sl-${gid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={stroke} stopOpacity={0.3} />
          <stop offset="40%" stopColor={stroke} stopOpacity={1} />
          <stop offset="100%" stopColor={stroke} stopOpacity={1} />
        </linearGradient>
        <filter id={`sg-${gid}`}>
          <feGaussianBlur in="SourceGraphic" stdDeviation="2" />
        </filter>
      </defs>
      {area && !empty && <path d={dArea} fill={`url(#sf-${gid})`} />}
      {/* Glow line (skipped on empty/flat placeholder) */}
      {!empty && (
        <motion.path
          d={d} fill="none" stroke={stroke} strokeWidth={3} strokeLinecap="round"
          filter={`url(#sg-${gid})`} opacity={0.4}
          initial={animate ? { pathLength: 0 } : undefined}
          animate={animate ? { pathLength: 1 } : undefined}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      )}
      {/* Main line */}
      <motion.path
        d={d} fill="none" stroke={empty ? "var(--hairline)" : `url(#sl-${gid})`}
        strokeWidth={empty ? 1 : 1.8} strokeLinecap="round"
        strokeDasharray={empty ? "2 3" : undefined}
        initial={animate ? { pathLength: 0 } : undefined}
        animate={animate ? { pathLength: 1 } : undefined}
        transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
      />
      {/* End dot */}
      {!empty && data.length > 1 && (() => {
        const clean = data.filter((n) => Number.isFinite(n));
        if (clean.length < 2) return null;
        const min = Math.min(...clean), max = Math.max(...clean);
        const span = max - min || 1;
        const lastY = h - ((clean[clean.length - 1]! - min) / span) * h * 0.85 - h * 0.075;
        return (
          <motion.circle
            cx={w} cy={lastY} r={2.5} fill={stroke}
            initial={{ scale: 0 }} animate={{ scale: 1 }}
            transition={{ delay: 0.8, duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
          />
        );
      })()}
    </svg>
  );
}
