/**
 * Design token constants — mirrors the CSS custom properties in globals.css.
 * Use these in framer-motion / canvas / SVG code where CSS vars can't be read.
 */

export const COLOR = {
  primary:     "#0071E3",
  success:     "#34C759",
  warning:     "#FF9500",
  destructive: "#FF3B30",
  info:        "#0071E3",
  secondary:   "#A2845D",

  /** Dark-mode variants */
  dark: {
    primary:     "#0A84FF",
    success:     "#30D158",
    warning:     "#FF9F0A",
    destructive: "#FF453A",
    info:        "#0A84FF",
  },
} as const;

export const SPACE = {
  0:  0,
  1:  4,
  2:  8,
  3:  12,
  4:  16,
  5:  20,
  6:  24,
  8:  32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
  20: 80,
  24: 96,
  32: 128,
} as const;

export const RADIUS = {
  sm:  8,
  md:  10,
  lg:  16,
  xl:  20,
  full: 9999,
} as const;

export const Z = {
  content:    0,
  card:       10,
  sticky:     50,
  dropdown:   100,
  popover:    120,
  float:      150,
  overlay:    200,
  drawer:     220,
  sidebar:    250,
  modal:      300,
  toast:      350,
  spotlight:  380,
  max:        399,
} as const;

export const FONT_SIZE = {
  micro:   "0.6875rem",
  caption: "0.75rem",
  sm:      "0.875rem",
  base:    "1rem",
  lg:      "1.125rem",
  xl:      "1.25rem",
  "2xl":   "1.5rem",
  "3xl":   "1.875rem",
  "4xl":   "2.25rem",
} as const;

/** Duration presets (ms) — keep in sync with motion.ts easings */
export const DURATION = {
  instant: 100,
  fast:    200,
  normal:  300,
  slow:    500,
  glacial: 1000,
} as const;
