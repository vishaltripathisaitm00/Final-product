/* Apple-style spring + easing presets for framer-motion.
   Five named presets cover ~95% of native iOS/macOS interactions.
   Pair each with the matching CSS var when you need the same curve in pure CSS. */

import type { Transition } from "framer-motion";

export const springs = {
  /** Sharp response — buttons, taps, immediate feedback */
  interactive: { type: "spring", stiffness: 380, damping: 28, mass: 0.7 } as Transition,
  /** Snappy navigation — sidebar collapse, tab switch */
  responsive:  { type: "spring", stiffness: 300, damping: 30, mass: 1.0 } as Transition,
  /** Smooth content motion — modal open, page transition */
  smooth:      { type: "spring", stiffness: 220, damping: 32, mass: 1.2 } as Transition,
  /** Quick precise lift — hover states, micro-reveals */
  snappy:      { type: "spring", stiffness: 500, damping: 40, mass: 0.5 } as Transition,
  /** Playful with overshoot — celebrations, sheet present */
  bouncy:      { type: "spring", stiffness: 260, damping: 18, mass: 1.0 } as Transition,
} as const;

/** Standard Apple easing curves as motion-compatible tuples. */
export const easings = {
  interactive: [0.25, 0.1, 0.25, 1] as const,
  responsive:  [0.2, 0, 0.2, 1] as const,
  smooth:      [0.32, 0.72, 0, 1] as const,
  snappy:      [0.3, 0, 0.1, 1] as const,
  bouncy:      [0.34, 1.56, 0.64, 1] as const,
  emphasized:  [0.2, 0, 0, 1] as const,
} as const;

/** Standard durations matching the CSS tokens (ms). */
export const durations = {
  quick:  140,
  base:   260,
  soft:   380,
  spring: 480,
} as const;

/** Common press-feedback whileTap config. */
export const tapPress = { scale: 0.97 } as const;

/** Common hover-lift whileHover config. */
export const hoverLift = { y: -1 } as const;
