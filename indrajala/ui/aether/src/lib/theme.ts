/**
 * INDRAJĀLA HoloNova Design Token Manifest  (src/lib/theme.ts)
 *
 * Canonical TypeScript source for every design token used by the Aether UI.
 * The actual CSS custom-properties live in src/styles/index.css — this file
 * provides typed JS constants so component code can reference tokens without
 * magic strings and tools like Storybook / unit tests can consume them.
 *
 * Sourced from gui-new.md §14 requirements and the HoloNova token spec.
 */

// ─── Core palette ─────────────────────────────────────────────────────────────

export const HOLO = {
  cyan:    "#00f5ff",
  amber:   "#ff9500",
  bg:      "#0a0e17",
  surface: "#141b2d",
  border:  "rgba(77,196,255,0.18)",
} as const;

// ─── Semantic colour tokens (mirror CSS vars) ──────────────────────────────────

export const COLOR = {
  accentPrimary: "var(--accent-primary)",
  accentSky:     "var(--accent-sky)",
  accentRose:    "var(--accent-rose)",
  statusOk:      "var(--status-ok)",
  statusWarn:    "var(--status-warn)",
  statusError:   "var(--status-error)",
  statusInfo:    "var(--status-info)",
  mint:          "var(--mint)",
  amber:         "var(--holo-amber)",
} as const;

// ─── Typography tokens ────────────────────────────────────────────────────────

export const FONT = {
  mono:    "var(--font-mono, 'JetBrains Mono', monospace)",
  sans:    "var(--font-sans, 'Inter', sans-serif)",
  display: "var(--font-display, 'Outfit', sans-serif)",
} as const;

// ─── Spacing scale (4-pt grid) ────────────────────────────────────────────────

export const SPACE = {
  xs:  "4px",
  sm:  "8px",
  md:  "16px",
  lg:  "24px",
  xl:  "32px",
  "2xl": "48px",
  "3xl": "64px",
} as const;

// ─── Border radius ────────────────────────────────────────────────────────────

export const RADIUS = {
  sm:  "8px",
  md:  "12px",
  lg:  "16px",
  xl:  "20px",
  "2xl": "24px",
  pill: "9999px",
} as const;

// ─── Shadow / glow presets ────────────────────────────────────────────────────

export const SHADOW = {
  glow:    "0 0 20px rgba(0,245,255,0.25)",
  glowAmber: "0 0 20px rgba(255,149,0,0.25)",
  glowRose:  "0 0 20px rgba(244,63,94,0.25)",
  lift1:   "0 1px 8px rgba(0,0,0,0.4)",
  lift2:   "0 4px 24px rgba(0,0,0,0.55)",
  lift3:   "0 8px 48px rgba(0,0,0,0.70)",
} as const;

// ─── Animation easing ─────────────────────────────────────────────────────────

export const EASE = {
  out:   [0.16, 1, 0.3, 1] as const,
  in:    [0.4, 0, 1, 1]    as const,
  inOut: [0.4, 0, 0.2, 1]  as const,
  spring: { type: "spring" as const, stiffness: 300, damping: 28 },
} as const;

// ─── Z-index stack ────────────────────────────────────────────────────────────

export const Z = {
  base:    0,
  card:    10,
  topbar:  40,
  drawer:  50,
  modal:   60,
  palette: 999,
  toast:   1000,
} as const;
