"use client";

/* Per-route error boundary for the (dashboard) segment.
   Catches any runtime error inside dashboard pages and offers recovery
   without unmounting the layout (sidebar + header stay visible). */

import * as React from "react";
import { motion } from "framer-motion";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Log once to help diagnose in console without breaking the surface
  React.useEffect(() => {
    // eslint-disable-next-line no-console
    console.error("[dashboard error]", error);
  }, [error]);

  return (
    <div className="px-4 lg:px-6 py-12">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
        className="max-w-lg mx-auto rounded-2xl border bg-card/60 backdrop-blur-md p-7 text-center space-y-4 shadow-lg"
      >
        <div
          className="mx-auto size-14 rounded-2xl flex items-center justify-center"
          style={{
            background: "color-mix(in oklch, var(--apple-orange) 18%, transparent)",
            color: "var(--apple-orange)",
            boxShadow: "inset 0 0 0 0.5px color-mix(in oklch, var(--apple-orange) 35%, transparent)",
          }}
        >
          <AlertTriangle className="size-6" />
        </div>

        <div>
          <h2 className="type-title-1 optical" style={{ color: "var(--label)" }}>
            This panel hit a snag
          </h2>
          <p className="type-callout mt-1.5" style={{ color: "var(--secondary-label)" }}>
            {error?.message ?? "An unexpected error occurred"}.
            <br />
            We&apos;ve logged it. You can retry without leaving the page.
          </p>
          {error?.digest && (
            <p
              className="mt-2 font-mono text-[10px] uppercase tracking-wider"
              style={{ color: "var(--quaternary-label)" }}
            >
              digest · {error.digest}
            </p>
          )}
        </div>

        <div className="flex items-center justify-center gap-2 flex-wrap">
          <Button onClick={reset} className="press">
            <RefreshCw className="size-3.5" />
            <span className="ml-1.5">Retry this panel</span>
          </Button>
          <Button variant="outline" asChild className="press">
            <Link href="/dashboard">
              <Home className="size-3.5" />
              <span className="ml-1.5">Back to dashboard</span>
            </Link>
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
