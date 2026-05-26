"use client";

import * as React from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

interface KPICardProps {
  label: string;
  value: number | string;
  delta?: { value: number; positive?: boolean };
  icon?: React.ComponentType<{ className?: string }>;
  accent?: "primary" | "success" | "warning" | "destructive" | "info";
  loading?: boolean;
  sparklineData?: number[];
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
}: KPICardProps) {
  // 3D tilt on hover (Apple-style parallax)
  const ref = React.useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [4, -4]), {
    stiffness: 200, damping: 25,
  });
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-4, 4]), {
    stiffness: 200, damping: 25,
  });

  return (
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
      className="card-premium relative rounded-2xl border bg-card p-5 lift will-change-transform"
    >
      {/* Top accent bar */}
      <div
        className="absolute top-0 left-0 right-0 h-px"
        style={{
          background: `linear-gradient(90deg, transparent, var(--accent), transparent)`,
        }}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground">
            {label}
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
            </motion.p>
          )}
          {delta && !loading && (
            <p
              className="mt-1 text-xs font-medium tabular-nums"
              style={{
                color: delta.positive ? "var(--success)" : "var(--destructive)",
              }}
            >
              {delta.positive ? "▲" : "▼"} {Math.abs(delta.value).toFixed(1)}%
              <span className="text-muted-foreground ml-1">vs prev</span>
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

      {/* Sparkline */}
      {sparklineData && sparklineData.length > 1 && (
        <div className="mt-3 -mb-1 h-8">
          <Sparkline data={sparklineData} color={ACCENT[accent]} />
        </div>
      )}
    </motion.div>
  );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const w = 100;
  const h = 24;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const stepX = w / (data.length - 1);
  const points = data
    .map((v, i) => `${i * stepX},${h - ((v - min) / range) * h}`)
    .join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full">
      <defs>
        <linearGradient id="sparkfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline
        points={`0,${h} ${points} ${w},${h}`}
        fill="url(#sparkfill)"
      />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
