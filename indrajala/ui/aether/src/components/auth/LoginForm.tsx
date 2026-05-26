import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, probeBackend } from "@/lib/api";
import { useAuth } from "@/lib/authStore";
import { useToasts, useUI } from "@/lib/store";
import { resolveVoiceProfile } from "@/lib/voice-config";
import { smartSpeak } from "@/lib/tts";

// Form validation schema via Zod
const loginSchema = z.object({
  email: z.string().min(1, "Identity Core ID is required").email("Please enter a valid Identity Core ID"),
  password: z.string().min(1, "Security Code is required"),
});

type LoginSchemaType = z.infer<typeof loginSchema>;

interface LoginFormProps {
  onShake: () => void;
  onSuccessGlow: () => void;
}

export function LoginForm({ onShake, onSuccessGlow }: LoginFormProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [backendBanner, setBackendBanner] = useState<string | null>(null);
  
  const setSession = useAuth((s) => s.setSession);
  const push = useToasts((s) => s.push);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<LoginSchemaType>({
    resolver: zodResolver(loginSchema as any) as any,
    defaultValues: { email: "", password: "" },
  });

  const emailVal = watch("email");
  const passwordVal = watch("password");

  // Authentication pipeline override
  const loginMutation = useMutation({
    mutationFn: async (data: LoginSchemaType) => {
      const probe = await probeBackend();
      if (!probe.ok) {
        setBackendBanner(probe.reason ?? "Sanctum backend offline");
        throw new Error(probe.reason ?? "Sanctum backend offline");
      }
      setBackendBanner(null);
      return api.login(data.email.trim(), data.password);
    },
    onSuccess: (session) => {
      onSuccessGlow();
      setSession(session);
      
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
      const safeRedirect = () => {
        if (!bannerShown) {
          bannerShown = true;
          push({ title: "Authorized", body: `Welcome back, ${name}`, tone: "ok" });
          setTimeout(() => navigate("/dashboard", { replace: true }), 400);
        }
      };

      // Redirect triggers
      setTimeout(safeRedirect, 2200);

      smartSpeak(message, {
        voicePreset,
        speakingRate: voiceRate,
        pitch: voicePitch,
        onStart: safeRedirect,
      }).then((ok) => {
        if (!ok) safeRedirect();
      });
    },
    onError: (err) => {
      onShake();
      push({
        title: "Access Denied",
        body: err instanceof Error ? err.message : "Invalid override credentials",
        tone: "err",
      });
    },
  });

  const onSubmit = (data: LoginSchemaType) => {
    loginMutation.mutate(data);
  };

  const handleQuickRole = (u: string, p: string) => {
    setValue("email", u);
    setValue("password", p);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full flex flex-col gap-6" noValidate>
      {/* Identity ID input wrapper */}
      <div className="relative w-full">
        <label
          className={`absolute left-4 top-1/2 -translate-y-1/2 text-sm text-[var(--sov-text-muted)] pointer-events-none transition-all duration-200 origin-left ${
            emailVal ? "-translate-y-9 scale-85 text-[var(--sov-cyan-400)] font-semibold" : ""
          }`}
        >
          Identity Core ID (Email)
        </label>
        <input
          type="email"
          disabled={loginMutation.isPending}
          {...register("email")}
          className={`w-full h-12 pl-4 pr-10 pt-4 pb-1 rounded-[var(--sov-radius,2px)] bg-black/40 border text-sm outline-none transition-all duration-200 ${
            errors.email
              ? "border-[var(--glass-border-error)] focus:ring-4 focus:ring-red-500/10"
              : "border-[var(--glass-border)] focus:border-[var(--glass-border-focus)] focus:ring-4 focus:ring-[#00f5ff]/10"
          }`}
          style={{
            color: "var(--sov-text-primary)",
            fontFamily: "var(--font-sovereign-body)",
          }}
        />
        {errors.email && (
          <span className="block mt-1 text-[11px] text-[#f87171] font-medium leading-relaxed">
            {errors.email.message}
          </span>
        )}
      </div>

      {/* Password code input wrapper */}
      <div className="relative w-full">
        <label
          className={`absolute left-4 top-1/2 -translate-y-1/2 text-sm text-[var(--sov-text-muted)] pointer-events-none transition-all duration-200 origin-left ${
            passwordVal ? "-translate-y-9 scale-85 text-[var(--sov-cyan-400)] font-semibold" : ""
          }`}
        >
          Security Code
        </label>
        <input
          type={showPassword ? "text" : "password"}
          disabled={loginMutation.isPending}
          {...register("password")}
          className={`w-full h-12 pl-4 pr-12 pt-4 pb-1 rounded-[var(--sov-radius,2px)] bg-black/40 border text-sm outline-none transition-all duration-200 ${
            errors.password
              ? "border-[var(--glass-border-error)] focus:ring-4 focus:ring-red-500/10"
              : "border-[var(--glass-border)] focus:border-[var(--glass-border-focus)] focus:ring-4 focus:ring-[#00f5ff]/10"
          }`}
          style={{
            color: "var(--sov-text-primary)",
            fontFamily: "var(--font-sovereign-code)",
          }}
        />
        <button
          type="button"
          disabled={loginMutation.isPending}
          onClick={() => setShowPassword(!showPassword)}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--sov-cyan-500)] hover:text-[var(--sov-cyan-400)] transition-colors min-w-[44px] min-height-[44px] flex items-center justify-center cursor-pointer outline-none"
        >
          {showPassword ? "Hide" : "Show"}
        </button>
        {errors.password && (
          <span className="block mt-1 text-[11px] text-[#f87171] font-medium leading-relaxed">
            {errors.password.message}
          </span>
        )}
      </div>

      {backendBanner && (
        <div className="rounded border border-[#f87171]/20 bg-[#f87171]/5 p-3 text-xs text-[#f87171] font-medium leading-relaxed">
          {backendBanner}
        </div>
      )}

      {/* Unlock primary submit button with Apple liquid sweeps shine */}
      <motion.button
        type="submit"
        disabled={loginMutation.isPending}
        whileHover={{ scale: 1.015 }}
        whileTap={{ scale: 0.985 }}
        className="relative w-full h-12 rounded-[var(--sov-radius,2px)] bg-[var(--sov-cyan-500)] hover:bg-[var(--sov-cyan-600)] active:bg-[var(--sov-cyan-500)] text-[var(--sov-text-inverse)] font-bold text-sm tracking-wide transition-all shadow-[var(--glass-shadow-glow)] flex items-center justify-center gap-2 outline-none cursor-pointer overflow-hidden disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loginMutation.isPending ? (
          <div className="w-5 h-5 border-2 border-[var(--sov-text-inverse)] border-t-transparent rounded-full animate-spin" />
        ) : (
          <>
            <span>Unlock Node</span>
            <span className="text-sm font-semibold">→</span>
          </>
        )}
        <div className="absolute top-0 left-[-100%] w-full h-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-all duration-1000 hover:left-[100%]" />
      </motion.button>

      {/* SSO Buttons block */}
      <div className="mt-2">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-px flex-1 bg-white/[0.08]" />
          <span className="text-[10px] font-bold text-[var(--sov-text-muted)] uppercase tracking-widest">
            Sovereign Enclaves
          </span>
          <div className="h-px flex-1 bg-white/[0.08]" />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[
            { label: "Admin Core", u: "admin@indrajala.io", p: "Admin!2026" },
            { label: "Operator Node", u: "operator@indrajala.io", p: "Operator!2026" },
            { label: "Super Enclave", u: "superadmin@indrajala.io", p: "SuperAdmin!2026" },
            { label: "Auditor Access", u: "viewer@indrajala.io", p: "Viewer!2026" },
          ].map((role) => (
            <button
              key={role.u}
              type="button"
              disabled={loginMutation.isPending}
              onClick={() => handleQuickRole(role.u, role.p)}
              className="h-10 px-3 rounded-[var(--sov-radius,2px)] border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.08] active:bg-white/[0.01] text-[10.5px] font-semibold text-[var(--sov-text-secondary)] hover:text-white transition-all text-left flex items-center justify-between outline-none cursor-pointer"
            >
              <span>{role.label}</span>
              <span className="text-white/25">→</span>
            </button>
          ))}
        </div>
      </div>
    </form>
  );
}
