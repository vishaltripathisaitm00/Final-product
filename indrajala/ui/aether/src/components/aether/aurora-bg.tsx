"use client";

/* AURORA BACKGROUND — Apple-fluid living wallpaper.
   Soft gradient orbs that drift, scale, and blend through the page background,
   theme-aware (cyan/indigo in dark, peach/lavender in light), GPU-accelerated,
   and fully behind all content (z-0, pointer-events:none). */

import * as React from "react";
import { motion } from "framer-motion";

interface Orb {
  size: number;
  color: string;
  initial: { x: string; y: string };
  drift: { x: string[]; y: string[] };
  duration: number;
  delay: number;
}

const ORBS: Orb[] = [
  {
    size: 620,
    color: "color-mix(in oklch, var(--primary) 30%, transparent)",
    initial: { x: "-20%", y: "-10%" },
    drift:   { x: ["-20%", "10%", "-10%", "-20%"], y: ["-10%", "20%", "0%", "-10%"] },
    duration: 38,
    delay: 0,
  },
  {
    size: 560,
    color: "color-mix(in oklch, var(--info) 28%, transparent)",
    initial: { x: "70%", y: "20%" },
    drift:   { x: ["70%", "40%", "80%", "70%"], y: ["20%", "60%", "10%", "20%"] },
    duration: 44,
    delay: 4,
  },
  {
    size: 480,
    color: "color-mix(in oklch, var(--chart-4) 22%, transparent)",
    initial: { x: "30%", y: "70%" },
    drift:   { x: ["30%", "60%", "10%", "30%"], y: ["70%", "40%", "80%", "70%"] },
    duration: 52,
    delay: 8,
  },
  {
    size: 540,
    color: "color-mix(in oklch, var(--success) 18%, transparent)",
    initial: { x: "85%", y: "75%" },
    drift:   { x: ["85%", "55%", "75%", "85%"], y: ["75%", "55%", "85%", "75%"] },
    duration: 60,
    delay: 12,
  },
];

export function AuroraBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Base wash so orbs blend over a settled tone */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 50% at 50% -10%, color-mix(in oklch, var(--primary) 8%, transparent), transparent 60%)",
        }}
      />
      {ORBS.map((o, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{
            width: o.size,
            height: o.size,
            background: `radial-gradient(circle at 30% 30%, ${o.color}, transparent 65%)`,
            filter: "blur(60px)",
            mixBlendMode: "screen",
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
      {/* Grain layer for premium texture */}
      <div
        className="absolute inset-0 opacity-[0.025] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        }}
      />
    </div>
  );
}
