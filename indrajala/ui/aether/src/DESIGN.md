# 🔱 INDRAJĀLA Aether: Sovereign UI Design System

This document details the persistent design system, tokens, layout layers, motion physics, and architectural guidelines governing the Aether Sovereign interface.

---

## 🎨 1. Spatial Layout System & Dimensionality

The interface adopts a high-fidelity spatial design utilizing four layered depths:

*   **D0 Layer (Ambient Background)**: The deepest surface. Hosts the reactive canvas, dynamic particle grids, and fluid atmospheric light glows.
*   **D1 Layer (Main Workspaces)**: The primary content panels, widgets, and lists. Encased in hairline borders (`1px solid var(--sov-border-hairline)`) over a deep navy backdrop (`var(--sov-d1)`).
*   **D2 Layer (Interactive Cards & Drawers)**: High-emphasis components like active user bubbles, command sidebars, and sliding context panels (`var(--sov-d2)`).
*   **D3 Layer (Overlays & Dialogs)**: Floating modals, keyboard command palettes, and floating action panels. Elevated using `backdrop-filter: blur(32px)` and subtle shadow borders.

---

## 🧬 2. Core Color & Typography System

### Harmonious HSL Tailored Palette
Avoids raw/flat colors in favor of premium, high-chroma, balanced emissive variables:
*   **Sovereign Cyan (`--sov-cyan-500`)**: HSL `182, 100%, 48%` — Enforces healing confirmations, success states, and sentinel pulses.
*   **Sovereign Amber (`--sov-amber-500`)**: HSL `38, 92%, 50%` — Represents actions requiring human intervention, logs, and gateway overrides.
*   **Sovereign Terracotta (`--sov-terracotta-400`)**: HSL `12, 88%, 62%` — Oracle streaming cursor, thinking prompts, and reasoning tracks.
*   **Sovereign Backgrounds (`--sov-d0`, `--sov-d1`, `--sov-d2`, `--sov-d3`)**: High-contrast near-blacks with deep midnight hues.

### Typographic Hierarchy
Leverages 5 curated modern typefaces matching the terminal-meets-dashboard theme:
1.  **Monoscope**: Geometric display font for system kickers, micro metrics, and telemetry indicators.
2.  **Inter**: Neutral sans-serif for general text elements, descriptions, and user prompts.
3.  **SUSE Mono**: Heavy numeric monospace font for logs, timestamps, and node status chips.
4.  **Geist Mono**: High-legibility monospaced typeface for policy pre/code views.
5.  **Atkinson Hyperlegible Mono**: Specialized terminal font ensuring absolute clarity on interactive shells.

---

## 🎢 3. Motion Curves & Animations

All transitions, switches, and expansions follow uniform spring parameters for premium tactile response:

*   **Spring Physics Config**: `{ stiffness: 280, damping: 30 }`
*   **Hover Actions**: Sub-150ms ease-in-out transforms for button clicks and ring widgets.
*   **Success Flash**: `.sov-success-flash` injects a 500ms green keyframe glow upon action approvals.

---

## ♿ 4. Accessibility & Focus Rings

Aether strictly adheres to WCAG AA guidelines:
*   **Focus Ring Indicator**: `.sovereign-shell :focus-visible` enforces a `2px solid var(--sov-cyan-500)` outline with `outline-offset: 2px` to prevent invisible navigation.
*   **Aria Live Regions**: Streams, logs, and notifications use `aria-live="polite"` or `aria-live="assertive"` dynamically.
*   **Reduced Motion**: Respects `prefers-reduced-motion: reduce` by zeroing transition speeds.
