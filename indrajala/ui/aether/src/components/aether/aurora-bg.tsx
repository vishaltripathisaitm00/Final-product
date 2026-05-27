"use client";

/* FLUID WALLPAPER — soft glass-style backdrop, theme-aware.
   Apple-fluid feel: large soft gradient blobs, glass reflection, subtle drift.
   Light mode: tinted sky-blue canvas (never harsh white).
   Dark mode: deep cobalt → midnight with a luminous reflection. */

import * as React from "react";
import { motion } from "framer-motion";

export function AuroraBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Base ambient tone — gives BOTH themes a tinted canvas. */}
      <div className="absolute inset-0 wallpaper-base" />

      {/* Primary blob — top-left, drifts in a wide ellipse */}
      <motion.div
        className="absolute rounded-full wallpaper-blob-primary"
        style={{ left: "-15%", top: "-20%", width: "78vw", height: "78vw" }}
        animate={{
          x: ["0%", "8%", "-4%", "0%"],
          y: ["0%", "5%", "-3%", "0%"],
          scale: [1, 1.05, 0.98, 1],
        }}
        transition={{ duration: 48, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Secondary blob — bottom-right counter-drift */}
      <motion.div
        className="absolute rounded-full wallpaper-blob-secondary"
        style={{ right: "-20%", bottom: "-25%", width: "82vw", height: "82vw" }}
        animate={{
          x: ["0%", "-6%", "3%", "0%"],
          y: ["0%", "-4%", "2%", "0%"],
          scale: [1, 1.08, 0.96, 1],
        }}
        transition={{ duration: 56, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Accent highlight — small bright kernel that wanders */}
      <motion.div
        className="absolute rounded-full wallpaper-highlight"
        style={{ left: "40%", top: "20%", width: "32vw", height: "32vw" }}
        animate={{
          x: ["0%", "15%", "-10%", "0%"],
          y: ["0%", "20%", "10%", "0%"],
        }}
        transition={{ duration: 38, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Glass reflection line — Apple-style horizontal sheen */}
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px wallpaper-sheen" />

      {/* Soft dot grid (very subtle) */}
      <div
        className="absolute inset-0 wallpaper-grid"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--foreground) 1px, transparent 0)",
          backgroundSize: "44px 44px",
        }}
      />

      {/* Film grain for premium texture */}
      <div
        className="absolute inset-0 wallpaper-grain"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        }}
      />
    </div>
  );
}
