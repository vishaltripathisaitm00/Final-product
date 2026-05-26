import type { HTMLAttributes } from "react";

interface TremorMetricBarProps extends HTMLAttributes<HTMLDivElement> {
  values: number[];
  marker?: number;
  colors?: string[];
}

const DEFAULT_COLORS = [
  "var(--status-success)",
  "var(--holo-cyan)",
  "var(--holo-amber)",
  "var(--status-error)",
];

function sum(values: number[]): number {
  return values.reduce((total, value) => total + Math.max(0, value), 0);
}

function markerLeft(value: number | undefined, maxValue: number): number {
  if (!value || maxValue <= 0) return 0;
  return Math.max(0, Math.min(100, (value / maxValue) * 100));
}

/**
 * Adapted from `gui-repo/tremor/src/components/CategoryBar/CategoryBar.tsx`.
 * Keeps Tremor's segmented category/marker model, rewritten to use AETHER
 * design tokens and no additional runtime chart dependency.
 */
export function TremorMetricBar({ values, marker, colors = DEFAULT_COLORS, className = "", ...props }: TremorMetricBarProps) {
  const total = sum(values) || 1;
  return (
    <div className={`relative h-1.5 overflow-visible rounded-pill bg-bg-deep/70 ${className}`} {...props}>
      <div className="flex h-full overflow-hidden rounded-pill">
        {values.map((value, index) => (
          <span
            key={`${value}-${index}`}
            className="h-full"
            style={{
              width: `${(Math.max(0, value) / total) * 100}%`,
              background: colors[index % colors.length],
            }}
          />
        ))}
      </div>
      {marker !== undefined && (
        <span
          className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_var(--holo-cyan)]"
          style={{ left: `${markerLeft(marker, total)}%` }}
          aria-hidden
        />
      )}
    </div>
  );
}
