"use client";

/* PageTransition — soft cross-fade between routes.
   Wraps page content; keyed on pathname so it re-runs on navigation. */

import * as React from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { springs } from "@/lib/apple-motion";

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pathname}
        initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: -2, filter: "blur(2px)" }}
        transition={{ ...springs.smooth, duration: 0.28 }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
