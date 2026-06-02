import { headers } from "next/headers";
import { ArchDiagram } from "@/components/aether/arch-renderer";

interface PublicDiagram {
  id: string;
  title: string;
  description: string;
  dsl: string;
  category: string;
  tags: string[];
  version: number;
  updatedAt: string;
}

async function fetchPublic(id: string): Promise<PublicDiagram | { error: string }> {
  const h = await headers();
  const host = h.get("host") || "localhost:5173";
  const proto = h.get("x-forwarded-proto") || "http";
  const r = await fetch(`${proto}://${host}/api/v1/diagrams/public/${id}`, { cache: "no-store" });
  if (!r.ok) return { error: r.status === 403 ? "This diagram is not public." : "Not found." };
  return (await r.json()) as PublicDiagram;
}

export default async function PublicDiagramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await fetchPublic(id);

  if ("error" in d) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0a0d14" }}>
        <div className="text-center">
          <h1 className="text-2xl font-mono text-foreground/80 mb-2">{d.error}</h1>
          <p className="text-sm text-muted-foreground/60 font-mono">The owner must mark the diagram as published.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "#0a0d14" }}>
      <header className="px-6 py-4 border-b border-border/40 flex items-center justify-between">
        <div>
          <h1 className="text-base font-mono font-semibold tracking-wider uppercase text-foreground/90">{d.title}</h1>
          {d.description && <p className="text-xs text-muted-foreground/70 mt-1">{d.description}</p>}
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded bg-muted/30 text-muted-foreground/80">{d.category}</span>
          <span className="text-muted-foreground/50">v{d.version}</span>
          <span className="text-muted-foreground/50">{new Date(d.updatedAt).toLocaleDateString()}</span>
        </div>
      </header>
      <main className="flex-1 overflow-auto p-6">
        <ArchDiagram dsl={d.dsl} />
        <div className="mt-4 flex flex-wrap gap-1">
          {d.tags.map((t) => (
            <span key={t} className="px-2 py-0.5 rounded text-[10px] font-mono bg-muted/20 text-muted-foreground/70">#{t}</span>
          ))}
        </div>
      </main>
      <footer className="px-6 py-3 border-t border-border/40 text-[10px] font-mono text-muted-foreground/50 text-center">
        Generated with Indrajāla · Citra Architecture Studio
      </footer>
    </div>
  );
}
