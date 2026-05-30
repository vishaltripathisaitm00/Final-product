"use client";

/* PREMIUM LIQUID WALLPAPER — gui-design inspired
   Framer-motion liquid orbs (28-38s cycles) with dark/light duality.
   Light: OKLCH violet/sky/mint/amber on warm-white canvas.
   Dark:  Neon cyan/magenta/amber on OLED-deep midnight.
   CSS blob grid and grain overlaid for depth. */

import * as React from "react";
import { motion } from "framer-motion";

const LIGHT_ORBS = [
  { size: 520, color: "oklch(0.58 0.22 295 / 0.13)", top: "-80px", left: "-70px",  duration: 28 },
  { size: 400, color: "oklch(0.76 0.16 224 / 0.11)", top: "44%",   right: "-80px", duration: 35 },
  { size: 360, color: "oklch(0.76 0.16 158 / 0.09)", bottom: "-60px", left: "36%", duration: 32 },
  { size: 300, color: "oklch(0.84 0.16 80 / 0.08)",  bottom: "18%", right: "10%",  duration: 30 },
  { size: 440, color: "oklch(0.72 0.18 345 / 0.08)", top: "26%",   right: "4%",    duration: 38 },
];

const DARK_ORBS = [
  { size: 520, color: "rgba(0, 180, 255, 0.13)",  top: "-80px",   left: "-70px",  duration: 28 },
  { size: 400, color: "rgba(255, 0, 255, 0.09)",  top: "44%",     right: "-80px", duration: 35 },
  { size: 360, color: "rgba(255, 184, 28, 0.09)", bottom: "-60px", left: "36%",   duration: 32 },
  { size: 300, color: "rgba(0, 180, 255, 0.06)",  bottom: "18%",  right: "10%",   duration: 30 },
  { size: 440, color: "rgba(255, 0, 255, 0.06)",  top: "26%",     right: "4%",    duration: 38 },
];

const ORB_Y = [0, -90, -55, 0];
const ORB_X = [0, 70, -50, 0];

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
      {/* Gradient base canvas */}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "linear-gradient(135deg, #080810 0%, #0a0a14 30%, #0a0f18 60%, #100a0a 100%)"
            : "linear-gradient(135deg, oklch(0.984 0.010 285) 0%, oklch(0.992 0.006 240) 45%, oklch(0.988 0.007 310) 100%)",
        }}
      />

      {/* Liquid orbs — framer-motion animated, GPU-composited */}
      {orbs.map((orb, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{
            width: orb.size,
            height: orb.size,
            backgroundColor: orb.color,
            filter: "blur(72px)",
            ...(orb.top    !== undefined ? { top:    orb.top    } : {}),
            ...(orb.bottom !== undefined ? { bottom: orb.bottom } : {}),
            ...(orb.left   !== undefined ? { left:   orb.left   } : {}),
            ...(orb.right  !== undefined ? { right:  orb.right  } : {}),
          }}
          animate={{ y: ORB_Y, x: ORB_X }}
          transition={{ duration: orb.duration, repeat: Infinity, ease: "easeInOut", delay: i * 0.45 }}
        />
      ))}

      {/* Neon glow centres — dark mode only */}
      {isDark && (
        <>
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 560, height: 560,
              background: "radial-gradient(circle, rgba(0,180,255,0.55) 0%, transparent 68%)",
              top: "0%", left: "4%",
              filter: "blur(100px)",
            }}
            animate={{ opacity: [0.10, 0.22, 0.10] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 440, height: 440,
              background: "radial-gradient(circle, rgba(255,0,255,0.45) 0%, transparent 68%)",
              bottom: "4%", right: "4%",
              filter: "blur(100px)",
            }}
            animate={{ opacity: [0.07, 0.18, 0.07] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 1.8 }}
          />
        </>
      )}

      {/* Light rays — light mode only */}
      {!isDark && (
        <>
          <div
            className="absolute rounded-full opacity-10"
            style={{
              width: 440, height: 440,
              background: "radial-gradient(circle, oklch(0.58 0.22 295 / 0.55) 0%, transparent 70%)",
              top: "6%", left: "10%",
              filter: "blur(80px)",
            }}
          />
          <div
            className="absolute rounded-full opacity-10"
            style={{
              width: 380, height: 380,
              background: "radial-gradient(circle, oklch(0.64 0.22 24 / 0.5) 0%, transparent 70%)",
              bottom: "10%", right: "7%",
              filter: "blur(80px)",
            }}
          />
        </>
      )}

      {/* Dot grid + grain for organic texture depth */}
      <div className="absolute inset-0 wallpaper-grid" />
      <div className="absolute inset-0 wallpaper-grain" />
    </div>
  );
}
