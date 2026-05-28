"use client";

/* ─────────────────────────────────────────────────────────────
   AETHER CONSTELLATION — the unique spatial command-center UI
   that no other product has. Living, breathing, time-aware.

   Layers (back→front):
     1. Adaptive time-of-day gradient background
     2. Particle starfield (reacts to backend signal ingestion)
     3. Orbital rings (one per backend domain)
     4. Breathing core (pulses with agent activity)
     5. Domain moons (clickable, navigate to that domain)
     6. Foreground content (KPIs, etc.) with parallax
   ───────────────────────────────────────────────────────────── */

import * as React from "react";
import Link from "next/link";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import {
  Layers,
  Bot,
  ShieldCheck,
  Beaker,
  Cpu,
  BookOpen,
} from "lucide-react";
import { useAgents, useHealth, useCards, useModels, useLearningPatterns } from "@/lib/api";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";

interface Moon {
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  /** orbital radius in px from center */
  radius: number;
  /** initial angle in degrees */
  angle: number;
  /** orbital period in seconds */
  period: number;
  accent: string;
}

const MOONS: Moon[] = [
  { id: "cards",     label: "Cards",     href: "/cards",     icon: Layers,      radius: 200, angle: 0,   period: 60, accent: "var(--primary)" },
  { id: "agents",    label: "Agents",    href: "/agents",    icon: Bot,         radius: 240, angle: 60,  period: 75, accent: "var(--info)" },
  { id: "approvals", label: "Approvals", href: "/approvals", icon: ShieldCheck, radius: 180, angle: 120, period: 50, accent: "var(--warning)" },
  { id: "sandbox",   label: "Sandbox",   href: "/sandbox",   icon: Beaker,      radius: 260, angle: 180, period: 80, accent: "var(--success)" },
  { id: "models",    label: "Models",    href: "/models",    icon: Cpu,         radius: 220, angle: 240, period: 65, accent: "var(--chart-5)" },
  { id: "knowledge", label: "Knowledge", href: "/knowledge", icon: BookOpen,    radius: 200, angle: 300, period: 70, accent: "var(--chart-4)" },
];

export function AetherConstellation() {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const parallaxX = useSpring(useTransform(mouseX, (v) => v * 8), {
    stiffness: 100, damping: 25,
  });
  const parallaxY = useSpring(useTransform(mouseY, (v) => v * 8), {
    stiffness: 100, damping: 25,
  });

  const agents = useAgents();
  const health = useHealth();
  const cards = useCards();
  const models = useModels();
  const patterns = useLearningPatterns();
  const isAlive = health.data?.status === "healthy";

  const agentList    = agents.data?.agents   ?? [];
  const cardList     = cards.data?.cards     ?? [];
  const modelList    = models.data?.models   ?? [];
  const patternList  = patterns.data?.patterns ?? [];

  const activeCount = agentList.filter((a) => a.status === "running").length;
  const corePulse = isAlive ? (activeCount > 0 ? 0.6 : 0.3) : 0;

  // Live counts per domain — supplied to each moon's hover popover
  const liveStats: Record<string, { primary: string; secondary: string; status: string }> = {
    cards: {
      primary: `${cardList.length} cards`,
      secondary: `${cardList.filter((c) => c.status !== "closed").length} open`,
      status: cardList.filter((c) => c.severity === "critical").length > 0 ? "critical" : "ok",
    },
    agents: {
      primary: `${agentList.length} agents`,
      secondary: `${activeCount} running`,
      status: activeCount > 0 ? "active" : "idle",
    },
    approvals: {
      primary: `${cardList.filter((c) => c.status === "awaiting_approval").length} pending`,
      secondary: "human-in-the-loop",
      status: cardList.filter((c) => c.status === "awaiting_approval").length > 0 ? "needs review" : "clear",
    },
    sandbox: {
      primary: `${cardList.filter((c) => c.status === "sandbox_validation").length} validating`,
      secondary: "ephemeral envs",
      status: "ready",
    },
    models: {
      primary: `${modelList.length} models`,
      secondary: `${modelList.filter((m) => m.supports_tools).length} agentic`,
      status: "online",
    },
    knowledge: {
      primary: `${patternList.length} patterns`,
      secondary: "institutional memory",
      status: "indexed",
    },
  };

  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const r = containerRef.current.getBoundingClientRect();
      mouseX.set((e.clientX - r.left - r.width / 2) / (r.width / 2));
      mouseY.set((e.clientY - r.top - r.height / 2) / (r.height / 2));
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [mouseX, mouseY]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[560px] overflow-hidden rounded-2xl border bg-gradient-to-br from-background via-background to-accent/20"
    >
      {/* Adaptive sky */}
      <AdaptiveSky />
      {/* Particle starfield */}
      <Starfield />

      {/* Orbital rings */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        {[180, 220, 260].map((r, i) => (
          <motion.div
            key={r}
            className="absolute rounded-full border border-primary/10"
            style={{
              width: r * 2,
              height: r * 2,
              borderStyle: i === 1 ? "dashed" : "solid",
              x: parallaxX,
              y: parallaxY,
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.2, delay: i * 0.2, ease: [0.16, 1, 0.3, 1] }}
          />
        ))}
      </div>

      {/* Breathing core */}
      <BreathingCore intensity={corePulse} />

      {/* Domain moons */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        {MOONS.map((moon, i) => (
          <OrbitingMoon
            key={moon.id}
            moon={moon}
            delay={i * 0.15}
            parallaxX={parallaxX}
            parallaxY={parallaxY}
            live={liveStats[moon.id]}
          />
        ))}
      </div>

      {/* Center label */}
      <motion.div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-[88px] text-center pointer-events-none"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.8, duration: 0.6 }}
      >
        <p className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground/70 font-medium">
          {isAlive ? `${activeCount} agent${activeCount !== 1 ? "s" : ""} active` : "Establishing link…"}
        </p>
      </motion.div>
    </div>
  );
}

/* ── Breathing AI core ──────────────────────────────────── */
function BreathingCore({ intensity }: { intensity: number }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      {/* Outer glow */}
      <motion.div
        className="absolute rounded-full"
        style={{
          width: 240,
          height: 240,
          background: "radial-gradient(circle, var(--primary) 0%, transparent 60%)",
          opacity: 0.15 + intensity * 0.2,
        }}
        animate={{ scale: [1, 1.08, 1] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      />
      {/* Middle aura */}
      <motion.div
        className="absolute rounded-full"
        style={{
          width: 110,
          height: 110,
          background:
            "conic-gradient(from 0deg, var(--primary), var(--info), var(--primary))",
          filter: "blur(18px)",
          opacity: 0.4 + intensity * 0.3,
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
      />
      {/* Core orb */}
      <motion.div
        className="relative rounded-full bg-gradient-to-br from-primary via-info to-primary shadow-lg pointer-events-auto cursor-pointer"
        style={{ width: 56, height: 56 }}
        animate={{
          boxShadow: [
            "0 0 24px color-mix(in oklch, var(--primary) 50%, transparent)",
            "0 0 48px color-mix(in oklch, var(--primary) 70%, transparent)",
            "0 0 24px color-mix(in oklch, var(--primary) 50%, transparent)",
          ],
        }}
        transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.94 }}
      >
        <div className="absolute inset-1 rounded-full border border-white/20 backdrop-blur-sm" />
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.div
            className="w-2 h-2 rounded-full bg-white shadow-lg"
            animate={{ scale: [1, 1.4, 1] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>
      </motion.div>
    </div>
  );
}

/* ── Orbiting moon ──────────────────────────────────────── */
function OrbitingMoon({
  moon,
  delay,
  parallaxX,
  parallaxY,
  live,
}: {
  moon: Moon;
  delay: number;
  parallaxX: ReturnType<typeof useSpring>;
  parallaxY: ReturnType<typeof useSpring>;
  live?: { primary: string; secondary: string; status: string };
}) {
  const Icon = moon.icon;
  const rad = (moon.angle * Math.PI) / 180;
  const x = Math.cos(rad) * moon.radius;
  const y = Math.sin(rad) * moon.radius;

  return (
    <motion.div
      className="absolute pointer-events-auto"
      style={{ x: parallaxX, y: parallaxY }}
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.4 + delay, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.div
        style={{ x, y }}
        animate={{ rotate: 360 }}
        transition={{ duration: moon.period, repeat: Infinity, ease: "linear" }}
      >
        <motion.div
          style={{ x: -x, y: -y }}
          animate={{ rotate: -360 }}
          transition={{ duration: moon.period, repeat: Infinity, ease: "linear" }}
        >
          <motion.div style={{ x, y }}>
            <HoverCard openDelay={150} closeDelay={80}>
              <HoverCardTrigger asChild>
                <Link href={moon.href}>
                  <motion.div
                    whileHover={{ scale: 1.2, y: -3 }}
                    whileTap={{ scale: 0.92 }}
                    transition={{ type: "spring", stiffness: 400, damping: 22 }}
                    className="group flex flex-col items-center gap-1.5"
                  >
                    <div
                      className="relative size-11 rounded-full glass border flex items-center justify-center"
                      style={{
                        borderColor: `color-mix(in oklch, ${moon.accent} 30%, var(--border))`,
                        boxShadow: `0 0 16px color-mix(in oklch, ${moon.accent} 18%, transparent)`,
                      }}
                    >
                      <Icon className="size-4 text-foreground/80 group-hover:text-foreground transition-colors" />
                      <span
                        className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full status-dot"
                        style={{ background: moon.accent }}
                      />
                    </div>
                    <span className="text-[10px] uppercase tracking-[0.16em] font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                      {moon.label}
                    </span>
                  </motion.div>
                </Link>
              </HoverCardTrigger>
              <HoverCardContent className="w-60 z-3 p-3" side="top" align="center">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="size-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        background: `color-mix(in oklch, ${moon.accent} 14%, transparent)`,
                        color: moon.accent,
                      }}
                    >
                      <Icon className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold tracking-tight">{moon.label}</p>
                      {live && (
                        <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                          {live.secondary}
                        </p>
                      )}
                    </div>
                  </div>
                  {live && (
                    <div className="flex items-center justify-between pt-2 border-t">
                      <span className="text-sm font-semibold tabular-nums">{live.primary}</span>
                      <Badge
                        variant="outline"
                        className="text-[9px] font-mono uppercase h-4 px-1.5"
                        style={{ borderColor: moon.accent, color: moon.accent }}
                      >
                        {live.status}
                      </Badge>
                    </div>
                  )}
                  <p className="text-[10px] text-muted-foreground/80 italic font-mono pt-1">
                    Click to open →
                  </p>
                </div>
              </HoverCardContent>
            </HoverCard>
          </motion.div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

/* ── Time-of-day adaptive sky ───────────────────────────── */
function AdaptiveSky() {
  const [hour, setHour] = React.useState(() => new Date().getHours());
  React.useEffect(() => {
    const i = setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => clearInterval(i);
  }, []);

  // 0-5 → deep night, 6-11 → morning, 12-17 → day, 18-23 → dusk/night
  const sky =
    hour >= 6 && hour < 12
      ? "radial-gradient(ellipse 60% 50% at 50% 0%, color-mix(in oklch, var(--warning) 6%, transparent), transparent 60%)"
      : hour >= 12 && hour < 18
      ? "radial-gradient(ellipse 60% 50% at 50% 0%, color-mix(in oklch, var(--info) 8%, transparent), transparent 60%)"
      : hour >= 18 && hour < 22
      ? "radial-gradient(ellipse 60% 50% at 50% 0%, color-mix(in oklch, var(--destructive) 5%, transparent), transparent 60%)"
      : "radial-gradient(ellipse 80% 60% at 50% 100%, color-mix(in oklch, var(--primary) 8%, transparent), transparent 70%)";

  return <div className="absolute inset-0 pointer-events-none" style={{ background: sky }} />;
}

/* ── Particle starfield ─────────────────────────────────── */
function Starfield() {
  // Deterministic seeded stars so SSR matches
  const stars = React.useMemo(() => {
    let seed = 11;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    return Array.from({ length: 64 }, (_, i) => ({
      id: i,
      x: rng() * 100,
      y: rng() * 100,
      size: 0.6 + rng() * 1.4,
      twinkle: 2 + rng() * 4,
      delay: rng() * 5,
    }));
  }, []);

  return (
    <div className="absolute inset-0 pointer-events-none">
      {stars.map((s) => (
        <motion.div
          key={s.id}
          className="absolute rounded-full bg-foreground/80"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
          }}
          animate={{ opacity: [0.1, 0.7, 0.1] }}
          transition={{
            duration: s.twinkle,
            delay: s.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}
    </div>
  );
}
