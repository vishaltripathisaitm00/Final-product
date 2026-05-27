"use client";

/* PageTransition — sub-150ms cross-fade between routes.
   Tuned to feel instant: 120ms enter, no exit animation (immediately swap
   to the next page so the user perceives no waiting). */

import * as React from "react";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12, ease: [0.32, 0.72, 0, 1] }}
    >
      {children}
    </motion.div>
  );
}
