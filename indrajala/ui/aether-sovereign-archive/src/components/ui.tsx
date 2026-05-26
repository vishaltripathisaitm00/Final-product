// AETHER — UI primitive library.
//
// shadcn-pattern primitives: small, composable, token-driven components built
// on the Tailwind v4 `@theme` tokens (see src/styles/index.css). Views compose
// these instead of hand-rolling surfaces, so every Space shares one visual
// language — the design-system layer of redesign-gui.md §4.

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import clsx from "clsx";

export const cn = (...parts: Parameters<typeof clsx>) => clsx(...parts);

/* ── Surface ─────────────────────────────────────────────────────────── */

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  // `ij-jewel` carries the signature geometry: hairline thread border, the
  // top facet highlight, and the gold-glow hover lift (see index.css).
  return <div className={cn("ij-jewel", className)} {...rest} />;
}

export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center justify-between gap-3 border-b border-line-hair px-4 py-3", className)} {...rest} />;
}

export function CardTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("font-display text-sm font-semibold text-ink-hi", className)} {...rest} />;
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4", className)} {...rest} />;
}

/* ── Page / section header ───────────────────────────────────────────── */

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-display text-lg font-semibold tracking-tight text-ink-hi">{title}</h1>
        {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

/* ── Badge ───────────────────────────────────────────────────────────── */

type Tone = "neutral" | "sky" | "mint" | "amber" | "rose" | "violet";

const toneText: Record<Tone, string> = {
  neutral: "text-ink-muted",
  sky: "text-accent-sky",
  mint: "text-accent-mint",
  amber: "text-accent-amber",
  rose: "text-accent-rose",
  violet: "text-accent-violet",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-pill border border-line-hair px-2 py-0.5",
        "font-mono text-[10px] uppercase tracking-[0.14em] bg-bg-deep/40",
        toneText[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ── Button ──────────────────────────────────────────────────────────── */

type ButtonVariant = "primary" | "ghost" | "outline" | "danger";
type ButtonSize = "sm" | "md";

const buttonVariant: Record<ButtonVariant, string> = {
  primary: "bg-accent-sky/15 text-accent-sky border-accent-sky/30 hover:bg-accent-sky/25",
  ghost: "bg-transparent text-ink-muted border-transparent hover:bg-bg-glass hover:text-ink-hi",
  outline: "bg-transparent text-ink border-line hover:bg-bg-glass hover:text-ink-hi",
  danger: "bg-accent-rose/15 text-accent-rose border-accent-rose/30 hover:bg-accent-rose/25",
};

const buttonSize: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 text-xs",
  md: "h-9 px-3.5 text-sm",
};

export function Button({
  variant = "outline",
  size = "md",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-xl border font-medium",
        "transition-colors duration-150 ease-micro disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-sky/40",
        buttonVariant[variant],
        buttonSize[size],
        className,
      )}
      {...rest}
    />
  );
}

/* ── KPI / stat tile (redesign-gui §4.1) ─────────────────────────────── */

export function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
  icon,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
}) {
  return (
    <Card className="ij-tick flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">{label}</span>
        {icon && <span className={cn("opacity-80", toneText[tone])}>{icon}</span>}
      </div>
      <span className={cn("font-display text-2xl font-semibold tabular-nums", toneText[tone])}>{value}</span>
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </Card>
  );
}

/* ── Skeleton ────────────────────────────────────────────────────────── */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-bg-glass", className)} />;
}

/* ── Empty state (redesign-gui §4.5) ─────────────────────────────────── */

export function EmptyState({
  title,
  detail,
  action,
}: {
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <p className="font-display text-sm font-semibold text-ink-hi">{title}</p>
      {detail && <p className="max-w-sm text-xs text-ink-muted">{detail}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
