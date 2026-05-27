"use client";

import * as React from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { TrendingUp, TrendingDown, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";

interface KPICardProps {
  label: string;
  value: number | string;
  delta?: { value: number; positive?: boolean };
  icon?: React.ComponentType<{ className?: string }>;
  accent?: "primary" | "success" | "warning" | "destructive" | "info";
  loading?: boolean;
  sparklineData?: number[];
  /** What this metric measures — shown in hover detail */
  description?: string;
  /** Optional sub-metrics displayed as a breakdown in the hover popover */
  breakdown?: Array<{ label: string; value: string | number; accent?: string }>;
  /** Optional unit (ms, %, count) — shown next to value in hover */
  unit?: string;
}

const ACCENT: Record<NonNullable<KPICardProps["accent"]>, string> = {
  primary: "var(--primary)",
  success: "var(--success)",
  warning: "var(--warning)",
  destructive: "var(--destructive)",
  info: "var(--info)",
};

export function KPICard({
  label,
  value,
  delta,
  icon: Icon,
  accent = "primary",
  loading,
  sparklineData,
  description,
  breakdown,
  unit,
}: KPICardProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [4, -4]), {
    stiffness: 200,
    damping: 25,
  });
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-4, 4]), {
    stiffness: 200,
    damping: 25,
  });

  // Stats for the hover detail
  const stats = React.useMemo(() => {
    if (!sparklineData || sparklineData.length === 0) return null;
    const min = Math.min(...sparklineData);
    const max = Math.max(...sparklineData);
    const avg = sparklineData.reduce((a, b) => a + b, 0) / sparklineData.length;
    return { min, max, avg };
  }, [sparklineData]);

  return (
    <HoverCard openDelay={120} closeDelay={80}>
      <HoverCardTrigger asChild>
        <motion.div
          ref={ref}
          style={{
            rotateX,
            rotateY,
            transformPerspective: 800,
            ["--accent" as never]: ACCENT[accent],
          }}
          onMouseMove={(e) => {
            if (!ref.current) return;
            const r = ref.current.getBoundingClientRect();
            mouseX.set((e.clientX - r.left) / r.width - 0.5);
            mouseY.set((e.clientY - r.top) / r.height - 0.5);
            ref.current.style.setProperty("--mouse-x", `${e.clientX - r.left}px`);
            ref.current.style.setProperty("--mouse-y", `${e.clientY - r.top}px`);
          }}
          onMouseLeave={() => {
            mouseX.set(0);
            mouseY.set(0);
          }}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="card-premium relative rounded-2xl border bg-card p-5 lift will-change-transform cursor-default group"
        >
          <div
            className="absolute top-0 left-0 right-0 h-px"
            style={{
              background: `linear-gradient(90deg, transparent, var(--accent), transparent)`,
            }}
          />

          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground flex items-center gap-1">
                {label}
                <Info className="size-2.5 opacity-0 group-hover:opacity-70 transition-opacity" />
              </p>
              {loading ? (
                <Skeleton className="mt-2 h-8 w-24" />
              ) : (
                <motion.p
                  key={String(value)}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className="mt-1.5 text-3xl font-semibold tracking-tight tabular-nums"
                >
                  {value}
                  {unit && (
                    <span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span>
                  )}
                </motion.p>
              )}
              {delta && !loading && (
                <p
                  className="mt-1 text-xs font-medium tabular-nums flex items-center gap-1"
                  style={{
                    color: delta.positive ? "var(--success)" : "var(--destructive)",
                  }}
                >
                  {delta.positive ? (
                    <TrendingUp className="size-3" />
                  ) : (
                    <TrendingDown className="size-3" />
                  )}
                  {Math.abs(delta.value).toFixed(1)}%
                  <span className="text-muted-foreground ml-1 font-normal">vs prev</span>
                </p>
              )}
            </div>
            {Icon && (
              <div
                className="size-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
                style={{
                  background: `color-mix(in oklch, var(--accent) 12%, transparent)`,
                  color: "var(--accent)",
                }}
              >
                <Icon className="size-4" />
              </div>
            )}
          </div>

          {sparklineData && sparklineData.length > 1 && (
            <div className="mt-3 -mb-1 h-8">
              <Sparkline data={sparklineData} color={ACCENT[accent]} />
            </div>
          )}
        </motion.div>
      </HoverCardTrigger>

      <HoverCardContent className="w-72 z-3 p-4" side="top" align="start">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground">
                {label}
              </p>
              <p className="text-2xl font-semibold tracking-tight tabular-nums mt-0.5">
                {value}
                {unit && <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span>}
              </p>
            </div>
            {Icon && (
              <div
                className="size-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: `color-mix(in oklch, ${ACCENT[accent]} 14%, transparent)`,
                  color: ACCENT[accent],
                }}
              >
                <Icon className="size-4" />
              </div>
            )}
          </div>

          {description && (
            <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
          )}

          {delta && (
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="text-[10px] font-mono h-5 gap-1"
                style={{
                  borderColor: delta.positive ? "var(--success)" : "var(--destructive)",
                  color: delta.positive ? "var(--success)" : "var(--destructive)",
                }}
              >
                {delta.positive ? (
                  <TrendingUp className="size-2.5" />
                ) : (
                  <TrendingDown className="size-2.5" />
                )}
                {Math.abs(delta.value).toFixed(1)}%
              </Badge>
              <span className="text-[10px] text-muted-foreground font-mono">vs previous window</span>
            </div>
          )}

          {stats && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t">
              <div>
                <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">min</p>
                <p className="text-xs font-mono tabular-nums">{stats.min}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">avg</p>
                <p className="text-xs font-mono tabular-nums">{Math.round(stats.avg)}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">max</p>
                <p className="text-xs font-mono tabular-nums">{stats.max}</p>
              </div>
            </div>
          )}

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

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const w = 100;
  const h = 24;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const stepX = w / (data.length - 1);
  const [hover, setHover] = React.useState<number | null>(null);
  const points = data
    .map((v, i) => `${i * stepX},${h - ((v - min) / range) * h}`)
    .join(" ");

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = (e.target as SVGSVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * w;
    const idx = Math.round(x / stepX);
    setHover(Math.max(0, Math.min(data.length - 1, idx)));
  };

  const gradId = React.useId().replace(/[:]/g, "");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="w-full h-full"
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline points={`0,${h} ${points} ${w},${h}`} fill={`url(#${gradId})`} />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
      {hover !== null && (
        <>
          <line
            x1={hover * stepX}
            x2={hover * stepX}
            y1="0"
            y2={h}
            stroke={color}
            strokeWidth="0.5"
            opacity="0.4"
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx={hover * stepX}
            cy={h - ((data[hover] - min) / range) * h}
            r="1.6"
            fill={color}
          />
        </>
      )}
    </svg>
  );
}
