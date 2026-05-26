// AETHER · AuthChamber
//
// The iconic right-side auth surface of the Login page. Built to feel
// less like a form and more like an arming sequence inside a sovereign
// neural chamber:
//
//   1. A hexagonal crystalline panel with cut corners + animated edge
//      conic-gradient and rotating glyph ring.
//   2. A central "Auth Orb" — three SVG ring layers that rotate and
//      whose fill arc tracks how complete the credential pair is. The
//      orb pulses, shifts colour, and on submit fires a launch sequence.
//   3. Two crystalline input slots with on-focus sweep scans, glyph
//      affordances, and a floating-label transform.
//   4. A multi-state launch button that animates through validating →
//      authorizing → engaged.
//   5. A floating role cluster anchored to the bottom — quick-fill demo
//      operators rendered as compact glyph chips.
//
// All animation is GPU-friendly (transforms + opacity), runs even when
// the user is just idle on the card so the surface always feels alive.

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from "framer-motion";
import { I } from "@/lib/icons";

interface Props {
  username: string;
  password: string;
  onUsername: (v: string) => void;
  onPassword: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  onQuickFill: (u: string, p: string) => void;
  isPending: boolean;
  backendBanner: string | null;
  hasFailed?: boolean;
}

type Phase = "idle" | "armed" | "launching" | "validated";

const DEMO_ROLES = [
  { l: "Admin",    u: "admin",      p: "Admin!2026"      },
  { l: "Viewer",   u: "viewer",     p: "Viewer!2026"     },
  { l: "Operator", u: "operator",   p: "Operator!2026"   },
  { l: "Super",    u: "superadmin", p: "SuperAdmin!2026" },
];

// 24 Sanskrit-style runes for the orbiting glyph ring — purely cosmetic.
const GLYPHS = "卐ॐ卍ʩꙮ⸙Ѻ☥⚙✦◬◈⟁◇⟁◬✦☥Ѻ⸙ꙮʩॐ卍".split("");

export function AuthChamber({
  username, password, onUsername, onPassword,
  onSubmit, onQuickFill, isPending, backendBanner, hasFailed = false,
}: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<"user" | "key" | null>(null);

  // Credential completeness drives the Auth Orb fill arc + colour.
  // 0 — empty, 0.5 — one field, 1 — both with key ≥ 4 chars.
  const completeness = useMemo(() => {
    let v = 0;
    if (username.trim().length > 0) v += 0.5;
    if (password.length >= 4)       v += 0.5;
    return v;
  }, [username, password]);

  // Track which keystroke ripple to emit (a counter that increments each
  // time the user types — used as a Framer key).
  const [ripple, setRipple] = useState(0);
  useEffect(() => { setRipple((r) => r + 1); }, [username, password]);

  // Spring-smoothed orb fill (0 → 1).
  const fillTarget = useMotionValue(0);
  const fill = useSpring(fillTarget, { stiffness: 70, damping: 18 });
  useEffect(() => { fillTarget.set(completeness); }, [completeness, fillTarget]);

  // Phase machine — drives the launch button + orb visuals.
  const [phase, setPhase] = useState<Phase>("idle");
  useEffect(() => {
    if (isPending) {
      setPhase("launching");
      const t = setTimeout(() => setPhase("validated"), 900);
      return () => clearTimeout(t);
    }
    setPhase(completeness >= 1 ? "armed" : "idle");
  }, [isPending, completeness]);

  // 3D tilt for the chamber — subtler than before.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 24 });
  const sy = useSpring(my, { stiffness: 60, damping: 24 });
  const rotateX = useTransform(sy, [-200, 200], [4, -4]);
  const rotateY = useTransform(sx, [-200, 200], [-4, 4]);

  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set(e.clientX - rect.left - rect.width / 2);
    my.set(e.clientY - rect.top - rect.height / 2);
  };
  const resetTilt = () => { mx.set(0); my.set(0); };

  return (
    <motion.form
      onSubmit={onSubmit}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
      initial={{ opacity: 0, y: 28, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.25, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className={`auth-chamber phase-${phase}`}
      aria-label="Operator authentication"
    >
      {/* Animated conic glow ring around the panel */}
      <span className="auth-chamber-aura" aria-hidden />

      {/* Hex-cut bezel frame */}
      <span className="auth-chamber-bezel" aria-hidden />

      {/* Decorative corner markers */}
      <span className="auth-corner tl" aria-hidden />
      <span className="auth-corner tr" aria-hidden />
      <span className="auth-corner bl" aria-hidden />
      <span className="auth-corner br" aria-hidden />

      {/* Sacred-geometry watermark behind everything */}
      <SacredGeometry />

      <div className="auth-chamber-inner">
        {/* ─── Header strip ─────────────────────────────────────── */}
        <div className="auth-strip">
          <span className="auth-strip-dot" /> Sanctum_Protocol · v3.2
          <span className="auth-strip-sep" />
          <span className={`auth-strip-state state-${phase}`}>
            {phase === "idle"      && "AWAITING_CREDENTIALS"}
            {phase === "armed"     && "ARMED · READY"}
            {phase === "launching" && "AUTHORIZING…"}
            {phase === "validated" && "LINK_OPEN"}
          </span>
        </div>

        {/* ─── Auth Orb ─────────────────────────────────────────── */}
        <div className="auth-orb-wrap">
          <AuthOrb fill={fill} phase={phase} focused={focused} hasFailed={hasFailed} />
          <OrbitalGlyphs />
        </div>

        {/* ─── Headline ─────────────────────────────────────────── */}
        <header className="auth-head">
          <h2 className="auth-title">Authorize Entry</h2>
          <p className="auth-sub">Two-factor neural handshake into the sovereign engine.</p>
        </header>

        {/* ─── Credential slots ─────────────────────────────────── */}
        <CrystallineInput
          id="auth_id"
          label="Operator ID"
          icon={<I.shield width={14} height={14} />}
          value={username}
          onChange={onUsername}
          onFocus={() => setFocused("user")}
          onBlur={() => setFocused(null)}
          placeholder="e.g. admin"
          autoComplete="username"
          state={username.trim().length > 0 ? "filled" : "empty"}
          isFocused={focused === "user"}
          rippleKey={ripple}
        />

        <CrystallineInput
          id="key_seq"
          label="Key Sequence"
          icon={<I.keys width={14} height={14} />}
          value={password}
          onChange={onPassword}
          onFocus={() => setFocused("key")}
          onBlur={() => setFocused(null)}
          placeholder="••••••••••"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          state={password.length >= 4 ? "filled" : password.length > 0 ? "partial" : "empty"}
          isFocused={focused === "key"}
          rippleKey={ripple}
          trailing={
            <button
              type="button"
              className="auth-input-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide key" : "Reveal key"}
              tabIndex={-1}
            >
              {showPassword ? "HIDE" : "SHOW"}
            </button>
          }
        />

        {backendBanner && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="auth-banner"
          >
            <I.shield width={11} height={11} /> {backendBanner}
          </motion.div>
        )}

        {/* ─── Launch button ────────────────────────────────────── */}
        <LaunchButton
          phase={phase}
          completeness={completeness}
          disabled={isPending || !username.trim() || !password}
        />

        {/* ─── Quick-fill roles ─────────────────────────────────── */}
        <div className="auth-roles">
          <div className="auth-roles-rail" />
          <div className="auth-roles-eyebrow">QUICK-FILL · OPERATOR REGISTRY</div>
          <div className="auth-roles-cluster">
            {DEMO_ROLES.map((r, i) => (
              <motion.button
                key={r.u}
                type="button"
                onClick={() => onQuickFill(r.u, r.p)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.9 + i * 0.06, duration: 0.4 }}
                whileHover={{ y: -2 }}
                className="auth-role"
              >
                <span className="auth-role-glyph">◇</span>
                <span className="auth-role-label">{r.l}</span>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    </motion.form>
  );
}

// ─── Auth Orb ─────────────────────────────────────────────────────────

interface AuthOrbProps {
  fill: ReturnType<typeof useSpring>;
  phase: Phase;
  focused: "user" | "key" | null;
  hasFailed: boolean;
}

function AuthOrb({ fill, phase, focused, hasFailed }: AuthOrbProps) {
  // Arc length (0..1) — circumference 2πr where r=46 → ~289.
  const C = 2 * Math.PI * 46;
  const dashOffset = useTransform(fill, (v) => C * (1 - v));

  // Derive active dummy facial expression
  const expression = useMemo(() => {
    if (hasFailed) return "failure";
    if (phase === "validated") return "success";
    if (phase === "launching") return "launching";
    if (focused === "user") return "typing-username";
    if (focused === "key") return "typing-password";
    return "idle";
  }, [hasFailed, phase, focused]);

  // SVG features configuration based on current expression
  const features = useMemo(() => {
    switch (expression) {
      case "success":
        return {
          leftEyebrow: "M44,33 Q48,28 52,34",
          rightEyebrow: "M68,34 Q72,28 76,33",
          leftEye: "M44,42 Q48,39 52,42",
          rightEye: "M68,42 Q72,39 76,42",
          mouth: "M52,56 Q60,68 68,56",
          color: "#ffb300", // glorious gold glow
          glow: "rgba(255, 179, 0, 0.65)",
          mesh: "rgba(255, 179, 0, 0.15)",
        };
      case "failure":
        return {
          leftEyebrow: "M44,38 L52,33",
          rightEyebrow: "M68,33 L76,38",
          leftEye: "M44,42 L52,40",
          rightEye: "M68,40 L76,42",
          mouth: "M52,60 Q60,53 68,60",
          color: "#ef4444", // angry warning red
          glow: "rgba(239, 68, 68, 0.75)",
          mesh: "rgba(239, 68, 68, 0.18)",
        };
      case "typing-username":
        return {
          leftEyebrow: "M44,34 Q48,30 52,35",
          rightEyebrow: "M68,35 Q72,30 76,34",
          leftEye: "M44,42 C44,39 52,39 52,42 C52,45 44,45 44,42 Z", // inquisitive open oval
          rightEye: "M68,42 C68,39 76,39 76,42 C76,45 68,45 68,42 Z",
          mouth: "M56,58 Q60,61 64,58",
          color: "#56bdf8", // focused cyan
          glow: "rgba(56, 189, 248, 0.55)",
          mesh: "rgba(56, 189, 248, 0.12)",
        };
      case "typing-password":
        return {
          leftEyebrow: "M44,37 L52,37",
          rightEyebrow: "M68,37 L76,37",
          leftEye: "M44,41.5 L52,41.5", // focused analytical slit
          rightEye: "M68,41.5 L76,41.5",
          mouth: "M55,58 L65,58",
          color: "#a78bfa", // cybernetic purple
          glow: "rgba(167, 139, 250, 0.55)",
          mesh: "rgba(167, 139, 250, 0.15)",
        };
      case "launching":
        return {
          leftEyebrow: "M44,36 L52,36",
          rightEyebrow: "M68,36 L76,36",
          leftEye: "M44,42 Q48,41 52,42",
          rightEye: "M68,42 Q72,41 76,42",
          mouth: "M56,58 A4,4 0 1 1 64,58", // round O processing mouth
          color: "var(--status-warning)",
          glow: "rgba(245, 158, 11, 0.65)",
          mesh: "rgba(245, 158, 11, 0.18)",
        };
      case "idle":
      default:
        return {
          leftEyebrow: "M44,36 L52,36",
          rightEyebrow: "M68,36 L76,36",
          leftEye: "M44,42 Q48,44 52,42", // calm closed eye
          rightEye: "M68,42 Q72,44 76,42",
          mouth: "M54,58 L66,58",
          color: "rgba(99, 102, 241, 0.8)", // cosmic indigo-blue
          glow: "rgba(99, 102, 241, 0.45)",
          mesh: "rgba(99, 102, 241, 0.08)",
        };
    }
  }, [expression]);

  return (
    <div className={`auth-orb phase-${phase}`}>
      {/* Inner pulse */}
      <motion.div
        className="auth-orb-pulse"
        animate={phase === "launching"
          ? { scale: [1, 1.35, 1], opacity: [0.55, 1, 0.55] }
          : { scale: [1, 1.12, 1], opacity: [0.45, 0.8, 0.45] }}
        transition={{ duration: phase === "launching" ? 1.0 : 2.6, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* SVG ring stack */}
      <svg className="auth-orb-svg" viewBox="0 0 120 120">
        <defs>
          <linearGradient id="orb-arc" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%"   stopColor="var(--status-info)" />
            <stop offset="55%"  stopColor="var(--accent-primary)" />
            <stop offset="100%" stopColor="var(--status-purple)" />
          </linearGradient>
          <radialGradient id="orb-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="rgba(99,102,241,0.55)" />
            <stop offset="60%"  stopColor="rgba(99,102,241,0.10)" />
            <stop offset="100%" stopColor="rgba(99,102,241,0)" />
          </radialGradient>
          <filter id="orb-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <clipPath id="orb-image-clip">
            <circle cx="60" cy="60" r="35.5" />
          </clipPath>
        </defs>

        {/* Outer rotating dashed ring */}
        <motion.circle
          cx="60" cy="60" r="56"
          fill="none"
          stroke="rgba(99,102,241,0.55)"
          strokeWidth="0.6"
          strokeDasharray="3 5"
          animate={{ rotate: 360 }}
          transition={{ duration: 22, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: "60px 60px" }}
        />
        {/* Mid rotating dashed ring */}
        <motion.circle
          cx="60" cy="60" r="50"
          fill="none"
          stroke="rgba(167,139,250,0.45)"
          strokeWidth="0.6"
          strokeDasharray="1 8"
          animate={{ rotate: -360 }}
          transition={{ duration: 36, repeat: Infinity, ease: "linear" }}
          style={{ transformOrigin: "60px 60px" }}
        />

        {/* Base ring (dim track) */}
        <circle cx="60" cy="60" r="46"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="3"
        />
        {/* Animated fill arc */}
        <motion.circle
          cx="60" cy="60" r="46"
          fill="none"
          stroke="url(#orb-arc)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={C}
          style={{ strokeDashoffset: dashOffset, transform: "rotate(-90deg)", transformOrigin: "60px 60px" }}
          filter="url(#orb-glow)"
        />

        {/* Core fill */}
        <circle cx="60" cy="60" r="36" fill="url(#orb-core)" />

        {/* Crosshair markers (cardinal) */}
        {[0, 90, 180, 270].map((deg) => (
          <line
            key={deg}
            x1="60" y1="6" x2="60" y2="12"
            stroke="rgba(255,255,255,0.6)"
            strokeWidth="0.9"
            style={{ transform: `rotate(${deg}deg)`, transformOrigin: "60px 60px" }}
          />
        ))}

        {/* Centre glyph: The Reactive Dummy Robotic AI Face */}
        <g style={{ transformOrigin: "60px 60px" }}>
          <motion.g
            animate={phase === "launching" ? { scale: [1, 1.08, 1] } : { scale: 1 }}
            transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformOrigin: "60px 60px" }}
          >
            {/* Ambient Aura Background glow for the face */}
            <circle cx="60" cy="60" r="35" fill={features.mesh} style={{ transition: "fill 240ms ease" }} />
            
            {/* Outer Head Silhouette / Robotic Dummy Face Outline */}
            <path
              d="M38,32 C38,18 82,18 82,32 C82,48 76,64 60,72 C44,64 38,48 38,32 Z"
              stroke={features.color}
              strokeWidth="1.5"
              fill="rgba(4, 5, 12, 0.85)"
              style={{ transition: "stroke 240ms ease", filter: `drop-shadow(0 0 6px ${features.glow})` }}
            />

            {/* Inquisitive / analytical circuit tracks on forehead */}
            <path
              d="M48,22 Q60,16 72,22 M60,16 L60,26"
              stroke={features.color}
              strokeWidth="0.8"
              opacity="0.6"
              fill="none"
              style={{ transition: "stroke 240ms ease" }}
            />
            <circle cx="60" cy="26" r="1.2" fill={features.color} style={{ transition: "fill 240ms ease" }} />
            <circle cx="48" cy="22" r="0.8" fill={features.color} style={{ transition: "fill 240ms ease" }} />
            <circle cx="72" cy="22" r="0.8" fill={features.color} style={{ transition: "fill 240ms ease" }} />

            {/* Dynamic Eyebrows */}
            <path
              d={features.leftEyebrow}
              stroke={features.color}
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
              style={{ transition: "d 240ms cubic-bezier(0.16, 1, 0.3, 1), stroke 240ms ease" }}
            />
            <path
              d={features.rightEyebrow}
              stroke={features.color}
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
              style={{ transition: "d 240ms cubic-bezier(0.16, 1, 0.3, 1), stroke 240ms ease" }}
            />

            {/* Dynamic Eyes */}
            <path
              d={features.leftEye}
              stroke={features.color}
              strokeWidth={expression === "typing-username" ? 1 : 2}
              strokeLinecap="round"
              fill={expression === "typing-username" ? features.color : "none"}
              style={{ transition: "d 240ms cubic-bezier(0.16, 1, 0.3, 1), stroke 240ms ease, fill 240ms ease" }}
            />
            <path
              d={features.rightEye}
              stroke={features.color}
              strokeWidth={expression === "typing-username" ? 1 : 2}
              strokeLinecap="round"
              fill={expression === "typing-username" ? features.color : "none"}
              style={{ transition: "d 240ms cubic-bezier(0.16, 1, 0.3, 1), stroke 240ms ease, fill 240ms ease" }}
            />

            {/* Dynamic Mouth */}
            <path
              d={features.mouth}
              stroke={features.color}
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
              style={{ transition: "d 240ms cubic-bezier(0.16, 1, 0.3, 1), stroke 240ms ease" }}
            />

            {/* Cheek blushing nodes */}
            <circle cx="43" cy="48" r="1.5" fill={features.color} opacity={expression === "success" || expression === "typing-username" ? 0.75 : 0.2} style={{ transition: "fill 240ms ease, opacity 240ms ease" }} />
            <circle cx="77" cy="48" r="1.5" fill={features.color} opacity={expression === "success" || expression === "typing-username" ? 0.75 : 0.2} style={{ transition: "fill 240ms ease, opacity 240ms ease" }} />
          </motion.g>
        </g>
      </svg>

      {/* Launch beams — appear only during launching/validated */}
      <AnimatePresence>
        {(phase === "launching" || phase === "validated") && (
          <motion.span
            key="beams"
            className="auth-orb-beams"
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: [0.0, 0.9, 0.4], scale: [0.6, 1.6, 2.3] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.0, ease: "easeOut" }}
            aria-hidden
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Orbiting glyph ring ──────────────────────────────────────────────

function OrbitalGlyphs() {
  return (
    <motion.div
      className="auth-orbit"
      animate={{ rotate: 360 }}
      transition={{ duration: 80, repeat: Infinity, ease: "linear" }}
      aria-hidden
    >
      {GLYPHS.map((g, i) => {
        const angle = (i / GLYPHS.length) * 360;
        return (
          <span
            key={`${g}-${i}`}
            className="auth-orbit-glyph"
            style={{ transform: `rotate(${angle}deg) translateY(-118px) rotate(-${angle}deg)` }}
          >
            {g}
          </span>
        );
      })}
    </motion.div>
  );
}

// ─── Sacred-geometry watermark ────────────────────────────────────────

function SacredGeometry() {
  return (
    <svg className="auth-sg" viewBox="0 0 400 400" aria-hidden>
      <defs>
        <radialGradient id="sg-fade" cx="50%" cy="50%" r="50%">
          <stop offset="0%"  stopColor="rgba(99,102,241,0.18)" />
          <stop offset="55%" stopColor="rgba(99,102,241,0.05)" />
          <stop offset="100%" stopColor="rgba(99,102,241,0)" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="180" fill="url(#sg-fade)" />
      <g stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" fill="none">
        {/* Sri-yantra style overlapping triangles */}
        <polygon points="200,40 360,300 40,300" />
        <polygon points="200,360 360,100 40,100" />
        <polygon points="200,80 320,290 80,290" />
        <polygon points="200,320 320,110 80,110" />
        {/* Concentric hexagons */}
        {[60, 90, 120, 150].map((r, i) => (
          <polygon
            key={r}
            points={hexPoints(200, 200, r).join(" ")}
            opacity={0.5 - i * 0.08}
          />
        ))}
        {/* Bindu */}
        <circle cx="200" cy="200" r="4" fill="rgba(99,102,241,0.45)" stroke="none" />
      </g>
    </svg>
  );
}
function hexPoints(cx: number, cy: number, r: number): string[] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  });
}

// ─── Crystalline input ────────────────────────────────────────────────

interface CIProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
  state: "empty" | "partial" | "filled";
  isFocused: boolean;
  trailing?: React.ReactNode;
  rippleKey: number;
}

function CrystallineInput({
  id, label, icon, value, onChange, onFocus, onBlur, placeholder, type, autoComplete,
  state, isFocused, trailing, rippleKey,
}: CIProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={`auth-input state-${state} ${isFocused ? "is-focused" : ""}`}>
      <div className="auth-input-glyph" aria-hidden>{icon}</div>

      <div className="auth-input-stage">
        <label
          htmlFor={id}
          className="auth-input-label"
          onClick={() => inputRef.current?.focus()}
        >
          {label}
        </label>
        <input
          ref={inputRef}
          id={id}
          type={type ?? "text"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder={isFocused ? placeholder : ""}
          autoComplete={autoComplete}
          spellCheck={false}
        />
        <AnimatePresence>
          {isFocused && (
            <motion.span
              key={`ripple-${rippleKey}`}
              className="auth-input-ripple"
              initial={{ opacity: 0.5, scaleX: 0.6 }}
              animate={{ opacity: 0, scaleX: 1.0 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
          )}
        </AnimatePresence>
      </div>

      {trailing && <div className="auth-input-trail">{trailing}</div>}

      {/* SVG sweep-scan border — animates clockwise on focus */}
      <svg className="auth-input-border" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden>
        <rect x="0.6" y="0.6" width="398.8" height="58.8" rx="14" ry="14"
          fill="none"
          stroke="rgba(99,102,241,0.18)"
          strokeWidth="1.2"
        />
        <rect className="auth-input-border-sweep"
          x="0.6" y="0.6" width="398.8" height="58.8" rx="14" ry="14"
          fill="none"
          stroke="url(#auth-sweep-grad)"
          strokeWidth="1.4"
          pathLength="100"
          strokeDasharray="22 78"
        />
        <defs>
          <linearGradient id="auth-sweep-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%"   stopColor="rgba(99,102,241,0)" />
            <stop offset="50%"  stopColor="rgba(99,102,241,1)" />
            <stop offset="100%" stopColor="rgba(167,139,250,0)" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

// ─── Launch button ────────────────────────────────────────────────────

function LaunchButton({
  phase, completeness, disabled,
}: {
  phase: Phase; completeness: number; disabled: boolean;
}) {
  const label =
    phase === "launching" ? "AUTHORIZING…"
    : phase === "validated" ? "ACCESS GRANTED"
    :                         "AUTHORIZE";

  return (
    <motion.button
      type="submit"
      disabled={disabled}
      whileTap={!disabled ? { scale: 0.985 } : undefined}
      className={`auth-launch phase-${phase}`}
      aria-busy={phase === "launching"}
    >
      {/* Progress fill behind the label, mapped to credential completeness */}
      <motion.span
        className="auth-launch-fill"
        animate={{ scaleX: phase === "launching" || phase === "validated" ? 1 : completeness }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        style={{ originX: 0 }}
      />
      <span className="auth-launch-stripes" aria-hidden />
      <span className="auth-launch-inner">
        <span className="auth-launch-icon">
          <AnimatePresence mode="wait">
            {phase === "launching" ? (
              <motion.span key="spin" initial={{ rotate: -45, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 45, opacity: 0 }}>
                <I.refresh width={14} height={14} />
              </motion.span>
            ) : phase === "validated" ? (
              <motion.span key="ok" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>
                <I.bolt width={14} height={14} />
              </motion.span>
            ) : (
              <motion.span key="b" initial={{ y: 4, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}>
                <I.bolt width={14} height={14} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className="auth-launch-label">{label}</span>
        <span className="auth-launch-icon">
          <I.arrowRight width={14} height={14} />
        </span>
      </span>
    </motion.button>
  );
}
