import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Authentication",
  description: "Enter the Aether — autonomous incident command.",
};

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      {/* Ambient gradient backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_70%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_120%,color-mix(in_oklch,var(--info)_12%,transparent),transparent_60%)]" />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
