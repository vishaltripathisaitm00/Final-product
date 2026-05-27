"use client";

/* Apple-style hero panel for the sign-in screen.
   A breathing Sigil at the centre, layered glass reflections, drifting
   gradient stars, and a typographic mission statement. */

import * as React from "react";
import { motion } from "framer-motion";
import { Logo } from "@/components/logo";
import { springs } from "@/lib/apple-motion";

export function SignInHero() {
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
      {/* Layered radial wash — top + bottom */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 90% 60% at 30% 20%, color-mix(in oklch, var(--apple-blue) 38%, transparent), transparent 60%), " +
            "radial-gradient(ellipse 80% 50% at 70% 90%, color-mix(in oklch, var(--apple-purple) 30%, transparent), transparent 60%), " +
            "linear-gradient(155deg, color-mix(in oklch, var(--apple-indigo) 12%, var(--background)) 0%, var(--background) 60%, color-mix(in oklch, var(--apple-blue) 10%, var(--background)) 100%)",
        }}
      />

      {/* Slow conic light source */}
      <motion.div
        aria-hidden
        className="absolute inset-[-20%] opacity-25"
        style={{
          background:
            "conic-gradient(from 90deg at 50% 50%, color-mix(in oklch, var(--apple-blue) 25%, transparent), color-mix(in oklch, var(--apple-purple) 22%, transparent), color-mix(in oklch, var(--apple-indigo) 18%, transparent), color-mix(in oklch, var(--apple-blue) 25%, transparent))",
          filter: "blur(70px)",
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 90, repeat: Infinity, ease: "linear" }}
      />

      {/* Drifting star field */}
      <Starfield count={48} />

      {/* Glass platter — the Sigil sits on it */}
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ ...springs.smooth, delay: 0.1 }}
        className="relative flex flex-col items-center"
      >
        {/* Aura behind the sigil */}
        <motion.div
          aria-hidden
          className="absolute -z-10 rounded-full"
          style={{
            width: 360,
            height: 360,
            background:
              "radial-gradient(circle, color-mix(in oklch, var(--apple-blue) 45%, transparent), transparent 60%)",
            filter: "blur(50px)",
          }}
          animate={{ scale: [1, 1.12, 1], opacity: [0.5, 0.9, 0.5] }}
          transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        />

        {/* Breathing Sigil */}
        <motion.div
          animate={{ scale: [1, 1.04, 1] }}
          transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
        >
          <Logo size={180} />
        </motion.div>

        {/* Brand mark below */}
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.35 }}
          className="mt-10 text-[clamp(36px,4.2vw,56px)] font-semibold tracking-[0.18em] optical text-center"
          style={{ color: "var(--label)" }}
        >
          INDRAJ<span className="font-normal">Ā</span>LA
        </motion.h1>

        {/* Tagline */}
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.5 }}
          className="mt-3 max-w-md text-center text-sm leading-relaxed px-6"
          style={{ color: "var(--secondary-label)" }}
        >
          The autonomous nervous system for cloud-native operations.
          <br className="hidden sm:inline" />
          One sovereign command center · zero post-incident manuals.
        </motion.p>

        {/* Trust strip */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.65 }}
          className="mt-10 grid grid-cols-3 gap-6 text-center"
        >
          {[
            { num: "47", label: "Platforms supported" },
            { num: "L4", label: "Autonomy tier" },
            { num: "<3s", label: "Median MTTR" },
          ].map((s) => (
            <div key={s.label} className="flex flex-col items-center">
              <span
                className="text-2xl font-semibold tabular-nums tracking-tight"
                style={{ color: "var(--label)" }}
              >
                {s.num}
              </span>
              <span
                className="mt-1 text-[10px] uppercase tracking-[0.22em] font-mono"
                style={{ color: "var(--tertiary-label)" }}
              >
                {s.label}
              </span>
            </div>
          ))}
        </motion.div>
      </motion.div>

      {/* Horizontal glass-reflection sheen */}
      <div
        aria-hidden
        className="absolute inset-x-12 top-1/2 -translate-y-1/2 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklch, var(--label) 28%, transparent), transparent)",
          opacity: 0.5,
        }}
      />
    </div>
  );
}

function Starfield({ count }: { count: number }) {
  const stars = React.useMemo(() => {
    let seed = 17;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      x: rng() * 100,
      y: rng() * 100,
      size: 0.7 + rng() * 1.6,
      delay: rng() * 5,
      duration: 3 + rng() * 4,
    }));
  }, [count]);

  return (
    <div className="absolute inset-0 pointer-events-none">
      {stars.map((s) => (
        <motion.span
          key={s.id}
          aria-hidden
          className="absolute rounded-full"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            background: "var(--label)",
          }}
          animate={{ opacity: [0.1, 0.85, 0.1] }}
          transition={{
            duration: s.duration,
            delay: s.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}
    </div>
  );
}
