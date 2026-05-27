"use client";

/* EmptyState — illustrated empty panel with optional CTA.
   Use anywhere a list is empty (Cards, Sessions, Keys, Notifications…).
   Composes a layered glass illustration with the page's accent. */

import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { springs } from "@/lib/apple-motion";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  title: string;
  description?: string;
  accent?: string;
  primaryAction?: { label: string; onClick: () => void; icon?: React.ComponentType<React.SVGProps<SVGSVGElement>> };
  secondaryAction?: { label: string; onClick: () => void };
  className?: string;
  size?: "sm" | "md" | "lg";
}

const SIZES = {
  sm: { padY: "py-10", iconBox: 56, icon: 22, title: "type-title-2",  desc: "type-caption" },
  md: { padY: "py-14", iconBox: 72, icon: 28, title: "type-title-1",  desc: "type-callout" },
  lg: { padY: "py-20", iconBox: 88, icon: 34, title: "type-headline", desc: "type-body" },
} as const;

export function EmptyState({
  icon: Icon,
  title,
  description,
  accent = "var(--apple-blue)",
  primaryAction,
  secondaryAction,
  className,
  size = "md",
}: EmptyStateProps) {
  const s = SIZES[size];
  const PrimaryIcon = primaryAction?.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.smooth}
      className={cn(
        "rounded-[var(--r-xl)] border bg-card/40 backdrop-blur-md",
        "flex flex-col items-center justify-center text-center px-6",
        s.padY,
        className
      )}
    >
      {Icon && (
        <motion.div
          initial={{ opacity: 0, scale: 0.85, rotate: -6 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ ...springs.bouncy, delay: 0.05 }}
          className="relative mb-4"
          style={{ width: s.iconBox, height: s.iconBox }}
        >
          {/* Soft aura */}
          <div
            aria-hidden
            className="absolute inset-0 rounded-[28%]"
            style={{
              background: `radial-gradient(circle at 30% 30%, color-mix(in oklch, ${accent} 35%, transparent), transparent 65%)`,
              filter: "blur(14px)",
              opacity: 0.85,
            }}
          />
          {/* Glass platter */}
          <div
            className="relative w-full h-full flex items-center justify-center rounded-[28%]"
            style={{
              background: `linear-gradient(140deg, color-mix(in oklch, ${accent} 18%, transparent), color-mix(in oklch, ${accent} 6%, transparent))`,
              boxShadow: `inset 0 0 0 0.5px color-mix(in oklch, ${accent} 40%, transparent), 0 2px 6px rgba(0,0,0,0.06)`,
              color: accent,
            }}
          >
            <Icon style={{ width: s.icon, height: s.icon }} />
          </div>
        </motion.div>
      )}

      <h3 className={cn(s.title, "optical")} style={{ color: "var(--label)" }}>
        {title}
      </h3>
      {description && (
        <p
          className={cn(s.desc, "mt-1.5 max-w-sm leading-relaxed")}
          style={{ color: "var(--secondary-label)" }}
        >
          {description}
        </p>
      )}

      {(primaryAction || secondaryAction) && (
        <div className="mt-5 flex items-center gap-2 flex-wrap justify-center">
          {primaryAction && (
            <Button size="sm" className="press" onClick={primaryAction.onClick}>
              {PrimaryIcon && <PrimaryIcon className="size-3.5" />}
              <span className={PrimaryIcon ? "ml-1.5" : undefined}>{primaryAction.label}</span>
            </Button>
          )}
          {secondaryAction && (
            <Button size="sm" variant="outline" className="press" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </motion.div>
  );
}
