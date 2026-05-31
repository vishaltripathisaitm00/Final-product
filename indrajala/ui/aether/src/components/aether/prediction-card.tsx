"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TrendingUp, TrendingDown, Minus, AlertTriangle, Info, Activity } from "lucide-react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export interface PredictionDataPoint {
  label: string;
  actual?: number;
  predicted: number;
  confidence?: number;
}

export interface PredictionCardProps {
  title: string;
  metric: string;
  unit?: string;
  prediction: number;
  confidence: number;
  trend: "up" | "down" | "flat";
  trendDelta?: number;
  horizon?: string;
  data?: PredictionDataPoint[];
  risk?: "low" | "medium" | "high";
  description?: string;
  loading?: boolean;
  accent?: "primary" | "success" | "warning" | "destructive";
}

const ACCENT_COLOR: Record<NonNullable<PredictionCardProps["accent"]>, string> = {
  primary:     "var(--primary)",
  success:     "var(--success)",
  warning:     "var(--warning)",
  destructive: "var(--destructive)",
};

const RISK_CONFIG = {
  low:    { color: "var(--success)",     label: "Low Risk" },
  medium: { color: "var(--warning)",     label: "Med Risk" },
  high:   { color: "var(--destructive)", label: "High Risk" },
};

function MiniLineChart({ data, color }: { data: PredictionDataPoint[]; color: string }) {
  const w = 160;
  const h = 40;
  const allValues = ([] as number[]).concat(...data.map((d) => [d.predicted, d.actual ?? d.predicted]));
  const min = Math.min(...allValues);
  const max = Math.max(...allValues) || 1;
  const range = max - min || 1;
  const step = w / Math.max(data.length - 1, 1);

  const toY = (v: number) => h - ((v - min) / range) * (h - 4) - 2;

  const actualPts  = data.filter((d) => d.actual !== undefined);
  const predictPts = data;

  const polyPts = (pts: PredictionDataPoint[], getValue: (d: PredictionDataPoint) => number) =>
    pts.map((d, i) => `${i * step},${toY(getValue(d))}`).join(" ");

  const gradId = React.useId().replace(/[^a-z0-9]/gi, "");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full" aria-hidden>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Predicted fill */}
      <polyline
        points={`0,${h} ${polyPts(predictPts, (d) => d.predicted)} ${(predictPts.length - 1) * step},${h}`}
        fill={`url(#${gradId})`}
      />
      {/* Predicted line (dashed for future) */}
      <polyline
        points={polyPts(predictPts, (d) => d.predicted)}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeDasharray={actualPts.length > 0 ? "4 2" : undefined}
        vectorEffect="non-scaling-stroke"
      />
      {/* Actual line (solid) */}
      {actualPts.length > 1 && (
        <polyline
          points={polyPts(actualPts, (d) => d.actual!)}
          fill="none"
          stroke={color}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

export function PredictionCard({
  title,
  metric,
  unit = "",
  prediction,
  confidence,
  trend,
  trendDelta,
  horizon = "next 1h",
  data = [],
  risk = "low",
  description,
  loading,
  accent = "primary",
}: PredictionCardProps) {
  const color = ACCENT_COLOR[accent];
  const riskCfg = RISK_CONFIG[risk];

  const TrendIcon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;
  const trendColor = trend === "up" ? "var(--success)" : trend === "down" ? "var(--destructive)" : "var(--muted-foreground)";

  return (
    <HoverCard openDelay={150} closeDelay={80}>
      <HoverCardTrigger asChild>
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative rounded-2xl border bg-card p-5 cursor-default select-none"
          style={{ borderColor: `color-mix(in oklch, ${color} 18%, transparent)` }}
        >
          {/* Top accent bar */}
          <div className="absolute top-0 left-0 right-0 h-px rounded-t-2xl" style={{ background: `linear-gradient(90deg, transparent, ${color} 40%, transparent)` }} />

          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground flex items-center gap-1">
                {title}
                <Info className="size-2.5 opacity-0 group-hover:opacity-70 transition-opacity" aria-hidden />
              </p>
              <p className="text-[9px] font-mono text-muted-foreground mt-0.5">{metric}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Badge variant="outline" className="text-[8px] h-4 px-1.5" style={{ borderColor: riskCfg.color, color: riskCfg.color }}>
                {risk === "high" && <AlertTriangle className="size-2 mr-0.5" aria-hidden />}
                {riskCfg.label}
              </Badge>
            </div>
          </div>

          {/* Predicted value */}
          {loading ? (
            <Skeleton className="mt-3 h-9 w-28" />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={prediction}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="mt-3"
              >
                <span className="text-3xl font-semibold tracking-tight tabular-nums">{prediction.toLocaleString()}</span>
                {unit && <span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span>}
              </motion.div>
            </AnimatePresence>
          )}

          {/* Trend + confidence */}
          <div className="mt-1.5 flex items-center gap-3">
            <span className="flex items-center gap-1 text-xs font-medium tabular-nums" style={{ color: trendColor }}>
              <TrendIcon className="size-3" aria-hidden />
              {trendDelta !== undefined && `${trendDelta > 0 ? "+" : ""}${trendDelta.toFixed(1)}%`}
            </span>
            <span className="text-[10px] text-muted-foreground font-mono">{confidence}% confident</span>
            <span className="text-[9px] text-muted-foreground ml-auto">{horizon}</span>
          </div>

          {/* Sparkline */}
          {data.length > 1 && (
            <div className="mt-3 h-10 -mx-1">
              <MiniLineChart data={data} color={color} />
            </div>
          )}

          {/* Confidence bar */}
          <div className="mt-2 h-1 rounded-full bg-muted overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${confidence}%` }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="h-full rounded-full"
              style={{ background: color }}
              role="progressbar"
              aria-valuenow={confidence}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Prediction confidence ${confidence}%`}
            />
          </div>
        </motion.div>
      </HoverCardTrigger>

      <HoverCardContent className="w-72 p-4" side="top">
        <div className="space-y-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">{metric}</p>
            <p className="text-xl font-semibold tabular-nums mt-0.5">
              {prediction.toLocaleString()}{unit && <span className="text-sm font-normal text-muted-foreground ml-1">{unit}</span>}
            </p>
          </div>

          {description && <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>}

          <div className="grid grid-cols-2 gap-3 pt-2 border-t">
            <div>
              <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground flex items-center gap-1">
                <Activity className="size-2.5" aria-hidden /> Confidence
              </p>
              <p className="text-sm font-mono tabular-nums">{confidence}%</p>
            </div>
            <div>
              <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground">Horizon</p>
              <p className="text-sm font-mono">{horizon}</p>
            </div>
          </div>

          {data.length > 1 && (
            <div className="pt-2 border-t">
              <p className="text-[9px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Data Points</p>
              <div className="h-16">
                <MiniLineChart data={data} color={color} />
              </div>
            </div>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
