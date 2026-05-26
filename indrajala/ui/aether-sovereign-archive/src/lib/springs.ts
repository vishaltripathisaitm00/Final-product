// AETHER v4 — Named spring curves. All Motion / Framer Motion transitions
// must use one of these; no ad-hoc durations.
// Spec §2.1.

export const springs = {
  // Snappy — quick micro-interactions (button press, toggle, badge pop)
  snappy:  { type: "spring" as const, stiffness: 400, damping: 30, mass: 0.8 },

  // Smooth — drawers, sidebar expand, content reflow
  smooth:  { type: "spring" as const, stiffness: 260, damping: 28, mass: 1.0 },

  // Gentle — page transitions, large content fades
  gentle:  { type: "spring" as const, stiffness: 180, damping: 24, mass: 1.2 },

  // Bouncy — success states, celebrate moments, modal pop
  bouncy:  { type: "spring" as const, stiffness: 320, damping: 18, mass: 0.7 },

  // Ambient — slow breathing animations, aurora movements
  ambient: { type: "spring" as const, stiffness: 60,  damping: 20, mass: 2.0 },

  // Apple — matches the legacy cubic-bezier(0.16, 1, 0.3, 1) feel
  apple:   { type: "spring" as const, stiffness: 300, damping: 30, mass: 0.9 },
} as const;

export type SpringName = keyof typeof springs;
