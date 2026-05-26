import { useId } from "react";
import { motion } from "framer-motion";

/**
 * INDRAJĀLA Sigil — High-Fidelity Animated Logo
 *
 * Designed to be "Mind-Blowing" with multi-layered sacred geometry.
 * Fully theme-aware: ensures perfect visibility in both light and dark modes.
 */
export function Sigil({ size = 36, className = "" }: { size?: number; className?: string }) {
  const r = size / 100;
  const idSuffix = useId().replace(/:/g, "");
  const linearGradId = `sg-l-${idSuffix}`;
  const radialGradId = `sg-c-${idSuffix}`;
  const filterGId = `sg-g-${idSuffix}`;
  const filterG2Id = `sg-g2-${idSuffix}`;

  return (
    <span
      aria-hidden
      className={`sigil-root relative inline-flex items-center justify-center ${className}`}
      style={{ 
        width: size, 
        height: size,
      }}
    >
      {/* Theme-aware CSS variables for light/dark mode colors */}
      <style>{`
        [data-theme="light"] .sigil-root {
          --sky: #0ea5e9;
          --violet: #8b5cf6;
          --mint: #10b981;
          --sky-soft: rgba(14, 165, 233, 0.3);
          --violet-soft: rgba(139, 92, 246, 0.25);
        }
        [data-theme="dark"] .sigil-root {
          --sky: #38bdf8;
          --violet: #a78bfa;
          --mint: #34d399;
          --sky-soft: rgba(56, 189, 248, 0.35);
          --violet-soft: rgba(167, 139, 250, 0.3);
        }
        /* Fallback for initial render */
        .sigil-root {
          --sky: #38bdf8;
          --violet: #a78bfa;
          --mint: #34d399;
          --sky-soft: rgba(56, 189, 248, 0.35);
          --violet-soft: rgba(167, 139, 250, 0.3);
        }
      `}</style>

      {/* Dynamic Ambient Glow Pulse */}
      <motion.span
        className="absolute rounded-full"
        style={{
          width: size * 2.2,
          height: size * 2.2,
          background: "radial-gradient(circle, var(--sky-soft) 0%, var(--violet-soft) 50%, transparent 80%)",
          filter: `blur(${12 * r}px)`,
        }}
        animate={{ 
          scale: [1, 1.4, 1], 
          opacity: [0.5, 0.9, 0.5],
        }}
        transition={{ 
          duration: 4, 
          repeat: Infinity, 
          ease: "easeInOut" 
        }}
      />

      <svg viewBox="0 0 100 100" width={size} height={size} className="relative z-2">
        <defs>
          <linearGradient id={linearGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--sky)" />
            <stop offset="35%" stopColor="var(--violet)" />
            <stop offset="70%" stopColor="var(--violet)" />
            <stop offset="100%" stopColor="var(--mint)" />
          </linearGradient>
          
          <radialGradient id={radialGradId}>
            <stop offset="0%" stopColor="#fff" />
            <stop offset="25%" stopColor="var(--sky)" />
            <stop offset="65%" stopColor="var(--violet)" />
            <stop offset="100%" stopColor="var(--violet)" />
          </radialGradient>

          <filter id={filterGId}><feGaussianBlur stdDeviation="1.8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id={filterG2Id}><feGaussianBlur stdDeviation="3.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>

        {/* 
          VIBRANT BACKDROP: 
          Removed dark backdrop circle to let the neon lines fit perfectly on all boundaries.
        */}
        
        <g transform="translate(50,50)">
          {/* Outer Rotating Lattice */}
          <g style={{ animation: "aurora-spin 120s linear infinite reverse" }}>
            <circle r="44" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.8" strokeDasharray="3 5" opacity={0.4} />
          </g>

          {/* Glowing Geometry Rings */}
          <g style={{ animation: "aurora-spin 80s linear infinite" }}>
            <circle r="38" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="1.2" opacity={0.6} filter={`url(#${filterGId})`} />
            <circle r="38" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.5" opacity={0.8} />
          </g>

          {/* Counter-rotating Sacred Diamonds */}
          <g style={{ animation: "aurora-spin 60s linear infinite reverse" }}>
            <rect x="-27" y="-27" width="54" height="54" rx="9" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="1.5" opacity={0.75} />
          </g>
          <g style={{ animation: "aurora-spin 40s linear infinite" }}>
            <rect x="-27" y="-27" width="54" height="54" rx="9" fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.8" opacity={0.4} transform="rotate(45)" />
          </g>

          {/* Internal Hexagonal Pulse */}
          <g style={{ animation: "aurora-spin 30s linear infinite reverse" }}>
            <polygon 
              points="0,-20 17.5,-10 17.5,10 0,20 -17.5,10 -17.5,-10" 
              fill="none" stroke={`url(#${linearGradId})`} strokeWidth="0.7" opacity={0.5} 
            />
          </g>
        </g>

        {/* The Core: Breathing Singularity */}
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

        {/* Orbiting High-Energy Particles */}
        <g transform="translate(50,50)">
          <g style={{ animation: "aurora-spin 16s linear infinite" }}>
            <circle cx="41" cy="0" r="2.8" fill="var(--sky)" filter={`url(#${filterGId})`} />
            <circle cx="41" cy="0" r="1" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 24s linear infinite reverse" }}>
            <circle cx="0" cy="41" r="2.2" fill="var(--violet)" filter={`url(#${filterGId})`} />
            <circle cx="0" cy="41" r="0.8" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 19s linear infinite" }}>
            <circle cx="-35" cy="0" r="1.8" fill="var(--mint)" filter={`url(#${filterGId})`} />
            <circle cx="-35" cy="0" r="0.6" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 28s linear infinite reverse" }}>
            <circle cx="0" cy="-35" r="1.6" fill="var(--violet)" filter={`url(#${filterGId})`} />
            <circle cx="0" cy="-35" r="0.6" fill="#fff" />
          </g>
        </g>
      </svg>
    </span>
  );
}
