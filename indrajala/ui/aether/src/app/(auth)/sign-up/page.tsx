import { SignupForm1 } from "./components/signup-form-1";
import { Logo } from "@/components/logo";
import Link from "next/link";

export default function SignUpPage() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10 relative">
      <div className="flex w-full max-w-sm flex-col gap-7 relative">
        <Link href="/" className="flex flex-col items-center gap-3 self-center group">
          <Logo size={56} />
          <span className="flex flex-col items-center gap-1">
            <span
              className="text-base font-semibold tracking-[0.22em] optical"
              style={{ color: "var(--label)" }}
            >
              INDRAJ<span className="font-normal">Ā</span>LA
            </span>
            <span
              className="text-[10px] uppercase tracking-[0.28em] font-mono"
              style={{ color: "var(--tertiary-label)" }}
            >
              Request operator access
            </span>
          </span>
        </Link>
        <SignupForm1 />
        <p
          className="text-center text-[10px] uppercase tracking-[0.22em] font-mono"
          style={{ color: "var(--quaternary-label)" }}
        >
          Indrajāla © {new Date().getFullYear()} · Sovereign Operations
        </p>
      </div>
    </div>
  );
}
