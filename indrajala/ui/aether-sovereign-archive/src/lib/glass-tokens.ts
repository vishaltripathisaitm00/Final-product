/**
 * INDRAJĀLA — AETHER
 * Liquid Glass Design Tokens (spec §4 & §6.1)
 */
export const glassTokens = {
  bg: "var(--glass-bg, rgba(10, 14, 23, 0.55))",
  bgHover: "var(--glass-bg-hover, rgba(10, 14, 23, 0.70))",
  border: "var(--glass-border, rgba(6, 182, 212, 0.18))",
  borderFocus: "var(--glass-border-focus, rgba(6, 182, 212, 0.50))",
  borderError: "var(--glass-border-error, rgba(248, 113, 113, 0.50))",
  blur: "var(--glass-blur, blur(24px) saturate(180%))",
  shadow: "var(--glass-shadow, 0 8px 32px rgba(0, 0, 0, 0.4))",
  shadowGlow: "var(--glass-shadow-glow, 0 0 40px rgba(6, 182, 212, 0.3))",
  innerGlow: "var(--glass-inner-glow, inset 0 1px 0 rgba(255, 255, 255, 0.06))",
  highlight: "var(--glass-highlight, linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 40%, rgba(255,255,255,0) 60%))",
  inputBg: "var(--glass-input-bg, rgba(255, 255, 255, 0.04))",
  inputBgFocus: "var(--glass-input-bg-focus, rgba(255, 255, 255, 0.08))",
} as const;
