"use client";

/* WORLD-CLASS LIQUID WALLPAPER — Apple-design grade
   8 orbs per mode, unique paths (18-42s cycles), dark/light duality.
   Light: warm-white base, Apple Blue/amber/rose/mint/lavender/sky at 0.08-0.20 opacity.
   Dark:  OLED black #080810, neon cyan/magenta/golden/mint at 0.10-0.22 opacity.
   Conic-gradient mesh layer + light rays / neon glow centres.
   Dot grid and grain overlays for organic texture depth. */

import * as React from "react";
import { motion } from "framer-motion";

/* ── Orb definitions ─────────────────────────────────────────────── */

interface OrbDef {
  size: number;
  color: string;
  top?: string;
  bottom?: string;
  left?: string;
  right?: string;
  blur: number;
}

const LIGHT_ORBS: OrbDef[] = [
  // Apple Blue — top-left anchor
  { size: 680, color: "rgba(0, 113, 227, 0.14)",   top: "-120px",  left: "-100px", blur: 110 },
  // Amber — mid right
  { size: 520, color: "rgba(255, 149, 0, 0.13)",   top: "38%",     right: "-80px", blur: 120 },
  // Rose — bottom centre
  { size: 460, color: "rgba(255, 45, 85, 0.10)",   bottom: "-80px",left: "30%",    blur: 100 },
  // Mint — lower right
  { size: 380, color: "rgba(52, 199, 89, 0.10)",   bottom: "14%",  right: "8%",    blur: 90  },
  // Lavender — mid-centre
  { size: 440, color: "rgba(175, 82, 222, 0.09)",  top: "28%",     left: "22%",    blur: 130 },
  // Sky blue — top right
  { size: 360, color: "rgba(90, 200, 250, 0.12)",  top: "4%",      right: "16%",   blur: 95  },
  // Warm peach — bottom left
  { size: 300, color: "rgba(255, 149, 0, 0.08)",   bottom: "8%",   left: "8%",     blur: 80  },
  // Apple Blue — far right low
  { size: 420, color: "rgba(0, 113, 227, 0.10)",   top: "60%",     right: "28%",   blur: 115 },
];

const DARK_ORBS: OrbDef[] = [
  // Neon cyan — top-left
  { size: 680, color: "rgba(0, 180, 255, 0.18)",   top: "-100px",  left: "-80px",  blur: 110 },
  // Magenta — mid right
  { size: 520, color: "rgba(255, 0, 255, 0.14)",   top: "40%",     right: "-70px", blur: 120 },
  // Golden — bottom centre
  { size: 460, color: "rgba(255, 184, 28, 0.13)",  bottom: "-70px",left: "32%",    blur: 100 },
  // Mint — lower right
  { size: 380, color: "rgba(0, 255, 136, 0.12)",   bottom: "12%",  right: "10%",   blur: 90  },
  // Cyan tint — mid-centre
  { size: 440, color: "rgba(0, 180, 255, 0.10)",   top: "26%",     left: "20%",    blur: 130 },
  // Magenta accent — top right
  { size: 360, color: "rgba(255, 0, 255, 0.10)",   top: "6%",      right: "14%",   blur: 95  },
  // Golden accent — bottom left
  { size: 300, color: "rgba(255, 184, 28, 0.10)",  bottom: "10%",  left: "6%",     blur: 80  },
  // Mint accent — far right
  { size: 420, color: "rgba(0, 255, 136, 0.10)",   top: "58%",     right: "26%",   blur: 115 },
];

/* ── Per-orb unique animation paths ─────────────────────────────── */
const ORB_PATHS = [
  { y: [0, -140, -80, 0],  x: [0,  100, -70, 0],  duration: 28 },
  { y: [0,  -90, -160, 0], x: [0,  -80,  60, 0],  duration: 35 },
  { y: [0,   80, -110, 0], x: [0,  110, -90, 0],  duration: 32 },
  { y: [0, -120,   60, 0], x: [0, -100,  80, 0],  duration: 38 },
  { y: [0,  100,  -80, 0], x: [0,   70, -120, 0], duration: 30 },
  { y: [0,  -70, -130, 0], x: [0,   90,  -50, 0], duration: 42 },
  { y: [0,  120, -100, 0], x: [0,  -80,  100, 0], duration: 36 },
  { y: [0, -110,   70, 0], x: [0,  120,  -80, 0], duration: 26 },
];

export function AuroraBackground() {
  const [isDark, setIsDark] = React.useState(false);

  React.useEffect(() => {
    const check = () => setIsDark(document.documentElement.classList.contains("dark"));
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const orbs = isDark ? DARK_ORBS : LIGHT_ORBS;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* ── Gradient base canvas ────────────────────────────────────── */}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "linear-gradient(160deg, #080810 0%, #09091a 30%, #0a1018 60%, #100808 100%)"
            : "linear-gradient(160deg, #fafbff 0%, #f5f8ff 35%, #fff4f8 65%, #f5fff8 100%)",
        }}
      />

      {/* ── Slow-rotating conic-gradient mesh ──────────────────────── */}
      <motion.div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "conic-gradient(from 0deg at 50% 50%, rgba(0,180,255,0.06) 0deg, rgba(255,0,255,0.06) 120deg, rgba(255,184,28,0.04) 240deg, rgba(0,180,255,0.06) 360deg)"
            : "conic-gradient(from 0deg at 50% 50%, rgba(0,113,227,0.04) 0deg, rgba(255,45,85,0.03) 120deg, rgba(52,199,89,0.03) 240deg, rgba(0,113,227,0.04) 360deg)",
          opacity: isDark ? 0.06 : 0.04,
        }}
        animate={{ rotate: [0, 360] }}
        transition={{ duration: 120, repeat: Infinity, ease: "linear" }}
      />

      {/* ── 8 liquid orbs with unique paths ────────────────────────── */}
      {orbs.map((orb, i) => {
        const path = ORB_PATHS[i % ORB_PATHS.length];
        return (
          <motion.div
            key={i}
            className="absolute rounded-full"
            style={{
              width: orb.size,
              height: orb.size,
              backgroundColor: orb.color,
              filter: `blur(${orb.blur}px)`,
              ...(orb.top    !== undefined ? { top:    orb.top    } : {}),
              ...(orb.bottom !== undefined ? { bottom: orb.bottom } : {}),
              ...(orb.left   !== undefined ? { left:   orb.left   } : {}),
              ...(orb.right  !== undefined ? { right:  orb.right  } : {}),
              willChange: "transform",
            }}
            animate={{ y: path.y, x: path.x }}
            transition={{
              duration: path.duration,
              repeat: Infinity,
              ease: "easeInOut",
              delay: i * 0.55,
            }}
          />
        );
      })}

      {/* ── Dark mode: animated neon glow centres ──────────────────── */}
      {isDark && (
        <>
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 600, height: 600,
              background: "radial-gradient(circle, rgba(0,180,255,0.55) 0%, transparent 68%)",
              top: "0%", left: "4%",
              filter: "blur(120px)",
            }}
            animate={{ opacity: [0.10, 0.25, 0.10] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 480, height: 480,
              background: "radial-gradient(circle, rgba(255,0,255,0.50) 0%, transparent 68%)",
              bottom: "4%", right: "4%",
              filter: "blur(110px)",
            }}
            animate={{ opacity: [0.10, 0.25, 0.10] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 1.8 }}
          />
        </>
      )}

      {/* ── Light mode: static radial "light ray" accents ─────────── */}
      {!isDark && (
        <>
          <div
            className="absolute rounded-full"
            style={{
              width: 480, height: 480,
              background: "radial-gradient(circle, rgba(0,113,227,0.50) 0%, transparent 70%)",
              top: "4%", left: "8%",
              filter: "blur(90px)",
              opacity: 0.08,
            }}
          />
          <div
            className="absolute rounded-full"
            style={{
              width: 420, height: 420,
              background: "radial-gradient(circle, rgba(255,45,85,0.55) 0%, transparent 70%)",
              bottom: "8%", right: "6%",
              filter: "blur(90px)",
              opacity: 0.08,
            }}
          />
        </>
      )}

      {/* ── Dot grid + grain for organic texture depth ─────────────── */}
      <div className="absolute inset-0 wallpaper-grid" />
      <div className="absolute inset-0 wallpaper-grain" />
    </div>
  );
}
