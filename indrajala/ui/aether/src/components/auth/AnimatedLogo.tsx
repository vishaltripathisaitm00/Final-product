import { motion } from "framer-motion";

export function AnimatedLogo() {
  return (
    <motion.div
      className="relative flex items-center justify-center cursor-pointer select-none"
      style={{
        width: "var(--logo-size, 56px)",
        height: "var(--logo-size, 56px)",
      }}
      whileHover="hover"
    >
      {/* Dynamic inline styles for sizing + theme-aware colors */}
      <style>{`
        :root {
          --logo-size: 56px;
          --logo-stroke: #00f5ff;
          --logo-ring: #06b6d4;
          --logo-grad-stop1: #00f5ff;
          --logo-grad-stop2: #0891b2;
        }
        [data-theme="light"] {
          --logo-stroke: #0284C7;
          --logo-ring: #0369A1;
          --logo-grad-stop1: #0284C7;
          --logo-grad-stop2: #0369A1;
        }
        [data-theme="dark"] {
          --logo-stroke: #00f5ff;
          --logo-ring: #06b6d4;
          --logo-grad-stop1: #00f5ff;
          --logo-grad-stop2: #0891b2;
        }
        @media (max-width: 768px) {
          :root {
            --logo-size: 44px;
          }
        }
      `}</style>

      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        <defs>
          <linearGradient id="logo-cyan" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--logo-grad-stop1)" />
            <stop offset="100%" stopColor="var(--logo-grad-stop2)" />
          </linearGradient>
          <filter id="sigil-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* ── Ring 3: Outermost (18s rotation, clockwise) ────────────────────── */}
        <motion.circle
          cx="50"
          cy="50"
          r="44"
          stroke="var(--logo-ring)"
          strokeWidth="0.85"
          strokeOpacity="0.3"
          strokeDasharray="4 8"
          variants={{
            hover: {
              rotate: 360,
              transition: { repeat: Infinity, duration: 9, ease: "linear" }
            },
          }}
          animate={{ rotate: 360 }}
          transition={{
            repeat: Infinity,
            duration: 18,
            ease: "linear"
          }}
          style={{ transformOrigin: "center" as any }}
        />

        {/* ── Ring 2: Middle (12s rotation, counter-clockwise) ───────────────── */}
        <motion.circle
          cx="50"
          cy="50"
          r="36"
          stroke="var(--logo-ring)"
          strokeWidth="1.2"
          strokeOpacity="0.5"
          strokeDasharray="6 4"
          variants={{
            hover: {
              rotate: -360,
              transition: { repeat: Infinity, duration: 6, ease: "linear" }
            },
          }}
          animate={{ rotate: -360 }}
          transition={{
            repeat: Infinity,
            duration: 12,
            ease: "linear"
          }}
          style={{ transformOrigin: "center" as any }}
        />

        {/* ── Ring 1: Innermost (8s rotation, clockwise) ─────────────────────── */}
        <motion.circle
          cx="50"
          cy="50"
          r="28"
          stroke="var(--logo-ring)"
          strokeWidth="1.5"
          strokeOpacity="0.7"
          variants={{
            hover: {
              rotate: 360,
              transition: { repeat: Infinity, duration: 4, ease: "linear" }
            },
          }}
          animate={{ rotate: 360 }}
          transition={{
            repeat: Infinity,
            duration: 8,
            ease: "linear"
          }}
          style={{ transformOrigin: "center" as any }}
        />

        {/* ── Central Sigil: Stylized "I" Drawing Path ──────────────────────── */}
        <motion.path
          d="M 50,22 L 50,78 M 38,22 L 62,22 M 38,78 L 62,78 M 36,36 L 50,50 L 64,36 M 36,64 L 50,50 L 64,64"
          stroke="url(#logo-cyan)"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{
            pathLength: { duration: 1.5, ease: "easeInOut" },
            opacity: { duration: 0.5 },
          }}
          variants={{
            hover: {
              filter: "url(#sigil-glow)",
              stroke: "var(--logo-stroke)",
              scale: 1.05,
              transition: { duration: 0.25 },
            },
          }}
          style={{ transformOrigin: "center" as any }}
        />

        {/* Core Breathing singularity center point */}
        <motion.circle
          cx="50"
          cy="50"
          r="3.5"
          fill="var(--logo-stroke)"
          animate={{
            scale: [1, 1.4, 1],
            opacity: [0.8, 1, 0.8],
          }}
          transition={{
            duration: 3,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      </svg>
    </motion.div>
  );
}
