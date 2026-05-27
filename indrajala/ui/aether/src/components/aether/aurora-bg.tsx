"use client";

/* AURORA BACKGROUND — fluid living wallpaper.
   Drifting gradient orbs + grid mesh + film grain. Vivid enough to be
   visible, restrained enough to never fight content. Theme-aware. */

import * as React from "react";
import { motion } from "framer-motion";

interface Orb {
  size: number;
  color: string;
  initial: { x: string; y: string };
  drift: { x: string[]; y: string[] };
  duration: number;
  delay: number;
  blendMode?: React.CSSProperties["mixBlendMode"];
}

const ORBS: Orb[] = [
  {
    size: 760,
    color: "color-mix(in oklch, var(--primary) 55%, transparent)",
    initial: { x: "-20%", y: "-15%" },
    drift:   { x: ["-20%", "8%", "-10%", "-20%"], y: ["-15%", "20%", "0%", "-15%"] },
    duration: 34,
    delay: 0,
  },
  {
    size: 680,
    color: "color-mix(in oklch, var(--info) 50%, transparent)",
    initial: { x: "75%", y: "15%" },
    drift:   { x: ["75%", "45%", "85%", "75%"], y: ["15%", "60%", "5%", "15%"] },
    duration: 42,
    delay: 3,
  },
  {
    size: 600,
    color: "color-mix(in oklch, var(--chart-4) 45%, transparent)",
    initial: { x: "30%", y: "75%" },
    drift:   { x: ["30%", "60%", "10%", "30%"], y: ["75%", "40%", "85%", "75%"] },
    duration: 50,
    delay: 7,
  },
  {
    size: 640,
    color: "color-mix(in oklch, var(--chart-5) 40%, transparent)",
    initial: { x: "85%", y: "78%" },
    drift:   { x: ["85%", "55%", "75%", "85%"], y: ["78%", "55%", "90%", "78%"] },
    duration: 58,
    delay: 11,
  },
  {
    size: 520,
    color: "color-mix(in oklch, var(--success) 35%, transparent)",
    initial: { x: "10%", y: "45%" },
    drift:   { x: ["10%", "35%", "0%", "10%"], y: ["45%", "60%", "30%", "45%"] },
    duration: 64,
    delay: 15,
  },
];

export function AuroraBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Base radial wash so orbs blend over a settled tone */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% -10%, color-mix(in oklch, var(--primary) 14%, transparent), transparent 60%)",
        }}
      />

      {/* Conic wash slowly rotating (gives the canvas a "living sky" feel) */}
      <motion.div
        className="absolute inset-[-25%] opacity-[0.18]"
        style={{
          background:
            "conic-gradient(from 0deg at 50% 50%, color-mix(in oklch, var(--primary) 30%, transparent), color-mix(in oklch, var(--info) 25%, transparent), color-mix(in oklch, var(--chart-4) 20%, transparent), color-mix(in oklch, var(--primary) 30%, transparent))",
          filter: "blur(60px)",
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 120, repeat: Infinity, ease: "linear" }}
      />

      {ORBS.map((o, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{
            width: o.size,
            height: o.size,
            background: `radial-gradient(circle at 30% 30%, ${o.color}, transparent 65%)`,
            filter: "blur(70px)",
            mixBlendMode: o.blendMode ?? "screen",
            willChange: "transform",
            x: o.initial.x,
            y: o.initial.y,
          }}
          animate={{
            x: o.drift.x,
            y: o.drift.y,
            scale: [1, 1.15, 0.95, 1],
          }}
          transition={{
            duration: o.duration,
            delay: o.delay,
            repeat: Infinity,
            ease: "easeInOut",
            times: [0, 0.33, 0.66, 1],
          }}
        />
      ))}

      {/* Subtle dot-grid mesh — gives premium tech vibe over the orbs */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--foreground) 1px, transparent 0)",
          backgroundSize: "32px 32px",
          maskImage:
            "radial-gradient(ellipse 80% 70% at 50% 50%, black 30%, transparent 80%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 70% at 50% 50%, black 30%, transparent 80%)",
        }}
      />

      {/* Film grain */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        }}
      />

      {/* Light-mode adjustment so orbs don't wash out the background */}
      <style>{`
        :root:not(.dark) .aurora-veil { opacity: 0.45; }
      `}</style>
    </div>
  );
}
