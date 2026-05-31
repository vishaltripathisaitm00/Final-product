/**
 * Framer Motion reusable variants and easing presets.
 * Import these instead of writing raw animation objects per component.
 */
import type { Variants, Transition } from "framer-motion";

// ── Easing curves ─────────────────────────────────────────────────────────────

export const EASE_OUT_EXPO  = [0.16, 1, 0.3, 1]    as const;
export const EASE_OUT_BACK  = [0.34, 1.56, 0.64, 1] as const;
export const EASE_IN_OUT    = [0.4, 0, 0.2, 1]      as const;
export const EASE_SPRING    = { type: "spring", stiffness: 300, damping: 28 } as const;
export const EASE_SPRING_SLOW = { type: "spring", stiffness: 180, damping: 22 } as const;

// ── Shared transitions ────────────────────────────────────────────────────────

export const fastTransition: Transition   = { duration: 0.2, ease: EASE_OUT_EXPO };
export const normalTransition: Transition = { duration: 0.35, ease: EASE_OUT_EXPO };
export const slowTransition: Transition   = { duration: 0.6, ease: EASE_OUT_EXPO };

// ── Variant presets ───────────────────────────────────────────────────────────

/** Fade in from below — use on cards, panels, list items */
export const fadeInUp: Variants = {
  hidden:  { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: normalTransition },
  exit:    { opacity: 0, y: -8, transition: fastTransition },
};

/** Fade in only — use on overlays, backdrops */
export const fadeIn: Variants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: normalTransition },
  exit:    { opacity: 0, transition: fastTransition },
};

/** Scale pop — use on modals, popovers */
export const scalePop: Variants = {
  hidden:  { opacity: 0, scale: 0.95 },
  visible: { opacity: 1, scale: 1, transition: { ...EASE_SPRING, duration: 0.3 } },
  exit:    { opacity: 0, scale: 0.97, transition: fastTransition },
};

/** Slide in from right — use on drawers, panels */
export const slideInRight: Variants = {
  hidden:  { opacity: 0, x: 32 },
  visible: { opacity: 1, x: 0, transition: normalTransition },
  exit:    { opacity: 0, x: 32, transition: fastTransition },
};

/** Slide in from left — use on back-navigation */
export const slideInLeft: Variants = {
  hidden:  { opacity: 0, x: -32 },
  visible: { opacity: 1, x: 0, transition: normalTransition },
  exit:    { opacity: 0, x: -32, transition: fastTransition },
};

/** Stagger container — wrap lists so children animate in sequence */
export const staggerContainer: Variants = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
};

/** Child item for stagger — pair with staggerContainer */
export const staggerItem: Variants = {
  hidden:  { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT_EXPO } },
};

/** Collapsed / expanded height — use on accordions */
export const collapseVariants: Variants = {
  open:   { height: "auto", opacity: 1, transition: normalTransition },
  closed: { height: 0,       opacity: 0, transition: fastTransition },
};

// ── Utility helpers ───────────────────────────────────────────────────────────

/** Returns initial/animate/exit props from a Variants object */
export function fromVariant(v: Variants) {
  return { initial: "hidden", animate: "visible", exit: "exit", variants: v };
}
