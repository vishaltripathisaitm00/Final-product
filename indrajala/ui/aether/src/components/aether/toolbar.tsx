"use client";

/* Mac-style page toolbar — refined page-header replacement.
   Composed of: leading icon · breadcrumb trail · title + subtitle ·
   grouped trailing controls. Spring-eased entrance. */

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { springs } from "@/lib/apple-motion";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface ToolbarProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  accent?: string;                       // tint colour for the leading icon
  breadcrumbs?: BreadcrumbItem[];
  /** Right-aligned slot for buttons / segmented controls / actions */
  trailing?: React.ReactNode;
  /** A second row of secondary controls under the title */
  filterBar?: React.ReactNode;
  className?: string;
}

export function Toolbar({
  title,
  subtitle,
  icon: Icon,
  accent = "var(--apple-blue)",
  breadcrumbs,
  trailing,
  filterBar,
  className,
}: ToolbarProps) {
  return (
    <motion.header
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.smooth}
      className={cn(
        "px-4 lg:px-6 pt-1 pb-2 space-y-3",
        className
      )}
    >
      {/* Breadcrumb */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center gap-1 text-[11px] font-mono uppercase tracking-[0.16em]">
            {breadcrumbs.map((b, i) => (
              <li key={i} className="flex items-center gap-1">
                {b.href ? (
                  <Link
                    href={b.href}
                    className="text-[var(--tertiary-label)] hover:text-[var(--label)] transition-colors"
                  >
                    {b.label}
                  </Link>
                ) : (
                  <span style={{ color: "var(--secondary-label)" }}>{b.label}</span>
                )}
                {i < breadcrumbs.length - 1 && (
                  <ChevronRight className="size-3 text-[var(--quaternary-label)]" />
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}

      {/* Title row */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {Icon && (
            <motion.div
              initial={{ opacity: 0, scale: 0.88, rotate: -8 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={{ ...springs.bouncy, delay: 0.05 }}
              className="size-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                background: `linear-gradient(135deg, color-mix(in oklch, ${accent} 22%, transparent), color-mix(in oklch, ${accent} 10%, transparent))`,
                boxShadow: `inset 0 0 0 0.5px color-mix(in oklch, ${accent} 30%, transparent), 0 1px 2px rgba(0,0,0,0.04)`,
                color: accent,
              }}
            >
              <Icon className="size-[22px]" />
            </motion.div>
          )}
          <div className="min-w-0 flex-1">
            <motion.h1
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...springs.smooth, delay: 0.06 }}
              className="type-headline truncate optical"
              style={{ color: "var(--label)" }}
            >
              {title}
            </motion.h1>
            {subtitle && (
              <motion.p
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...springs.smooth, delay: 0.1 }}
                className="type-callout mt-0.5 max-w-2xl"
                style={{ color: "var(--secondary-label)" }}
              >
                {subtitle}
              </motion.p>
            )}
          </div>
        </div>
        {trailing && (
          <motion.div
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ ...springs.smooth, delay: 0.12 }}
            className="flex items-center gap-2 shrink-0"
          >
            {trailing}
          </motion.div>
        )}
      </div>

      {filterBar && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.16 }}
          className="flex items-center gap-3 flex-wrap"
        >
          {filterBar}
        </motion.div>
      )}
    </motion.header>
  );
}
