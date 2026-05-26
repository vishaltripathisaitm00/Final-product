"use client";

/* TIME-REWIND SCRUBBER — drag to rewind infrastructure state through time.
   Unique to Aether: most dashboards only show "now". This shows a scrubbable
   timeline so operators can witness the system's recent past. */

import * as React from "react";
import { motion, useMotionValue } from "framer-motion";
import { Rewind, Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TimeScrubberProps {
  /** Total window in seconds (default 1 hour). */
  windowSec?: number;
  /** Callback when scrub position changes (0=now, -windowSec=oldest). */
  onChange?: (offsetSec: number) => void;
}

export function TimeScrubber({ windowSec = 3600, onChange }: TimeScrubberProps) {
  const [offset, setOffset] = React.useState(0); // 0 = live
  const [paused, setPaused] = React.useState(false);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const dragX = useMotionValue(0);

  // 30 tick marks across the timeline
  const ticks = React.useMemo(() => Array.from({ length: 30 }, (_, i) => i), []);

  const handleSeek = (clientX: number) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const newOffset = -Math.round(windowSec * (1 - pct));
    setOffset(newOffset);
    onChange?.(newOffset);
  };

  return (
    <div className="rounded-2xl border bg-card/40 backdrop-blur-md p-4 glass">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Rewind className="size-3.5 text-muted-foreground" />
          <span className="text-[10px] uppercase tracking-[0.18em] font-medium text-muted-foreground">
            Temporal Scrub
          </span>
          <motion.span
            key={offset}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            className="font-mono text-xs tabular-nums text-foreground/80"
          >
            {offset === 0 ? "live" : formatOffset(offset)}
          </motion.span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Resume live" : "Pause"}
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => {
              setOffset(0);
              onChange?.(0);
            }}
            aria-label="Return to live"
          >
            <RotateCcw className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Timeline track */}
      <div
        ref={trackRef}
        className="relative h-12 cursor-pointer select-none"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          handleSeek(e.clientX);
        }}
        onPointerMove={(e) => {
          if ((e.target as HTMLElement).hasPointerCapture(e.pointerId)) {
            handleSeek(e.clientX);
          }
        }}
        onPointerUp={(e) => (e.target as HTMLElement).releasePointerCapture(e.pointerId)}
      >
        {/* Track background */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-border" />

        {/* Tick marks */}
        <div className="absolute inset-0 flex items-center justify-between">
          {ticks.map((i) => (
            <span
              key={i}
              className="w-px bg-muted-foreground/30"
              style={{
                height: i % 5 === 0 ? 10 : i % 2 === 0 ? 6 : 3,
              }}
            />
          ))}
        </div>

        {/* Playhead */}
        <motion.div
          className="absolute top-0 bottom-0 w-px bg-primary pointer-events-none"
          style={{
            left: `${100 * (1 - Math.abs(offset) / windowSec)}%`,
          }}
          animate={{ opacity: [0.8, 1, 0.8] }}
          transition={{ duration: 1.6, repeat: Infinity }}
        >
          <div className="absolute -top-1 -translate-x-1/2 w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]" />
          <div className="absolute -bottom-1 -translate-x-1/2 w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]" />
        </motion.div>

        {/* Live indicator (right edge) */}
        <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
          <span className="relative flex">
            <span className="absolute inline-flex h-1.5 w-1.5 rounded-full bg-success animate-ping opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
          </span>
          <span className="text-[9px] uppercase tracking-[0.16em] font-medium text-muted-foreground">
            now
          </span>
        </div>

        {/* Older end label */}
        <div className="absolute left-0 top-1/2 -translate-y-1/2">
          <span className="text-[9px] uppercase tracking-[0.16em] font-medium text-muted-foreground">
            -{Math.round(windowSec / 60)}m
          </span>
        </div>
      </div>
    </div>
  );
}

function formatOffset(s: number) {
  const abs = Math.abs(s);
  if (abs < 60) return `-${abs}s`;
  if (abs < 3600) return `-${Math.round(abs / 60)}m`;
  return `-${(abs / 3600).toFixed(1)}h`;
}
