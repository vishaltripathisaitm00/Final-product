import { LoginForm1 } from "./components/login-form-1";
import { Logo } from "@/components/logo";
import { SignInHero } from "./components/sign-in-hero";

export default function Page() {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.2fr_1fr]">
      {/* ── Hero panel (LHS on desktop) ───────────────────────────── */}
      <section className="hidden lg:flex relative overflow-hidden">
        <SignInHero />
      </section>

      {/* ── Sign-in panel (RHS on desktop / full on mobile) ───────── */}
      <section className="flex min-h-svh flex-col items-center justify-center gap-8 p-8 md:p-12 relative">
        {/* Subtle aurora wash on mobile only — desktop has the hero */}
        <div
          aria-hidden
          className="absolute inset-0 lg:hidden pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 80% 50% at 50% 0%, color-mix(in oklch, var(--apple-blue) 18%, transparent), transparent 60%)",
          }}
        />

        <div className="relative flex w-full max-w-sm flex-col gap-7">
          {/* Brand mark */}
          <a href="/dashboard" className="flex flex-col items-center gap-3 self-center group">
            <Logo size={56} />
            <span className="flex flex-col items-center gap-1">
              <span
                className="text-base font-semibold tracking-[0.22em] optical group-hover:opacity-90 transition-opacity"
                style={{ color: "var(--label)" }}
              >
                INDRAJ<span className="font-normal">Ā</span>LA
              </span>
              <span
                className="text-[10px] uppercase tracking-[0.28em] font-mono"
                style={{ color: "var(--tertiary-label)" }}
              >
                Sovereign Operations
              </span>
            </span>
          </a>

          <LoginForm1 />
        </div>

        <p
          className="relative text-[10px] uppercase tracking-[0.22em] font-mono"
          style={{ color: "var(--quaternary-label)" }}
        >
          Indrajāla © {new Date().getFullYear()} · Sovereign Operations
        </p>
      </section>
    </div>
  );
}
