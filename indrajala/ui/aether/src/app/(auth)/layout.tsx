import type { Metadata } from "next";
import { AuroraBackground } from "@/components/aether/aurora-bg";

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
      <AuroraBackground />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
