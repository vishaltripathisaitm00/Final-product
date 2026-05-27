"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";

interface ErrorPageProps {
  code: string;
  title: string;
  description: string;
  accent?: string;
  primaryHref?: string;
  primaryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}

export function AetherErrorPage({
  code,
  title,
  description,
  accent = "var(--primary)",
  primaryHref = "/dashboard",
  primaryLabel = "Return to dashboard",
  secondaryHref,
  secondaryLabel,
}: ErrorPageProps) {
  return (
    <div className="relative flex min-h-svh items-center justify-center px-6 py-12 overflow-hidden">
      {/* Ambient backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse 60% 50% at 50% 50%, color-mix(in oklch, ${accent} 18%, transparent), transparent 70%)`,
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 text-center max-w-md"
      >
        <p className="text-[10px] uppercase tracking-[0.3em] font-mono text-muted-foreground">
          INDRAJĀLA · {code}
        </p>
        <h1
          className="mt-3 text-7xl md:text-8xl font-semibold tracking-tighter optical"
          style={{
            background: `linear-gradient(135deg, var(--foreground), color-mix(in oklch, ${accent} 60%, var(--foreground)))`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          {code}
        </h1>
        <h2 className="mt-2 text-xl font-semibold tracking-tight">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{description}</p>

        <div className="mt-7 flex items-center justify-center gap-2 flex-wrap">
          <Button asChild>
            <Link href={primaryHref}>{primaryLabel}</Link>
          </Button>
          {secondaryHref && secondaryLabel && (
            <Button asChild variant="outline">
              <Link href={secondaryHref}>
                <ArrowLeft className="size-3.5 mr-1.5" />
                {secondaryLabel}
              </Link>
            </Button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
