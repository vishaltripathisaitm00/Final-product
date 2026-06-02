import { headers } from "next/headers";
import { ArchDiagram } from "@/components/aether/arch-renderer";

interface PublicDiagram {
  id: string; title: string; description: string; dsl: string;
  category: string; tags: string[]; version: number; updatedAt: string;
}

async function fetchPublic(id: string): Promise<PublicDiagram | null> {
  const h = await headers();
  const host = h.get("host") || "localhost:5173";
  const proto = h.get("x-forwarded-proto") || "http";
  try {
    const r = await fetch(`${proto}://${host}/api/v1/diagrams/public/${id}`, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as PublicDiagram;
  } catch { return null; }
}

export default async function EmbedDiagramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await fetchPublic(id);

  if (!d) {
    return (
      <div className="min-h-screen flex items-center justify-center font-mono text-xs text-muted-foreground/60" style={{ background: "#0a0d14" }}>
        Diagram not available.
      </div>
    );
  }

  return (
    <div className="min-h-screen p-3" style={{ background: "#0a0d14" }}>
      <ArchDiagram dsl={d.dsl} />
      <div className="text-center text-[9px] font-mono text-muted-foreground/40 mt-2">
        {d.title} · Indrajāla Citra
      </div>
    </div>
  );
}
