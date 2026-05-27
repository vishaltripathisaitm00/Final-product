"use client";

/* Counter — animated number ticker.
   When the `value` prop changes, the number animates from previous to next
   using requestAnimationFrame on a smooth ease curve. A subtle background
   flash acknowledges the change. Supports decimals, prefix/suffix. */

import * as React from "react";
import { cn } from "@/lib/utils";

interface CounterProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;        // ms
  className?: string;
  /** Flash the background briefly on update */
  flash?: boolean;
  /** Use compact "1.2K" / "3.4M" notation for large numbers */
  compact?: boolean;
}

const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

export function Counter({
  value,
  decimals = 0,
  prefix,
  suffix,
  duration = 700,
  className,
  flash = true,
  compact = false,
}: CounterProps) {
  const [display, setDisplay] = React.useState(value);
  const [flashing, setFlashing] = React.useState(false);
  const prev = React.useRef(value);
  const rafRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const from = prev.current;
    const to = value;
    if (from === to) return;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = easeOutQuart(t);
      const next = from + (to - from) * eased;
      setDisplay(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        prev.current = to;
        setDisplay(to);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    if (flash) {
      setFlashing(true);
      const id = window.setTimeout(() => setFlashing(false), 700);
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        window.clearTimeout(id);
      };
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [value, duration, flash]);

  const formatted = React.useMemo(() => {
    if (compact && Math.abs(display) >= 1000) {
      return new Intl.NumberFormat("en", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(display);
    }
    return display.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }, [display, decimals, compact]);

  return (
    <span
      className={cn(
        "inline-block tabular-nums transition-colors rounded-[4px] px-0.5",
        flashing && "tick-flash",
        className
      )}
    >
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
