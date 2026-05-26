/**
 * oracle-theme.ts — Google Gemini-inspired styling tokens for the Oracle chat.
 * Adapts beautifully to dark and light modes based on the active `data-theme` attribute.
 */

import { useEffect } from "react";

const STYLE_ID = "oracle-gemini-tokens";

const CSS_RULES = `
/* Light Mode Tokens */
[data-theme='light'] .oracle-holo {
  --oracle-bg: #ffffff;
  --oracle-surface: #f0f4f9;
  --oracle-surface-alt: #e3e8ef;
  --oracle-new-chat-bg: #dde3ea;
  --oracle-text: #1f1f1f;
  --oracle-text-dim: #5f6368;
  --oracle-cyan: #1a73e8;
  --oracle-cyan-dim: #1557b0;
  --oracle-amber: #e06000;
  --oracle-red: #d93025;
  --oracle-green: #137333;
  --oracle-border: rgba(0, 0, 0, 0.08);
  --oracle-border-accent: rgba(26, 115, 232, 0.2);
  --oracle-shadow: 0 4px 16px rgba(0, 0, 0, 0.04);
  --oracle-composer-shadow: 0 1px 6px rgba(32, 33, 36, 0.2);
  --oracle-accent-gradient: linear-gradient(135deg, #1a73e8 0%, #a142f4 50%, #ea4335 100%);
  --oracle-font-mono: 'JetBrains Mono', 'Fira Code', monospace;
}

/* Dark Mode Tokens */
[data-theme='dark'] .oracle-holo {
  --oracle-bg: #131314;
  --oracle-surface: #1e1e20;
  --oracle-surface-alt: #2c2d30;
  --oracle-new-chat-bg: #2b2c2f;
  --oracle-text: #e3e3e3;
  --oracle-text-dim: #9e9e9e;
  --oracle-cyan: #a8c7fa;
  --oracle-cyan-dim: #7cacf8;
  --oracle-amber: #ffb03a;
  --oracle-red: #f28b82;
  --oracle-green: #81c995;
  --oracle-border: rgba(255, 255, 255, 0.08);
  --oracle-border-accent: rgba(168, 199, 250, 0.2);
  --oracle-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  --oracle-composer-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
  --oracle-accent-gradient: linear-gradient(135deg, #7cacf8 0%, #d3bbff 50%, #f28b82 100%);
  --oracle-font-mono: 'JetBrains Mono', 'Fira Code', monospace;
}

/* Main Container Styles */
.oracle-holo {
  background-color: var(--oracle-bg) !important;
  color: var(--oracle-text) !important;
  font-family: 'Outfit', 'Inter', -apple-system, sans-serif;
  transition: background-color 300ms ease, color 300ms ease;
}

.oracle-sidebar {
  color: var(--oracle-text) !important;
}

/* Gemini Sparkle Gradient Text */
.oracle-gemini-gradient {
  background: var(--oracle-accent-gradient);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

/* Pulse animation for the glowing AI sparkles */
.oracle-sparkle-pulse {
  animation: oracleSparkle 4s ease-in-out infinite;
}
@keyframes oracleSparkle {
  0%, 100% { filter: drop-shadow(0 0 2px rgba(124, 172, 248, 0.2)); opacity: 0.95; }
  50% { filter: drop-shadow(0 0 8px rgba(211, 187, 255, 0.5)); opacity: 1; }
}

/* Premium Sidebar transition */
.oracle-sidebar-transition {
  transition: width 350ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 300ms ease, border-color 300ms ease;
}
`;

let injected = false;

function injectOracleTokens(): void {
  if (injected || typeof document === "undefined") return;
  const existing = document.getElementById(STYLE_ID);
  if (existing) { injected = true; return; }

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS_RULES;
  document.head.appendChild(style);
  injected = true;
}

function removeOracleTokens(): void {
  if (typeof document === "undefined") return;
  const el = document.getElementById(STYLE_ID);
  if (el) el.remove();
  injected = false;
}

export function useOracleTheme(): void {
  useEffect(() => {
    injectOracleTokens();
    return () => {};
  }, []);
}

export function cleanupOracleTheme(): void {
  removeOracleTokens();
}
