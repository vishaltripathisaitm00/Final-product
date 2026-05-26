import { useState } from "react";
import { motion } from "framer-motion";
import { GlassCard } from "./GlassCard";
import { AnimatedLogo } from "./AnimatedLogo";
import { ParticleBackground } from "./ParticleBackground";
import { ParticleBackground2D } from "./ParticleBackground2D";
import { LoginForm } from "./LoginForm";
import { StaggeredEntrance } from "./StaggeredEntrance";
import { isWebGLAvailable } from "./ParticleBackground";

export function AuthChamber() {
  const [shake, setShake] = useState(false);
  const [successGlow, setSuccessGlow] = useState(false);
  const [webglSupported] = useState(() => isWebGLAvailable());

  const triggerCardShake = () => {
    setShake(true);
    // Vibrate device if API is supported
    if (navigator.vibrate) navigator.vibrate(100);
    // Reset shake coordinate trigger after animation frame finishes
    setTimeout(() => setShake(false), 500);
  };

  const triggerSuccessGlow = () => {
    setSuccessGlow(true);
  };

  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#06090f] flex items-center justify-center font-sans">
      
      {/* ── Dynamic Particle Layer (3D WebGL or Canvas 2D Fallback) ──────── */}
      {webglSupported ? <ParticleBackground /> : <ParticleBackground2D />}

      {/* Elegant glassmorphic dark overlay vignette layer */}
      <div
        className="absolute inset-0 pointer-events-none z-[1]"
        style={{
          background: "radial-gradient(circle at 50% 50%, transparent 15%, rgba(6, 9, 15, 0.4) 65%, rgba(6, 9, 15, 0.85) 100%)",
        }}
      />

      {/* Apple style upper utility bar */}
      <header className="absolute top-0 left-0 right-0 h-14 flex items-center justify-between px-6 z-20 pointer-events-none">
        <div className="flex items-center gap-2.5 opacity-80 pointer-events-auto cursor-default">
          <span className="text-[11px] font-bold tracking-[0.25em] text-[var(--sov-text-primary)] uppercase">
            INDRAJĀLA
          </span>
        </div>
        <div className="flex items-center gap-4 text-xs text-white/55 font-medium pointer-events-auto">
          <span className="hidden sm:inline hover:text-white transition-colors cursor-pointer">Support Portal</span>
          <div className="h-3 w-px bg-white/10 hidden sm:block" />
          <span className="font-mono text-[9.5px] text-[var(--sov-cyan-400)] tracking-widest uppercase bg-white/5 border border-white/10 px-2.5 py-0.5 rounded-full">
            v4.2.0
          </span>
        </div>
      </header>

      {/* Centered Glass Login Panel Card with Shake Trigger */}
      <motion.div
        className="z-10 relative"
        animate={
          shake
            ? { x: [0, -10, 10, -10, 10, -8, 8, 0] }
            : successGlow
            ? { scale: [1, 1.015, 1], boxShadow: "var(--glass-shadow-glow)" }
            : {}
        }
        transition={{ duration: shake ? 0.5 : 0.4 }}
      >
        <GlassCard>
          <StaggeredEntrance delay={0.2}>
            
            {/* 1. Animated Concentric SVG logo */}
            <div className="mb-6 flex justify-center">
              <AnimatedLogo />
            </div>

            {/* 2. Title header */}
            <div className="text-center mb-6">
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sov-text-primary)] font-display leading-tight">
                Unlock Indrajāla
              </h1>
              <p className="mt-1.5 text-xs text-[var(--sov-text-muted)] font-text leading-relaxed">
                Provide authorization key to access the Sanctum Chamber
              </p>
            </div>

            {/* 3. Dynamic validated login form */}
            <LoginForm
              onShake={triggerCardShake}
              onSuccessGlow={triggerSuccessGlow}
            />

            {/* 4. Secure policy details links */}
            <div className="mt-6 text-center text-[10px] text-[var(--sov-text-muted)] tracking-wider uppercase font-semibold flex items-center justify-center gap-1.5 cursor-default">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-3.5 h-3.5 text-[var(--sov-success)]"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              Quantum Shield Protocol Active
            </div>

          </StaggeredEntrance>
        </GlassCard>
      </motion.div>

    </div>
  );
}
export default AuthChamber;
