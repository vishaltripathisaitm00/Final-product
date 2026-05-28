"use client";

/* STITCH-GRADE FLUID WALLPAPER
   6 vivid organic blobs (coral · sky · violet · mint · amber · rose) drift
   on compositor-only keyframes — zero JS frames, no layout thrash.
   Light: watercolour mesh of saturated pastels on warm white canvas.
   Dark:  electric neon aurora on deep midnight — OLED-optimised. */

import * as React from "react";

export function AuroraBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Base canvas — layered radial + linear gradient mesh */}
      <div className="absolute inset-0 wallpaper-base" />

      {/* === BLOB LAYER — each blob is a large blurred orb === */}

      {/* 1. Coral / pink — top-left anchor */}
      <div className="absolute wallpaper-blob-coral wallpaper-drift-a" />

      {/* 2. Sky / cyan — top-right anchor */}
      <div className="absolute wallpaper-blob-sky wallpaper-drift-b" />

      {/* 3. Violet / purple — centre-left */}
      <div className="absolute wallpaper-blob-violet wallpaper-drift-c" />

      {/* 4. Mint / teal — bottom-right */}
      <div className="absolute wallpaper-blob-mint wallpaper-drift-d" />

      {/* 5. Amber / warm — bottom-left */}
      <div className="absolute wallpaper-blob-amber wallpaper-drift-e" />

      {/* 6. Rose / magenta — centre-right accent */}
      <div className="absolute wallpaper-blob-rose wallpaper-drift-f" />

      {/* Luminous centrepoint highlight */}
      <div className="absolute wallpaper-highlight wallpaper-drift-c" />

      {/* Horizontal glass sheen line */}
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px wallpaper-sheen" />

      {/* Dot grid — masked to centre for depth */}
      <div className="absolute inset-0 wallpaper-grid" />

      {/* Film grain for organic texture */}
      <div className="absolute inset-0 wallpaper-grain" />
    </div>
  );
}
