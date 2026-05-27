"use client";

/* Radial Gauge — Apple-style fluid arc with breakdown popover on hover.
   Used for "Resolve rate", "Cluster health", "Autonomy index", etc. */

import * as React from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";

interface GaugeProps {
  /** 0–1 fraction */
  value: number;
  label: string;
  /** Optional short unit appended to the % shown in the center */
  unit?: string;
  /** Optional sub-label under the value */
  caption?: string;
  /** Color of the active arc — defaults to a health-aware ramp */
  accent?: string;
  /** Description shown in hover detail */
  description?: string;
  /** Breakdown rows for hover detail */
  breakdown?: Array<{ label: string; value: string | number; accent?: string }>;
  /** Size in px (gauge is square) */
  size?: number;
  /** Show numeric center value instead of percent */
  centerLabel?: string;
}

export function Gauge({
  value,
  label,
  unit = "%",
  caption,
  accent,
  description,
  breakdown,
  size = 140,
  centerLabel,
}: GaugeProps) {
  const clamped = Math.max(0, Math.min(1, value));
  const auto =
    clamped >= 0.85 ? "var(--success)" :
    clamped >= 0.65 ? "var(--info)" :
    clamped >= 0.4  ? "var(--warning)" :
                      "var(--destructive)";
  const stroke = accent ?? auto;

  // 270° sweep, starts bottom-left, ends bottom-right (Apple-style open arc)
  const R = 56;
  const C = 2 * Math.PI * R;
  const SWEEP = 0.75;                       // 270 of 360 degrees
  const activeLen = C * SWEEP * clamped;
  const totalActiveLen = C * SWEEP;

  // Animated stroke-dashoffset for fluid intro
  const offsetMV = useMotionValue(totalActiveLen);
  const offsetSP = useSpring(offsetMV, { stiffness: 120, damping: 22 });
  React.useEffect(() => {
    offsetMV.set(totalActiveLen - activeLen);
  }, [activeLen, totalActiveLen, offsetMV]);

  const displayPct = Math.round(clamped * 100);

  return (
    <HoverCard openDelay={120} closeDelay={80}>
      <HoverCardTrigger asChild>
        <div
          className="relative inline-flex flex-col items-center justify-center cursor-default group"
          style={{ width: size, height: size + 4 }}
        >
          <svg
            viewBox="0 0 140 140"
            width={size}
            height={size}
            className="-rotate-[225deg]"
          >
            <defs>
              <linearGradient id={`g-${label.replace(/\s+/g, "")}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity="0.85" />
                <stop offset="100%" stopColor={stroke} stopOpacity="1" />
              </linearGradient>
            </defs>
            {/* Track */}
            <circle
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke="color-mix(in oklch, var(--muted) 70%, transparent)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${totalActiveLen} ${C}`}
            />
            {/* Active arc */}
            <motion.circle
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={`url(#g-${label.replace(/\s+/g, "")})`}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${totalActiveLen} ${C}`}
              style={{ strokeDashoffset: offsetSP }}
            />
            {/* Glow halo */}
            <motion.circle
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={stroke}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${totalActiveLen} ${C}`}
              style={{ strokeDashoffset: offsetSP, filter: "blur(6px)", opacity: 0.45 }}
            />
          </svg>

          {/* Center value (counter-rotated) */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <motion.span
              key={displayPct}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-2xl font-semibold tracking-tight tabular-nums leading-none"
            >
              {centerLabel ?? `${displayPct}`}
              {!centerLabel && (
                <span className="text-sm font-normal text-muted-foreground ml-0.5">{unit}</span>
              )}
            </motion.span>
            {caption && (
              <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mt-1">
                {caption}
              </span>
            )}
          </div>

          <p className="absolute -bottom-1.5 text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground group-hover:text-foreground transition-colors">
            {label}
          </p>
        </div>
      </HoverCardTrigger>

      <HoverCardContent className="w-72 z-3 p-4" side="top" align="center">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground">
                {label}
              </p>
              <p className="text-2xl font-semibold tracking-tight tabular-nums mt-0.5">
                {centerLabel ?? `${displayPct}${unit}`}
              </p>
              {caption && <p className="text-xs text-muted-foreground mt-0.5">{caption}</p>}
            </div>
            <Badge
              variant="outline"
              className="text-[10px] font-mono uppercase"
              style={{ borderColor: stroke, color: stroke }}
            >
              {clamped >= 0.85 ? "Healthy" : clamped >= 0.65 ? "Stable" : clamped >= 0.4 ? "Watch" : "Critical"}
            </Badge>
          </div>

          {description && (
            <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
          )}

          {/* Mini horizontal progress so you can read the value in two ways */}
          <div className="space-y-1.5 pt-1 border-t">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
              <span>scalar</span>
              <span className="text-foreground/80 font-semibold tabular-nums">{displayPct}{unit}</span>
            </div>
            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${displayPct}%` }}
                transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                className="h-full"
                style={{ background: stroke }}
              />
            </div>
          </div>

          {breakdown && breakdown.length > 0 && (
            <div className="pt-2 border-t space-y-1.5">
              <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">
                breakdown
              </p>
              {breakdown.map((b, i) => (
                <div key={i} className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    {b.accent && (
                      <span className="size-1.5 rounded-full" style={{ background: b.accent }} />
                    )}
                    {b.label}
                  </span>
                  <span className="font-mono tabular-nums">{b.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
