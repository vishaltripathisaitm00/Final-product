import { FormEvent, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from "framer-motion";
import { api, probeBackend } from "@/lib/api";
import { useAuth } from "@/lib/authStore";
import { useToasts, useUI } from "@/lib/store";
import { I } from "@/lib/icons";
import { Sigil } from "@/components/Sigil";
import { smartSpeak } from "@/lib/tts";
import { resolveVoiceProfile } from "@/lib/voice-config";

/* ─── Warp-Speed Star Field (Deep Space Theme) ───────────────────────────── */
function useWarpCanvas(ref: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    let raf = 0;
    const dpr = window.devicePixelRatio || 1;

    interface Star { x: number; y: number; z: number; pz: number; hue: number }
    let stars: Star[] = [];
    let cx = 0, cy = 0;

    const resize = () => {
      c.width = window.innerWidth * dpr;
      c.height = window.innerHeight * dpr;
      cx = c.width / 2;
      cy = c.height / 2;
      const n = Math.min(800, Math.floor(c.width * c.height / 2000));
      stars = Array.from({ length: n }, () => ({
        x: (Math.random() - 0.5) * c.width * 2,
        y: (Math.random() - 0.5) * c.height * 2,
        z: Math.random() * c.width,
        pz: 0,
        hue: 190 + Math.random() * 80,
      }));
      stars.forEach(s => { s.pz = s.z; });
    };
    resize();
    window.addEventListener("resize", resize);

    const speed = 4 * dpr;
    const draw = () => {
      ctx.fillStyle = "rgba(2,3,8,.15)";
      ctx.fillRect(0, 0, c.width, c.height);

      for (const s of stars) {
        s.pz = s.z;
        s.z -= speed;
        if (s.z < 1) {
          s.x = (Math.random() - 0.5) * c.width * 2;
          s.y = (Math.random() - 0.5) * c.height * 2;
          s.z = c.width;
          s.pz = s.z;
        }

        const sx = (s.x / s.z) * cx + cx;
        const sy = (s.y / s.z) * cy + cy;
        const px = (s.x / s.pz) * cx + cx;
        const py = (s.y / s.pz) * cy + cy;
        const size = Math.max(0, (1 - s.z / c.width) * 4 * dpr);
        const alpha = Math.min(1, (1 - s.z / c.width) * 2);

        ctx.strokeStyle = `hsla(${s.hue}, 85%, 75%, ${alpha * 0.4})`;
        ctx.lineWidth = size * 0.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();

        ctx.fillStyle = `hsla(${s.hue}, 100%, 85%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [ref]);
}

/* ─── Holographic Grid (Tron-like Floor) ─────────────────────────────────── */
function HoloGrid() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
      <div className="absolute left-0 right-0 bottom-0 h-[60%] perspective-[800px] perspective-origin-[50%_0%]">
        <div
          className="absolute inset-0 transform-style-3d rotate-x-[65deg] origin-top"
          style={{
            background: `
              linear-gradient(to bottom, rgba(77,196,255,0.15) 1px, transparent 1px),
              linear-gradient(to right, rgba(77,196,255,0.15) 1px, transparent 1px)
            `,
            backgroundSize: "80px 80px",
            animation: "grid-scroll 4s linear infinite",
            maskImage: "linear-gradient(to top, black 0%, transparent 85%)",
            WebkitMaskImage: "linear-gradient(to top, black 0%, transparent 85%)",
          }}
        />
      </div>
      <style>{`
        @keyframes grid-scroll {
          from { background-position: 0 0; }
          to { background-position: 0 80px; }
        }
      `}</style>
    </div>
  );
}

/* ─── Sci-Fi Rotating Orbits ─────────────────────────────────────────────── */
function TechRing({ size, duration, color, dash, reverse = false, delay = 0 }: {
  size: number; duration: number; color: string; dash: string; reverse?: boolean; delay?: number;
}) {
  return (
    <motion.div
      className="absolute pointer-events-none"
      style={{ width: size, height: size, left: "50%", top: "50%", marginLeft: -size / 2, marginTop: -size / 2 }}
      animate={{ rotate: reverse ? -360 : 360 }}
      transition={{ duration, repeat: Infinity, ease: "linear", delay }}
    >
      <svg viewBox="0 0 200 200" width={size} height={size}>
        <circle cx="100" cy="100" r="98" fill="none" stroke={color} strokeWidth="0.6" strokeDasharray={dash} opacity={0.3} />
      </svg>
    </motion.div>
  );
}

/* ─── Scanning Effect ────────────────────────────────────────────────────── */
function ScanLine() {
  return (
    <motion.div
      className="absolute left-0 right-0 h-[2px] pointer-events-none z-50 bg-gradient-to-r from-transparent via-[rgba(77,196,255,0.4)] to-transparent shadow-[0_0_20px_var(--sky)]"
      animate={{ top: ["-10%", "110%"] }}
      transition={{ duration: 5, repeat: Infinity, ease: "linear" }}
    />
  );
}

/* ─── Typing Terminal Effect ─────────────────────────────────────────────── */
function TerminalText({ text, delay = 0 }: { text: string; delay?: number }) {
  const [v, setV] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      let i = 0;
      const iv = setInterval(() => {
        setV(text.slice(0, i + 1));
        i++;
        if (i >= text.length) clearInterval(iv);
      }, 40);
      return () => clearInterval(iv);
    }, delay);
    return () => clearTimeout(t);
  }, [text, delay]);
  return <span className="font-mono">{v}<span className="animate-pulse">_</span></span>;
}

/* ─── Login Main ─────────────────────────────────────────────────────────── */
export function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const setSession = useAuth((s) => s.setSession);
  const push = useToasts((s) => s.push);
  const navigate = useNavigate();

  // 3D Tilt Logic
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const springX = useSpring(mouseX, { stiffness: 100, damping: 20 });
  const springY = useSpring(mouseY, { stiffness: 100, damping: 20 });
  const rotateX = useTransform(springY, [-300, 300], [10, -10]);
  const rotateY = useTransform(springX, [-300, 300], [-10, 10]);

  useWarpCanvas(canvasRef);
  useEffect(() => { const t = setTimeout(() => setInitialized(true), 500); return () => clearTimeout(t); }, []);

  const [backendBanner, setBackendBanner] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    probeBackend().then((p) => {
      if (cancelled) return;
      setBackendBanner(p.ok ? null : (p.reason ?? "Backend offline"));
    });
    return () => { cancelled = true; };
  }, []);

  const login = useMutation({
    mutationFn: async () => {
      // Pre-flight: confirm the BFF is reachable so we surface a useful error
      // instead of a 12-second spinner.
      const probe = await probeBackend();
      if (!probe.ok) throw new Error(probe.reason ?? "Backend offline");
      return api.login(username.trim(), password);
    },
    onSuccess: (session) => {
      setSession(session);
      navigate("/dashboard", { replace: true });
      const { voicePreset, voiceRate, voicePitch } = useUI.getState();
      const profile = resolveVoiceProfile(voicePreset);
      const isMale = profile.gender === "male";
      const isHindi = profile.locale.startsWith("hi");
      const name = session.user.display_name ?? session.user.username;
      
      let message = "";
      if (isHindi) {
        message = isMale
          ? `[EMOTION: serious] प्रणाम, ${name}। मैं नारद हूँ। इंद्रजाल के ब्रह्मांडीय सूत्र संरेखित हैं और आपके आदेश की प्रतीक्षा कर रहे हैं।`
          : `[EMOTION: warm] प्रणाम, ${name}। मैं तिलोत्तमा हूँ। इंद्रजाल का दिव्य जाल पूरी तरह से बुना जा चुका है और आपके मार्गदर्शन के लिए तैयार है।`;
      } else {
        message = isMale
          ? `[EMOTION: serious] Pranam, ${name}. I am Narad. The cosmic threads of Indrajala are aligned and await your command.`
          : `[EMOTION: warm] Pranam, ${name}. I am Tilottama. The divine net of Indrajala is perfectly woven and ready for your guidance.`;
      }
        
      let bannerShown = false;
      const safeShowBanner = () => {
        if (!bannerShown) {
          bannerShown = true;
          push({ title: "Authorized", body: `Welcome, ${name}`, tone: "ok" });
        }
      };

      // Fallback: show banner if audio is very slow to load
      setTimeout(safeShowBanner, 2500);

      smartSpeak(message, {
        voicePreset,
        speakingRate: voiceRate,
        pitch: voicePitch,
        onStart: safeShowBanner,
      }).then((ok) => {
        if (!ok) safeShowBanner();
      });
    },
    onError: (err) => {
      push({ title: "Access Denied", body: err instanceof Error ? err.message : "Invalid override credentials", tone: "err" });
    },
  });

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left - rect.width / 2);
    mouseY.set(e.clientY - rect.top - rect.height / 2);
  };

  const submit = (e: FormEvent) => { e.preventDefault(); if (username.trim() && password) login.mutate(); };
  const fill = (u: string, p: string) => { setUsername(u); setPassword(p); };

  return (
    <div 
      className="relative min-h-dvh overflow-hidden bg-[#020308] text-ink selection:bg-[var(--sky-soft)]"
      onMouseMove={handleMouseMove}
    >
      {/* Background Layers */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-80" />
      <HoloGrid />
      <div className="absolute inset-0 bg-radial-vignette pointer-events-none" style={{ background: "radial-gradient(circle at 50% 40%, transparent 0%, rgba(2,3,8,0.4) 40%, rgba(2,3,8,0.95) 90%)" }} />
      
      {/* HUD Elements */}
      <div className="absolute top-8 left-10 hidden lg:block opacity-40 font-mono text-[10px] tracking-widest text-[var(--sky)] uppercase">
        <div className="flex items-center gap-3">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--sky)] animate-pulse" />
          Neural Link: Established
        </div>
        <div className="mt-2 ml-4">Secure Core: v3.2.0-indrajala</div>
        <div className="mt-1 ml-4">Encryption: AES-4096 Quantum-Resistant</div>
      </div>

      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center p-6">
        <AnimatePresence>
          {initialized && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.8, filter: "blur(20px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex flex-col items-center"
            >
              {/* Sci-Fi Rings */}
              <TechRing size={260} duration={40} color="var(--sky)" dash="4 12" />
              <TechRing size={320} duration={60} color="var(--violet)" dash="2 16" reverse />
              <TechRing size={380} duration={80} color="var(--mint)" dash="8 20" />
              
              <div className="mb-6 relative z-10">
                <Sigil size={110} />
              </div>

              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8 }}
                className="text-center mb-8"
              >
                <h1 className="font-display font-black text-3xl tracking-[0.4em] text-[#f4f7ff] drop-shadow-neon uppercase">
                  Indraj<span className="text-[var(--gold)]">ā</span>la
                </h1>
                <div className="mt-3 h-[1px] w-48 mx-auto bg-gradient-to-r from-transparent via-[var(--sky)] to-transparent" />
                <div className="mt-3 text-[10px] tracking-[0.6em] text-[var(--sky)] opacity-70 uppercase font-mono">
                  <TerminalText text="Initializing Aether.OS // Sanctum_Protocol" delay={1200} />
                </div>
              </motion.div>

              {/* Login Card with 3D Tilt */}
              <motion.form
                style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
                initial={{ opacity: 0, y: 40, perspective: 1000 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1.2, duration: 1, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={submit}
                className="relative w-full max-w-[440px] rounded-[32px] p-1 group"
              >
                {/* Neon Border Glow */}
                <div className="absolute inset-0 rounded-[32px] bg-gradient-to-br from-[var(--sky)] via-[var(--violet)] to-[var(--mint)] opacity-20 blur-xl group-hover:opacity-40 transition-opacity" />
                
                <div className="relative glass-hi rounded-[31px] border border-[rgba(255,255,255,0.08)] bg-[rgba(10,14,30,0.85)] backdrop-blur-[60px] p-8 overflow-hidden">
                  <ScanLine />
                  
                  {/* Internal Shimmer */}
                  <motion.div 
                    className="absolute inset-0 pointer-events-none opacity-5 bg-gradient-to-tr from-transparent via-white to-transparent"
                    animate={{ backgroundPosition: ["-200% -200%", "200% 200%"] }}
                    transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
                  />

                  <div className="relative z-10 flex flex-col gap-6">
                    <div className="space-y-4">
                      <div className="relative">
                        <label className="block text-[9px] font-mono tracking-[0.3em] text-[var(--sky)] uppercase mb-2 ml-1">Auth_ID</label>
                        <input
                          className="input w-full bg-[rgba(2,3,8,0.5)] border-[rgba(77,196,255,0.15)] focus:border-[var(--sky)] focus:ring-4 focus:ring-[rgba(77,196,255,0.1)] transition-all font-mono text-sm"
                          value={username}
                          onChange={e => setUsername(e.target.value)}
                          placeholder="ROOT_ACCESS"
                        />
                      </div>
                      <div className="relative">
                        <label className="block text-[9px] font-mono tracking-[0.3em] text-[var(--sky)] uppercase mb-2 ml-1">Key_Sequence</label>
                        <div className="relative">
                          <input
                            type={showPassword ? "text" : "password"}
                            className="input w-full bg-[rgba(2,3,8,0.5)] border-[rgba(77,196,255,0.15)] focus:border-[var(--sky)] focus:ring-4 focus:ring-[rgba(77,196,255,0.1)] transition-all font-mono text-sm pr-12"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            placeholder="********"
                          />
                          <button 
                            type="button" 
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[var(--sky)] opacity-50 hover:opacity-100 font-mono"
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? "HIDE" : "SHOW"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {backendBanner && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-[11px] font-mono text-amber-200 leading-relaxed">
                        ⚠ {backendBanner}
                      </div>
                    )}

                    <motion.button
                      disabled={login.isPending}
                      whileHover={{ scale: 1.02, boxShadow: "0 0 30px rgba(77,196,255,0.4)" }}
                      whileTap={{ scale: 0.98 }}
                      className="btn-primary w-full py-4 rounded-2xl flex items-center justify-center gap-3 relative overflow-hidden group/btn"
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover/btn:animate-shimmer" />
                      <I.bolt className="w-4 h-4" />
                      <span className="font-mono text-xs tracking-[0.4em] font-bold">
                        {login.isPending ? "VALIDATING..." : "ENTER_AEON"}
                      </span>
                    </motion.button>

                    <div className="grid grid-cols-2 gap-3 mt-2">
                      {[
                        { l: "Admin", u: "admin", p: "Admin!2026" },
                        { l: "Viewer", u: "viewer", p: "Viewer!2026" },
                        { l: "Operator", u: "operator", p: "Operator!2026" },
                        { l: "Super", u: "superadmin", p: "SuperAdmin!2026" }
                      ].map((r) => (
                        <button
                          key={r.u}
                          type="button"
                          onClick={() => fill(r.u, r.p)}
                          className="px-3 py-2 rounded-xl border border-[rgba(77,196,255,0.08)] bg-white/5 hover:bg-[var(--sky-soft)] hover:border-[var(--sky-soft)] text-[9px] font-mono tracking-widest text-[var(--text-muted)] hover:text-white transition-all text-left"
                        >
                          <span className="text-[var(--sky)] opacity-50 mr-1">&gt;</span> {r.l}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.form>

              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.3 }}
                transition={{ delay: 2 }}
                className="mt-12 font-mono text-[8px] tracking-[0.8em] text-[var(--sky)] uppercase"
              >
                Quantum Safe Protocol // Sanctum Core Active
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
