import { useEffect, useState } from "react";

// Spring presets matching spec §2.5
export const springs = {
  default: { type: "spring" as const, stiffness: 300, damping: 30 },
  snap:    { type: "spring" as const, stiffness: 500, damping: 40 },
  bounce:  { type: "spring" as const, stiffness: 500, damping: 15 },
  slow:    { type: "spring" as const, stiffness: 180, damping: 28 },
} as const;

// Duration tokens in ms
export const duration = {
  instant: 75,
  fast:    150,
  normal:  250,
  slow:    400,
} as const;

// Easing functions
export const ease = {
  default: [0.4, 0, 0.2, 1] as const,
  spring:  [0.34, 1.56, 0.64, 1] as const,
  out:     [0, 0, 0.2, 1] as const,
  in:      [0.4, 0, 1, 1] as const,
} as const;

// AnimatePresence mode variants
export const modeVariants = {
  initial: { opacity: 0, scale: 0.992, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1,     filter: "blur(0px)" },
  exit:    { opacity: 0, scale: 0.992, filter: "blur(4px)" },
};

export const slideFromRight = {
  initial: { opacity: 0, x: 40  },
  animate: { opacity: 1, x: 0   },
  exit:    { opacity: 0, x: 40  },
};

export const slideFromBottom = {
  initial: { opacity: 0, y: 24  },
  animate: { opacity: 1, y: 0   },
  exit:    { opacity: 0, y: 24  },
};

// Hook — respects prefers-reduced-motion
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}
