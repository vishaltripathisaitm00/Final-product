import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Legal",
  description: "Privacy Policy and Terms of Service for INDRAJĀLA.",
};

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/sign-in" className="flex items-center gap-3 group">
            <Logo size={32} />
            <span
              className="text-sm font-semibold tracking-[0.18em] optical"
              style={{ color: "var(--label)" }}
            >
              INDRAJ<span className="font-normal">Ā</span>LA
            </span>
          </Link>
          <nav className="flex items-center gap-5 text-[11px] uppercase tracking-[0.18em] font-mono">
            <Link
              href="/legal/terms"
              className="hover:opacity-80 transition-opacity"
              style={{ color: "var(--secondary-label)" }}
            >
              Terms
            </Link>
            <Link
              href="/legal/privacy"
              className="hover:opacity-80 transition-opacity"
              style={{ color: "var(--secondary-label)" }}
            >
              Privacy
            </Link>
            <Link
              href="/sign-in"
              className="hover:opacity-80 transition-opacity"
              style={{ color: "var(--apple-blue)" }}
            >
              Sign in →
            </Link>
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12 md:py-16">
        {children}
      </main>

      <footer className="border-t mt-12">
        <div className="max-w-3xl mx-auto px-6 py-6 text-center">
          <p
            className="text-[10px] uppercase tracking-[0.22em] font-mono"
            style={{ color: "var(--quaternary-label)" }}
          >
            Indrajāla © {new Date().getFullYear()} · Sovereign Operations
          </p>
        </div>
      </footer>
    </div>
  );
}
