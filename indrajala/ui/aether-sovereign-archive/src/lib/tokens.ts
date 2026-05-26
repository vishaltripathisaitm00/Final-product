// Design token accessors — read CSS custom properties at runtime.
// All --sov-* tokens are defined in styles/sovereign.css.

const get = (name: string) =>
  typeof window !== "undefined"
    ? getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    : "";

export const tokens = {
  // Depths
  d0: () => get("--sov-d0"),
  d1: () => get("--sov-d1"),
  d2: () => get("--sov-d2"),
  d3: () => get("--sov-d3"),

  // Accents
  cyan400: () => get("--sov-cyan-400"),
  cyan500: () => get("--sov-cyan-500"),
  cyan600: () => get("--sov-cyan-600"),
  amber400: () => get("--sov-amber-400"),
  amber500: () => get("--sov-amber-500"),
  terra400: () => get("--sov-terra-400"),
  terra500: () => get("--sov-terra-500"),

  // Semantic
  success: () => get("--sov-success"),
  error: () => get("--sov-error"),
  info: () => get("--sov-info"),

  // Text
  textPrimary:   () => get("--sov-text-primary"),
  textSecondary: () => get("--sov-text-secondary"),
  textMuted:     () => get("--sov-text-muted"),
  textInverse:   () => get("--sov-text-inverse"),

  // Fonts
  fontDisplay:  () => get("--font-sovereign-display"),
  fontHeading:  () => get("--font-sovereign-heading"),
  fontBody:     () => get("--font-sovereign-body"),
  fontData:     () => get("--font-sovereign-data"),
  fontCode:     () => get("--font-sovereign-code"),
  fontTerminal: () => get("--font-sovereign-terminal"),

  // Radii
  radius:      "2px",
  radiusModal: "4px",
  radiusBadge: "9999px",

  // Spacing grid (4px)
  space: (n: 0|1|2|3|4|5|6|8|10|12|16|20|24) => `${n * 4}px`,
} as const;
