"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { ArrowRight, Sparkles, KeyRound, Loader2, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import { springs } from "@/lib/apple-motion";

/* Deterministic starfield — same seed every render (no hydration mismatch) */
function useStars(count: number) {
  return React.useMemo(() => {
    let seed = 42;
    const rng = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      x: rng() * 100,
      y: rng() * 100,
      size: 0.5 + rng() * 1.8,
      delay: rng() * 7,
      duration: 3 + rng() * 5,
      opacity: 0.15 + rng() * 0.7,
    }));
  }, [count]);
}

/* Floating orb — soft glowing sphere that drifts in a Lissajous path */
function FloatingOrb({ x, y, size, color, delay }: { x: number; y: number; size: number; color: string; delay: number }) {
  return (
    <motion.div
      aria-hidden
      className="absolute rounded-full pointer-events-none"
      style={{
        left: `${x}%`,
        top: `${y}%`,
        width: size,
        height: size,
        background: color,
        filter: `blur(${size * 0.4}px)`,
        opacity: 0,
      }}
      animate={{
        opacity: [0, 0.35, 0.18, 0.42, 0],
        x: [0, 40, -20, 30, 0],
        y: [0, -30, 20, -10, 0],
        scale: [0.9, 1.15, 0.95, 1.1, 0.9],
      }}
      transition={{ duration: 18 + delay * 3, delay, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

function Starfield({ count }: { count: number }) {
  const stars = useStars(count);
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {stars.map((s) => (
        <motion.span
          key={s.id}
          aria-hidden
          className="absolute rounded-full"
          style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, background: "var(--foreground)" }}
          animate={{ opacity: [s.opacity * 0.15, s.opacity, s.opacity * 0.15] }}
          transition={{ duration: s.duration, delay: s.delay, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

export default function SignInPage() {
  const router = useRouter();
  const [username, setUsername] = React.useState("superadmin");
  const [password, setPassword] = React.useState("");
  const [showPw, setShowPw] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [alreadyLoggedIn, setAlreadyLoggedIn] = React.useState(false);

  React.useEffect(() => {
    const tok = typeof window !== "undefined" ? window.localStorage.getItem("aether.token") : null;
    if (tok) setAlreadyLoggedIn(true);
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || password.length < 4) { toast.error("Username and password required"); return; }
    setPending(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Record<string, unknown>;
        toast.error(String(body.message ?? body.error ?? "Invalid credentials"));
        return;
      }
      const data = await res.json() as { token?: string };
      if (data.token && typeof window !== "undefined") window.localStorage.setItem("aether.token", data.token);
      toast.success("Welcome back");
      router.push("/dashboard");
    } catch {
      toast.error("Could not reach the server — is the BFF running?");
    } finally {
      setPending(false);
    }
  };

  const orbs = [
    { x: 8,  y: 15, size: 320, color: "radial-gradient(circle, color-mix(in oklch, var(--apple-blue) 55%, transparent), transparent 70%)",   delay: 0 },
    { x: 75, y: 65, size: 280, color: "radial-gradient(circle, color-mix(in oklch, var(--apple-purple) 50%, transparent), transparent 70%)", delay: 2 },
    { x: 60, y: 5,  size: 240, color: "radial-gradient(circle, color-mix(in oklch, var(--apple-indigo) 45%, transparent), transparent 70%)", delay: 5 },
    { x: 20, y: 75, size: 200, color: "radial-gradient(circle, color-mix(in oklch, var(--apple-blue) 40%, transparent), transparent 70%)",   delay: 8 },
  ];

  return (
    <div className="relative min-h-svh flex items-center justify-center overflow-hidden">
      {/* ── Deep space background ── */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background: "linear-gradient(145deg, color-mix(in oklch, var(--apple-indigo) 12%, var(--background)) 0%, var(--background) 45%, color-mix(in oklch, var(--apple-blue) 8%, var(--background)) 100%)",
        }}
      />

      {/* Rotating aurora ring */}
      <motion.div
        aria-hidden
        className="absolute inset-[-30%] opacity-20"
        style={{
          background: "conic-gradient(from 0deg at 50% 50%, color-mix(in oklch, var(--apple-blue) 30%, transparent), color-mix(in oklch, var(--apple-purple) 25%, transparent), color-mix(in oklch, var(--apple-indigo) 20%, transparent), color-mix(in oklch, var(--apple-blue) 30%, transparent))",
          filter: "blur(80px)",
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 120, repeat: Infinity, ease: "linear" }}
      />

      {/* Floating orbs */}
      {orbs.map((o, i) => <FloatingOrb key={i} {...o} />)}

      {/* Stars */}
      <Starfield count={64} />

      {/* Horizontal sheen */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px pointer-events-none"
        style={{ background: "linear-gradient(90deg, transparent, color-mix(in oklch, var(--foreground) 20%, transparent), transparent)", opacity: 0.4 }}
      />

      {/* ── Main content ── */}
      <div className="relative z-10 flex flex-col items-center gap-8 px-6 py-12 w-full max-w-sm">

        {/* Logo — single, centered, breathing */}
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.05 }}
          className="flex flex-col items-center gap-4"
        >
          {/* Outer glow ring around logo */}
          <div className="relative">
            <motion.div
              aria-hidden
              className="absolute inset-[-24px] rounded-full pointer-events-none"
              style={{
                background: "radial-gradient(circle, color-mix(in oklch, var(--apple-blue) 40%, transparent), transparent 65%)",
                filter: "blur(24px)",
              }}
              animate={{ scale: [1, 1.25, 1], opacity: [0.4, 0.8, 0.4] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
            />
            <motion.div
              animate={{ scale: [1, 1.04, 1] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            >
              <Logo size={108} />
            </motion.div>
          </div>

          {/* Wordmark */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...springs.smooth, delay: 0.2 }}
            className="flex flex-col items-center gap-1"
          >
            <h1
              className="text-xl font-semibold tracking-[0.22em] optical"
              style={{ color: "var(--label)" }}
            >
              INDRAJ<span className="font-normal">Ā</span>LA
            </h1>
            <p
              className="text-[10px] uppercase tracking-[0.28em] font-mono"
              style={{ color: "var(--tertiary-label)" }}
            >
              Sovereign Operations Platform
            </p>
          </motion.div>
        </motion.div>

        {/* ── Login card ── */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.32 }}
          className="w-full"
        >
          <div
            className="relative rounded-2xl overflow-hidden"
            style={{
              background: "color-mix(in oklch, var(--background) 72%, transparent)",
              backdropFilter: "blur(28px) saturate(160%)",
              WebkitBackdropFilter: "blur(28px) saturate(160%)",
              border: "1px solid color-mix(in oklch, var(--foreground) 12%, transparent)",
              boxShadow: "0 32px 80px -12px color-mix(in oklch, var(--apple-blue) 20%, transparent), 0 0 0 0.5px color-mix(in oklch, var(--foreground) 8%, transparent)",
            }}
          >
            {/* Top gradient accent line */}
            <div
              aria-hidden
              className="absolute top-0 inset-x-0 h-px"
              style={{ background: "linear-gradient(90deg, transparent, color-mix(in oklch, var(--apple-blue) 60%, transparent), color-mix(in oklch, var(--apple-purple) 50%, transparent), transparent)" }}
            />

            <form onSubmit={onSubmit} className="p-7 space-y-5">
              <div className="space-y-1.5">
                <p
                  className="text-[10px] uppercase tracking-[0.2em] font-mono font-medium"
                  style={{ color: "var(--tertiary-label)" }}
                >
                  Authentication
                </p>
                <h2
                  className="text-lg font-semibold tracking-tight"
                  style={{ color: "var(--label)" }}
                >
                  Command Access
                </h2>
              </div>

              {/* Username */}
              <div className="space-y-1.5">
                <label
                  htmlFor="username"
                  className="text-[11px] font-medium uppercase tracking-wider"
                  style={{ color: "var(--secondary-label)" }}
                >
                  Operator ID
                </label>
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="superadmin"
                  required
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm font-mono outline-none transition-all"
                  style={{
                    background: "color-mix(in oklch, var(--foreground) 5%, transparent)",
                    border: "1px solid color-mix(in oklch, var(--foreground) 14%, transparent)",
                    color: "var(--label)",
                  }}
                  onFocus={(e) => { e.currentTarget.style.border = "1px solid color-mix(in oklch, var(--apple-blue) 50%, transparent)"; e.currentTarget.style.boxShadow = "0 0 0 3px color-mix(in oklch, var(--apple-blue) 12%, transparent)"; }}
                  onBlur={(e) => { e.currentTarget.style.border = "1px solid color-mix(in oklch, var(--foreground) 14%, transparent)"; e.currentTarget.style.boxShadow = "none"; }}
                />
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="text-[11px] font-medium uppercase tracking-wider"
                    style={{ color: "var(--secondary-label)" }}
                  >
                    Passphrase
                  </label>
                  <a
                    href="/forgot-password"
                    className="text-[10px] font-mono transition-colors"
                    style={{ color: "var(--tertiary-label)" }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = "var(--apple-blue)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = "var(--tertiary-label)"; }}
                  >
                    Forgot?
                  </a>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPw ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full rounded-xl px-3.5 py-2.5 pr-10 text-sm font-mono outline-none transition-all"
                    style={{
                      background: "color-mix(in oklch, var(--foreground) 5%, transparent)",
                      border: "1px solid color-mix(in oklch, var(--foreground) 14%, transparent)",
                      color: "var(--label)",
                    }}
                    onFocus={(e) => { e.currentTarget.style.border = "1px solid color-mix(in oklch, var(--apple-blue) 50%, transparent)"; e.currentTarget.style.boxShadow = "0 0 0 3px color-mix(in oklch, var(--apple-blue) 12%, transparent)"; }}
                    onBlur={(e) => { e.currentTarget.style.border = "1px solid color-mix(in oklch, var(--foreground) 14%, transparent)"; e.currentTarget.style.boxShadow = "none"; }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 transition-opacity hover:opacity-100 opacity-50"
                    style={{ color: "var(--secondary-label)" }}
                    tabIndex={-1}
                  >
                    {showPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <motion.button
                type="submit"
                disabled={pending}
                className="w-full rounded-xl py-2.5 text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-70"
                style={{
                  background: pending
                    ? "color-mix(in oklch, var(--apple-blue) 60%, transparent)"
                    : "linear-gradient(135deg, var(--apple-blue) 0%, var(--apple-indigo) 100%)",
                  color: "#fff",
                  boxShadow: "0 4px 20px -4px color-mix(in oklch, var(--apple-blue) 50%, transparent)",
                }}
                whileTap={{ scale: 0.98 }}
              >
                {pending ? (
                  <><Loader2 className="size-3.5 animate-spin" /> Authenticating…</>
                ) : (
                  <>Enter INDRAJĀLA<ArrowRight className="size-3.5" /></>
                )}
              </motion.button>

              {/* Already logged in banner */}
              <AnimatePresence>
                {alreadyLoggedIn && (
                  <motion.button
                    type="button"
                    onClick={() => router.push("/dashboard")}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="w-full rounded-xl py-2 text-xs font-mono flex items-center justify-center gap-2 transition-all"
                    style={{
                      background: "color-mix(in oklch, var(--apple-green) 10%, transparent)",
                      border: "1px solid color-mix(in oklch, var(--apple-green) 25%, transparent)",
                      color: "var(--apple-green)",
                    }}
                  >
                    <ShieldCheck className="size-3.5" />
                    Session active — continue to dashboard
                  </motion.button>
                )}
              </AnimatePresence>

              {/* Secondary actions */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px" style={{ background: "color-mix(in oklch, var(--foreground) 10%, transparent)" }} />
                <span className="text-[10px] font-mono" style={{ color: "var(--quaternary-label)" }}>or</span>
                <div className="flex-1 h-px" style={{ background: "color-mix(in oklch, var(--foreground) 10%, transparent)" }} />
              </div>

              <button
                type="button"
                className="w-full rounded-xl py-2.5 text-xs font-mono flex items-center justify-center gap-2 transition-all"
                style={{
                  background: "color-mix(in oklch, var(--foreground) 5%, transparent)",
                  border: "1px solid color-mix(in oklch, var(--foreground) 12%, transparent)",
                  color: "var(--secondary-label)",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "color-mix(in oklch, var(--foreground) 10%, transparent)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "color-mix(in oklch, var(--foreground) 5%, transparent)"; }}
              >
                <KeyRound className="size-3.5" />
                Hardware security key
              </button>
            </form>
          </div>
        </motion.div>

        {/* Trust strip */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.smooth, delay: 0.55 }}
          className="grid grid-cols-3 gap-6 text-center w-full"
        >
          {[
            { num: "47", label: "Platforms" },
            { num: "L4", label: "Autonomy" },
            { num: "<3s", label: "Median MTTR" },
          ].map((s) => (
            <div key={s.label} className="flex flex-col items-center gap-0.5">
              <span className="text-sm font-semibold tabular-nums tracking-tight" style={{ color: "var(--label)" }}>{s.num}</span>
              <span className="text-[9px] uppercase tracking-[0.2em] font-mono" style={{ color: "var(--quaternary-label)" }}>{s.label}</span>
            </div>
          ))}
        </motion.div>

        {/* Footer links */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
          className="text-[10px] font-mono text-center"
          style={{ color: "var(--quaternary-label)" }}
        >
          <a href="/sign-up" className="hover:underline underline-offset-4" style={{ color: "var(--tertiary-label)" }}>Request access</a>
          {"  ·  "}
          <a href="/legal/terms" target="_blank" rel="noreferrer" className="hover:underline underline-offset-4">Terms</a>
          {"  ·  "}
          <a href="/legal/privacy" target="_blank" rel="noreferrer" className="hover:underline underline-offset-4">Privacy</a>
        </motion.p>

        <p className="text-[9px] font-mono" style={{ color: "var(--quaternary-label)" }}>
          Indrajāla © {new Date().getFullYear()} · Sovereign Operations
        </p>
      </div>
    </div>
  );
}
