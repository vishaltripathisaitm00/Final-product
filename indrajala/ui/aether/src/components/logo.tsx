"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * INDRAJĀLA Sigil — animated sacred geometry logo.
 * Ported from the previous GUI with theme-aware tokens.
 */
export function Logo({
  size = 36,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const r = size / 100;
  const idSuffix = useId().replace(/:/g, "");
  const linearGradId = `sg-l-${idSuffix}`;
  const radialGradId = `sg-c-${idSuffix}`;
  const filterGId = `sg-g-${idSuffix}`;
  const filterG2Id = `sg-g2-${idSuffix}`;

  return (
    <span
      aria-hidden
      className={cn(
        "sigil-root relative inline-flex items-center justify-center",
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* Ambient glow pulse */}
      <motion.span
        className="absolute rounded-full pointer-events-none"
        style={{
          width: size * 2.2,
          height: size * 2.2,
          background:
            "radial-gradient(circle, var(--sigil-sky-soft) 0%, var(--sigil-violet-soft) 50%, transparent 80%)",
          filter: `blur(${12 * r}px)`,
        }}
        animate={{ scale: [1, 1.35, 1], opacity: [0.5, 0.9, 0.5] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      />

      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className="relative z-[2]"
      >
        <defs>
          <linearGradient id={linearGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%"   stopColor="var(--sigil-sky)" />
            <stop offset="35%"  stopColor="var(--sigil-violet)" />
            <stop offset="70%"  stopColor="var(--sigil-violet)" />
            <stop offset="100%" stopColor="var(--sigil-mint)" />
          </linearGradient>
          <radialGradient id={radialGradId}>
            <stop offset="0%"   stopColor="#fff" />
            <stop offset="25%"  stopColor="var(--sigil-sky)" />
            <stop offset="65%"  stopColor="var(--sigil-violet)" />
            <stop offset="100%" stopColor="var(--sigil-violet)" />
          </radialGradient>
          <filter id={filterGId}>
            <feGaussianBlur stdDeviation="1.8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id={filterG2Id}>
            <feGaussianBlur stdDeviation="3.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g transform="translate(50,50)">
          {/* Outer rotating guide mesh */}
          <g style={{ animation: "aurora-spin 90s linear infinite" }}>
            <circle r="42" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.6" strokeDasharray="4 6" opacity={0.25} />
            <circle r="32" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.4" strokeDasharray="2 3" opacity={0.2} />
          </g>

          {/* Indra's Net: Connected lines / Network topology graph */}
          <g style={{ animation: "aurora-spin 45s linear infinite" }} filter={`url(#${filterGId})`}>
            {/* Outer Hexagon connections */}
            <polygon points="32,0 16,27.71 -16,27.71 -32,0 -16,-27.71 16,-27.71" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="1.2" opacity={0.78} />
            
            {/* Inner diagonal connections (Net lattice) */}
            <line x1="32" y1="0" x2="-32" y2="0" stroke={`url(#${linearGradId})`} strokeWidth="0.9" opacity={0.55} />
            <line x1="16" y1="27.71" x2="-16" y2="-27.71" stroke={`url(#${linearGradId})`} strokeWidth="0.9" opacity={0.55} />
            <line x1="-16" y1="27.71" x2="16" y2="-27.71" stroke={`url(#${linearGradId})`} strokeWidth="0.9" opacity={0.55} />
            <line x1="32" y1="0" x2="-16" y2="27.71" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.5} />
            <line x1="-32" y1="0" x2="16" y2="-27.71" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.5} />
            <line x1="16" y1="27.71" x2="-32" y2="0" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.5} />
            <line x1="-16" y1="27.71" x2="32" y2="0" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.5} />
            
            {/* Star mesh connections */}
            <polygon points="32,0 -16,27.71 -16,-27.71" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.48} />
            <polygon points="-32,0 16,27.71 16,-27.71" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.48} />

            {/* Glowing vertices / Node points */}
            <circle cx="32" cy="0" r="2.9" fill="#fff" />
            <circle cx="16" cy="27.71" r="2.9" fill="var(--sigil-mint)" />
            <circle cx="-16" cy="27.71" r="2.9" fill="var(--sigil-sky)" />
            <circle cx="-32" cy="0" r="2.9" fill="#fff" />
            <circle cx="-16" cy="-27.71" r="2.9" fill="var(--sigil-violet)" />
            <circle cx="16" cy="-27.71" r="2.9" fill="var(--sigil-sky)" />
          </g>

          {/* Core Hub Ring */}
          <g style={{ animation: "aurora-spin 25s linear infinite reverse" }}>
            <circle r="12" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="1" strokeDasharray="3 3" opacity={0.68} />
          </g>
        </g>

        {/* Core breathing cluster singularity */}
        <g transform="translate(50,50)" filter={`url(#${filterG2Id})`}>
          <motion.circle
            r={6}
            fill={`url(#${radialGradId})`}
            animate={{ r: [6, 8, 6], opacity: [0.8, 1, 0.8] }}
            transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
          />
        </g>
        <g transform="translate(50,50)">
          <motion.circle
            r={2.8}
            fill="#fff"
            animate={{ scale: [1, 1.3, 1], opacity: [0.9, 1, 0.9] }}
            transition={{ duration: 1.25, repeat: Infinity, ease: "easeInOut" }}
          />
        </g>

        {/* Pulsing sub-orbital node particles */}
        <g transform="translate(50,50)">
          <g style={{ animation: "aurora-spin 12s linear infinite" }}>
            <circle cx="38" cy="0" r="2.2" fill="var(--sigil-sky)" filter={`url(#${filterGId})`} />
            <circle cx="38" cy="0" r="0.8" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 18s linear infinite reverse" }}>
            <circle cx="0" cy="38" r="2.0" fill="var(--sigil-mint)" filter={`url(#${filterGId})`} />
            <circle cx="0" cy="38" r="0.7" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 14s linear infinite" }}>
            <circle cx="-38" cy="0" r="1.8" fill="var(--sigil-violet)" filter={`url(#${filterGId})`} />
            <circle cx="-38" cy="0" r="0.6" fill="#fff" />
          </g>
        </g>
      </svg>
    </span>
  );
}
