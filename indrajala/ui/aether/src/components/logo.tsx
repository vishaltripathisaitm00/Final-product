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
          {/* Outer rotating lattice */}
          <g style={{ animation: "aurora-spin 120s linear infinite reverse" }}>
            <circle r="44" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.8" strokeDasharray="3 5" opacity={0.4} />
          </g>
          {/* Glowing geometry rings */}
          <g style={{ animation: "aurora-spin 80s linear infinite" }}>
            <circle r="38" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="1.2" opacity={0.6} filter={`url(#${filterGId})`} />
            <circle r="38" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.5" opacity={0.8} />
          </g>
          {/* Counter-rotating sacred diamonds */}
          <g style={{ animation: "aurora-spin 60s linear infinite reverse" }}>
            <rect x="-27" y="-27" width="54" height="54" rx="9" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="1.5" opacity={0.75} />
          </g>
          <g style={{ animation: "aurora-spin 40s linear infinite" }}>
            <rect x="-27" y="-27" width="54" height="54" rx="9" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.8" opacity={0.4} transform="rotate(45)" />
          </g>
          {/* Internal hexagonal pulse */}
          <g style={{ animation: "aurora-spin 30s linear infinite reverse" }}>
            <polygon
              points="0,-20 17.5,-10 17.5,10 0,20 -17.5,10 -17.5,-10"
              fill="none"
              stroke={`url(#${linearGradId})`}
              strokeWidth="0.7"
              opacity={0.5}
            />
          </g>
        </g>

        {/* Core breathing singularity */}
        <g transform="translate(50,50)" filter={`url(#${filterG2Id})`}>
          <motion.circle
            r={7.5}
            fill={`url(#${radialGradId})`}
            animate={{ r: [7.5, 9.5, 7.5], opacity: [0.8, 1, 0.8] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          />
        </g>
        <g transform="translate(50,50)">
          <motion.circle
            r={3.5}
            fill="#fff"
            animate={{ scale: [1, 1.25, 1], opacity: [0.9, 1, 0.9] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
          />
        </g>

        {/* Orbiting particles */}
        <g transform="translate(50,50)">
          <g style={{ animation: "aurora-spin 16s linear infinite" }}>
            <circle cx="41" cy="0" r="2.8" fill="var(--sigil-sky)" filter={`url(#${filterGId})`} />
            <circle cx="41" cy="0" r="1" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 24s linear infinite reverse" }}>
            <circle cx="0" cy="41" r="2.2" fill="var(--sigil-violet)" filter={`url(#${filterGId})`} />
            <circle cx="0" cy="41" r="0.8" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 19s linear infinite" }}>
            <circle cx="-35" cy="0" r="1.8" fill="var(--sigil-mint)" filter={`url(#${filterGId})`} />
            <circle cx="-35" cy="0" r="0.6" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 28s linear infinite reverse" }}>
            <circle cx="0" cy="-35" r="1.6" fill="var(--sigil-violet)" filter={`url(#${filterGId})`} />
            <circle cx="0" cy="-35" r="0.6" fill="#fff" />
          </g>
        </g>
      </svg>
    </span>
  );
}
