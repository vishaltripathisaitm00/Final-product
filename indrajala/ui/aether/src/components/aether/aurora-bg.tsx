"use client";

/* FLUID WALLPAPER — pure CSS animations (no JS), theme-aware.
   GPU-only keyframes so the background never costs JS frames. */

import * as React from "react";

export function AuroraBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden wallpaper-root"
      style={{ contain: "strict" }}
    >
      <div className="absolute inset-0 wallpaper-base" />
      <div className="absolute wallpaper-blob-primary wallpaper-drift-1" />
      <div className="absolute wallpaper-blob-secondary wallpaper-drift-2" />
      <div className="absolute wallpaper-highlight wallpaper-drift-3" />
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px wallpaper-sheen" />
      <div className="absolute inset-0 wallpaper-grid" />
      <div className="absolute inset-0 wallpaper-grain" />
    </div>
  );
}
