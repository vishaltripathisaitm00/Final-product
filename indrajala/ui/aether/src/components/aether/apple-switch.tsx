"use client";

/* AppleSwitch — iOS-style toggle.
   Track recolors with a smooth ease, knob translates with a snappy spring,
   and a tiny opacity-bloom on the system-green background acknowledges the
   state change. Drop-in replacement for <Switch />. */

import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { springs } from "@/lib/apple-motion";

interface AppleSwitchProps {
  checked: boolean;
  onCheckedChange?: (next: boolean) => void;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  /** Optional label rendered to the right of the switch */
  label?: React.ReactNode;
  id?: string;
  ariaLabel?: string;
}

const SIZES = {
  sm: { w: 36, h: 22, knob: 18 },
  md: { w: 48, h: 28, knob: 24 },
  lg: { w: 56, h: 32, knob: 28 },
} as const;

export function AppleSwitch({
  checked,
  onCheckedChange,
  disabled,
  size = "md",
  className,
  label,
  id,
  ariaLabel,
}: AppleSwitchProps) {
  const s = SIZES[size];
  const knobX = checked ? s.w - s.knob - 4 : 2;

  return (
    <label
      htmlFor={id}
      className={cn(
        "inline-flex items-center gap-2.5 select-none",
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
        className
      )}
    >
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && onCheckedChange?.(!checked)}
        className={cn(
          "relative apple-switch-track inline-flex shrink-0 items-center rounded-full",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:ring-[color-mix(in_oklch,var(--apple-blue)_50%,transparent)]"
        )}
        style={{
          width: s.w,
          height: s.h,
          background: checked ? "var(--apple-green)" : "var(--fill-2)",
          boxShadow: checked
            ? "inset 0 0 0 0.5px color-mix(in oklch, var(--apple-green) 100%, transparent)"
            : "inset 0 0 0 0.5px var(--separator)",
        }}
      >
        <motion.span
          aria-hidden
          className="absolute rounded-full bg-white apple-switch-knob"
          style={{
            width: s.knob,
            height: s.knob,
            top: (s.h - s.knob) / 2,
            boxShadow:
              "0 0 0 0.5px rgba(0,0,0,0.04), 0 2px 4px rgba(0,0,0,0.18), 0 1px 1px rgba(0,0,0,0.12)",
          }}
          animate={{ x: knobX, scale: 1 }}
          whileTap={!disabled ? { scaleX: 1.12 } : undefined}
          transition={springs.snappy}
        />
      </button>
      {label && (
        <span className="text-sm" style={{ color: "var(--label)" }}>
          {label}
        </span>
      )}
    </label>
  );
}
