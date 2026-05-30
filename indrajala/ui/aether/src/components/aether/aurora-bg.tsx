"use client";

/* ═══════════════════════════════════════════════════════════════════════════
   INDRAJĀLA AETHER — WORLD-CLASS LIQUID AURORA
   Apple Pro-grade liquid background, duality for both modes.

   LIGHT: Warm ivory base · massive Apple Blue / amber / rose / mint / lavender
          orbs at 0.18-0.32 opacity · pearlescent radial light rays
   DARK:  OLED obsidian · giant neon cyan / magenta / golden / mint plasma
          orbs at 0.22-0.38 opacity · pulsing neon cores

   8 orbs per mode · unique ORB_PATH per orb · 22-44s durations
   Rotating conic-gradient mesh · wallpaper-grid dot mesh · grain texture
   ═══════════════════════════════════════════════════════════════════════════ */

import * as React from "react";
import { motion } from "framer-motion";

interface OrbDef {
  size: number;
  color: string;
  top?: string;
  bottom?: string;
  left?: string;
  right?: string;
  blur: number;
}

/* ── LIGHT MODE: Apple-design premium palette ─────────────────────────────── */
const LIGHT_ORBS: OrbDef[] = [
  { size: 900, color: "rgba(0, 113, 227, 0.28)",   top: "-180px",  left: "-150px", blur: 120 },
  { size: 720, color: "rgba(255, 149, 0, 0.22)",   top: "35%",     right: "-120px",blur: 130 },
  { size: 640, color: "rgba(255, 45, 85, 0.18)",   bottom: "-120px",left: "25%",   blur: 110 },
  { size: 540, color: "rgba(52, 199, 89, 0.16)",   bottom: "10%",  right: "6%",    blur: 100 },
  { size: 600, color: "rgba(175, 82, 222, 0.16)",  top: "22%",     left: "18%",    blur: 140 },
  { size: 480, color: "rgba(90, 200, 250, 0.20)",  top: "3%",      right: "12%",   blur: 105 },
  { size: 420, color: "rgba(255, 59, 48, 0.13)",   bottom: "5%",   left: "6%",     blur: 90  },
  { size: 560, color: "rgba(0, 113, 227, 0.16)",   top: "55%",     right: "24%",   blur: 125 },
];

/* ── DARK MODE: OLED neon plasma palette ─────────────────────────────────── */
const DARK_ORBS: OrbDef[] = [
  { size: 900, color: "rgba(0, 180, 255, 0.32)",   top: "-160px",  left: "-120px", blur: 120 },
  { size: 720, color: "rgba(255, 0, 255, 0.26)",   top: "38%",     right: "-110px",blur: 130 },
  { size: 640, color: "rgba(255, 184, 28, 0.24)",  bottom: "-110px",left: "28%",   blur: 110 },
  { size: 540, color: "rgba(0, 255, 136, 0.20)",   bottom: "8%",   right: "8%",    blur: 100 },
  { size: 600, color: "rgba(0, 180, 255, 0.18)",   top: "20%",     left: "20%",    blur: 140 },
  { size: 480, color: "rgba(255, 0, 255, 0.18)",   top: "4%",      right: "14%",   blur: 105 },
  { size: 420, color: "rgba(255, 184, 28, 0.16)",  bottom: "7%",   left: "4%",     blur: 90  },
  { size: 560, color: "rgba(0, 255, 136, 0.14)",   top: "56%",     right: "22%",   blur: 125 },
];

/* ── Unique animation path per orb ──────────────────────────────────────── */
const ORB_PATHS = [
  { y: [0, -160, -90,  0], x: [0,  120, -80,  0], duration: 28 },
  { y: [0, -100, -180, 0], x: [0,  -90,  70,  0], duration: 35 },
  { y: [0,   90, -130, 0], x: [0,  130, -100, 0], duration: 32 },
  { y: [0, -140,   70, 0], x: [0, -110,   90, 0], duration: 40 },
  { y: [0,  120,  -95, 0], x: [0,   80, -140, 0], duration: 30 },
  { y: [0,  -80, -150, 0], x: [0,  100,  -60, 0], duration: 44 },
  { y: [0,  140, -120, 0], x: [0,  -90,  120, 0], duration: 36 },
  { y: [0, -130,   80, 0], x: [0,  140,  -90, 0], duration: 24 },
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
      {/* ── Base canvas ──────────────────────────────────────────────── */}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "linear-gradient(160deg, #060608 0%, #08081a 30%, #0a1015 60%, #120808 100%)"
            : "linear-gradient(160deg, #fafbff 0%, #f3f7ff 30%, #fff4f9 65%, #f4fff7 100%)",
        }}
      />

      {/* ── Slow-rotating conic mesh ─────────────────────────────────── */}
      <motion.div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "conic-gradient(from 0deg at 50% 50%, rgba(0,180,255,0.08) 0deg, rgba(255,0,255,0.08) 120deg, rgba(255,184,28,0.06) 240deg, rgba(0,180,255,0.08) 360deg)"
            : "conic-gradient(from 0deg at 50% 50%, rgba(0,113,227,0.06) 0deg, rgba(255,45,85,0.05) 120deg, rgba(52,199,89,0.04) 240deg, rgba(0,113,227,0.06) 360deg)",
        }}
        animate={{ rotate: [0, 360] }}
        transition={{ duration: 100, repeat: Infinity, ease: "linear" }}
      />

      {/* ── 8 liquid orbs with unique independent paths ───────────────── */}
      {orbs.map((orb, i) => {
        const p = ORB_PATHS[i]!;
        return (
          <motion.div
            key={i}
            className="absolute rounded-full"
            style={{
              width:  orb.size,
              height: orb.size,
              backgroundColor: orb.color,
              filter: `blur(${orb.blur}px)`,
              willChange: "transform",
              ...(orb.top    !== undefined ? { top:    orb.top    } : {}),
              ...(orb.bottom !== undefined ? { bottom: orb.bottom } : {}),
              ...(orb.left   !== undefined ? { left:   orb.left   } : {}),
              ...(orb.right  !== undefined ? { right:  orb.right  } : {}),
            }}
            animate={{ y: p.y, x: p.x }}
            transition={{ duration: p.duration, repeat: Infinity, ease: "easeInOut", delay: i * 0.6 }}
          />
        );
      })}

      {/* ── DARK: pulsing neon core glow centres ─────────────────────── */}
      {isDark && (
        <>
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 700, height: 700,
              background: "radial-gradient(circle, rgba(0,180,255,0.65) 0%, rgba(0,180,255,0.15) 45%, transparent 70%)",
              top: "-5%", left: "2%",
              filter: "blur(140px)",
            }}
            animate={{ opacity: [0.14, 0.35, 0.14], scale: [1, 1.08, 1] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 580, height: 580,
              background: "radial-gradient(circle, rgba(255,0,255,0.60) 0%, rgba(255,0,255,0.12) 45%, transparent 70%)",
              bottom: "0%", right: "2%",
              filter: "blur(130px)",
            }}
            animate={{ opacity: [0.12, 0.32, 0.12], scale: [1, 1.10, 1] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 2.0 }}
          />
          {/* Golden accent glow */}
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 400, height: 400,
              background: "radial-gradient(circle, rgba(255,184,28,0.50) 0%, transparent 70%)",
              top: "40%", left: "40%",
              filter: "blur(100px)",
            }}
            animate={{ opacity: [0.08, 0.22, 0.08] }}
            transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut", delay: 1.2 }}
          />
        </>
      )}

      {/* ── LIGHT: radial light ray accents ─────────────────────────── */}
      {!isDark && (
        <>
          <div
            className="absolute rounded-full"
            style={{
              width: 600, height: 600,
              background: "radial-gradient(circle, rgba(0,113,227,0.55) 0%, rgba(0,113,227,0.12) 45%, transparent 70%)",
              top: "2%", left: "5%",
              filter: "blur(100px)",
              opacity: 0.12,
            }}
          />
          <div
            className="absolute rounded-full"
            style={{
              width: 500, height: 500,
              background: "radial-gradient(circle, rgba(255,45,85,0.55) 0%, rgba(255,45,85,0.12) 45%, transparent 70%)",
              bottom: "5%", right: "4%",
              filter: "blur(100px)",
              opacity: 0.10,
            }}
          />
          <div
            className="absolute rounded-full"
            style={{
              width: 380, height: 380,
              background: "radial-gradient(circle, rgba(255,149,0,0.50) 0%, transparent 70%)",
              top: "45%", right: "30%",
              filter: "blur(80px)",
              opacity: 0.09,
            }}
          />
        </>
      )}

      {/* ── Dot grid + grain ─────────────────────────────────────────── */}
      <div className="absolute inset-0 wallpaper-grid" />
      <div className="absolute inset-0 wallpaper-grain" />
    </div>
  );
}
