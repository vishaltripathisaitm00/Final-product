import { motion } from "framer-motion";

/**
 * INDRAJĀLA Sigil — High-Fidelity Animated Logo
 *
 * Designed to be "Mind-Blowing" with multi-layered sacred geometry.
 * Fully theme-aware: ensures perfect visibility in both light and dark modes.
 */
export function Sigil({ size = 36, className = "" }: { size?: number; className?: string }) {
  const r = size / 100;

  return (
    <span
      aria-hidden
      className={`sigil-root relative inline-flex items-center justify-center ${className}`}
      style={{ 
        width: size, 
        height: size,
      }}
    >
      {/* Dynamic Ambient Glow Pulse */}
      <motion.span
        className="absolute rounded-full"
        style={{
          width: size * 2.2,
          height: size * 2.2,
          background: "radial-gradient(circle, var(--sky-soft, rgba(77,196,255,0.25)) 0%, var(--violet-soft, rgba(139,109,255,0.15)) 50%, transparent 80%)",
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

      <svg viewBox="0 0 100 100" width={size} height={size} className="relative z-[2]">
        <defs>
          <linearGradient id="sg-l" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--sky)" />
            <stop offset="35%" stopColor="var(--violet)" />
            <stop offset="70%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="var(--mint)" />
          </linearGradient>
          
          <radialGradient id="sg-c">
            <stop offset="0%" stopColor="#fff" />
            <stop offset="25%" stopColor="var(--sky)" />
            <stop offset="65%" stopColor="var(--violet)" />
            <stop offset="100%" stopColor="#a855f7" />
          </radialGradient>

          <filter id="sg-g"><feGaussianBlur stdDeviation="1.8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id="sg-g2"><feGaussianBlur stdDeviation="3.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>

        {/* 
          VIBRANT BACKDROP: 
          In light mode, we use a deep glass circle to make the neon lines POP.
          In dark mode, it blends into the deep background.
        */}
        <circle 
          cx="50" cy="50" r="48" 
          fill="rgba(2,3,8,0.72)" 
          style={{ backdropFilter: "blur(12px)" }}
        />
        
        <g transform="translate(50,50)">
          {/* Outer Rotating Lattice */}
          <g style={{ animation: "aurora-spin 120s linear infinite reverse" }}>
            <circle r="44" fill="none" stroke="url(#sg-l)" strokeWidth="0.8" strokeDasharray="3 5" opacity={0.4} />
          </g>

          {/* Glowing Geometry Rings */}
          <g style={{ animation: "aurora-spin 80s linear infinite" }}>
            <circle r="38" fill="none" stroke="url(#sg-l)" strokeWidth="1.2" opacity={0.6} filter="url(#sg-g)" />
            <circle r="38" fill="none" stroke="url(#sg-l)" strokeWidth="0.5" opacity={0.8} />
          </g>

          {/* Counter-rotating Sacred Diamonds */}
          <g style={{ animation: "aurora-spin 60s linear infinite reverse" }}>
            <rect x="-27" y="-27" width="54" height="54" rx="9" fill="none" stroke="url(#sg-l)" strokeWidth="1.5" opacity={0.75} />
          </g>
          <g style={{ animation: "aurora-spin 40s linear infinite" }}>
            <rect x="-27" y="-27" width="54" height="54" rx="9" fill="none" stroke="url(#sg-l)" strokeWidth="0.8" opacity={0.4} transform="rotate(45)" />
          </g>

          {/* Internal Hexagonal Pulse */}
          <g style={{ animation: "aurora-spin 30s linear infinite reverse" }}>
            <polygon 
              points="0,-20 17.5,-10 17.5,10 0,20 -17.5,10 -17.5,-10" 
              fill="none" stroke="url(#sg-l)" strokeWidth="0.7" opacity={0.5} 
            />
          </g>
        </g>

        {/* The Core: Breathing Singularity */}
        <g transform="translate(50,50)" filter="url(#sg-g2)">
          <motion.circle 
            r={7.5} 
            fill="url(#sg-c)" 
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
            <circle cx="41" cy="0" r="2.8" fill="var(--sky)" filter="url(#sg-g)" />
            <circle cx="41" cy="0" r="1" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 24s linear infinite reverse" }}>
            <circle cx="0" cy="41" r="2.2" fill="#a855f7" filter="url(#sg-g)" />
            <circle cx="0" cy="41" r="0.8" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 19s linear infinite" }}>
            <circle cx="-35" cy="0" r="1.8" fill="var(--mint)" filter="url(#sg-g)" />
            <circle cx="-35" cy="0" r="0.6" fill="#fff" />
          </g>
          <g style={{ animation: "aurora-spin 28s linear infinite reverse" }}>
            <circle cx="0" cy="-35" r="1.6" fill="var(--gold)" filter="url(#sg-g)" />
            <circle cx="0" cy="-35" r="0.6" fill="#fff" />
          </g>
        </g>
      </svg>
    </span>
  );
}
