import Link from "next/link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center relative">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_50%_at_50%_50%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_70%)]" />
        <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-mono">
          Aether · void
        </p>
        <h1 className="mt-3 text-7xl font-semibold tracking-tighter">404</h1>
        <p className="text-muted-foreground mt-2">This path is uncharted.</p>
        <Button asChild className="mt-6">
          <Link href="/dashboard">Return to command center</Link>
        </Button>
      </div>
    </div>
  );
}
