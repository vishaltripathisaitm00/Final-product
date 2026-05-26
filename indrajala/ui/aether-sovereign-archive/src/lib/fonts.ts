// Font loading strategy — preload critical fonts, load others async.
// Call initFonts() once in main.tsx after CSS is parsed.

export const FONT_FAMILIES = {
  display:  "Monoscope, Space Grotesk, system-ui, sans-serif",
  heading:  "Inter, system-ui, sans-serif",
  body:     "Inter, system-ui, sans-serif",
  data:     "SUSE Mono, JetBrains Mono, ui-monospace, monospace",
  code:     "Geist Mono, JetBrains Mono, ui-monospace, monospace",
  terminal: "Atkinson Hyperlegible Mono, JetBrains Mono, ui-monospace, monospace",
} as const;

export function initFonts(): void {
  if (typeof document === "undefined") return;
  // Preload Inter (heading/body) — already in Google Fonts URL in sovereign.css
  // Geist Mono is loaded via the geist npm package CSS
  // All other fonts load via sovereign.css @import
}
