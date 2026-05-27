"use client";

/* SegmentedControl — sliding-indicator selection in the Apple style.
   The thumb (white card) animates from option to option with a spring.
   Use anywhere you'd otherwise use Tabs for a tighter, snappier feel. */

import * as React from "react";
import { motion, LayoutGroup } from "framer-motion";
import { cn } from "@/lib/utils";
import { springs } from "@/lib/apple-motion";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string = string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
  size?: "sm" | "md" | "lg";
  /** Optional unique id for the layout group (avoid collisions on a page) */
  id?: string;
}

const SIZES = {
  sm: { pad: "p-[2px]", item: "px-2 py-1 text-[11px]", radius: "rounded-[6px]", inner: "rounded-[4px]" },
  md: { pad: "p-[3px]", item: "px-2.5 py-1.5 text-xs",  radius: "rounded-[10px]", inner: "rounded-[7px]" },
  lg: { pad: "p-1",     item: "px-3 py-2 text-sm",      radius: "rounded-[12px]", inner: "rounded-[9px]" },
} as const;

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  className,
  size = "md",
  id,
}: SegmentedControlProps<T>) {
  const layoutId = React.useId();
  const groupId = id ?? layoutId;
  const sizeCls = SIZES[size];

  return (
    <LayoutGroup id={groupId}>
      <div
        role="radiogroup"
        className={cn(
          "inline-flex items-center gap-0.5 relative material-thin",
          sizeCls.pad,
          sizeCls.radius,
          className
        )}
        style={{
          background: "var(--fill-3)",
          backdropFilter: "blur(20px) saturate(180%)",
          WebkitBackdropFilter: "blur(20px) saturate(180%)",
        }}
      >
        {options.map((opt) => {
          const selected = value === opt.value;
          const Icon = opt.icon;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={opt.disabled}
              onClick={() => !opt.disabled && onChange(opt.value)}
              className={cn(
                "relative z-[1] inline-flex items-center gap-1.5 transition-colors duration-150",
                sizeCls.item,
                sizeCls.inner,
                "font-medium select-none cursor-pointer",
                selected ? "text-[var(--label)]" : "text-[var(--secondary-label)] hover:text-[var(--label)]",
                opt.disabled && "opacity-40 cursor-not-allowed"
              )}
            >
              {selected && (
                <motion.span
                  layoutId={`seg-thumb-${groupId}`}
                  aria-hidden
                  className={cn(
                    "absolute inset-0 -z-0",
                    sizeCls.inner
                  )}
                  style={{
                    background: "var(--card)",
                    boxShadow: "var(--shadow-sm)",
                  }}
                  transition={springs.snappy}
                />
              )}
              {Icon && <Icon className="size-3.5 relative z-[1]" />}
              <span className="relative z-[1]">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
