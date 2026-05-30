"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LineChart,
  ExternalLink,
  RefreshCw,
  Maximize2,
  Minimize2,
  AlertCircle,
  Copy,
  CheckCircle2,
  Terminal,
  Search,
  Download,
  Sparkles,
  LayoutDashboard,
  Loader2,
  Brain,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGrafanaConfig, useSetGrafanaConfig } from "@/lib/api";

/* Grafana Controller — embeds Grafana inside the GUI (no second tab).
   Persists endpoint to the BFF so every operator shares one Grafana target,
   with a local fallback to NEXT_PUBLIC_GRAFANA_URL (set by start.sh). */

const DEFAULT_URL =
  process.env.NEXT_PUBLIC_GRAFANA_URL ?? "http://localhost:3000";

const DOCKER_CMD = `docker run -d --rm \\
  --name indrajala-grafana \\
  -p 3000:3000 \\
  -e GF_AUTH_ANONYMOUS_ENABLED=true \\
  -e GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer \\
  -e GF_SECURITY_ALLOW_EMBEDDING=true \\
  -e GF_SECURITY_COOKIE_SAMESITE=disabled \\
  -e GF_USERS_DEFAULT_THEME=dark \\
  grafana/grafana:11.3.0`;

export default function GrafanaPage() {
  const [url, setUrl] = React.useState<string>(DEFAULT_URL);
  const [pending, setPending] = React.useState<string>(DEFAULT_URL);
  const [reachable, setReachable] = React.useState<"unknown" | "ok" | "down">("unknown");
  const [fullscreen, setFullscreen] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [retrySec, setRetrySec] = React.useState<number | null>(null);

  const cfg = useGrafanaConfig();
  const setCfg = useSetGrafanaConfig();

  // Hydrate from backend; the BFF is the source of truth so every operator
  // sees the same Grafana endpoint.
  React.useEffect(() => {
    const remote = cfg.data?.url;
    if (remote && typeof remote === "string") {
      setUrl(remote);
      setPending(remote);
    }
  }, [cfg.data?.url]);

  // Active probe — checks via BFF proxy (same-origin, reliable result)
  React.useEffect(() => {
    let alive = true;
    let stop = false;

    const probe = async () => {
      try {
        const r = await fetch(`/api/v1/grafana/health`, {
          method: "GET",
          cache: "no-store",
        });
        if (alive) setReachable(r.ok || r.status < 500 ? "ok" : "down");
      } catch {
        if (alive) setReachable("down");
      }
    };

    setReachable("unknown");
    probe();
    const i = setInterval(() => { if (!stop) probe(); }, 8_000);
    return () => { alive = false; stop = true; clearInterval(i); };
  }, [reloadKey]);

  // Auto-retry countdown when down
  React.useEffect(() => {
    if (reachable !== "down") {
      setRetrySec(null);
      return;
    }
    setRetrySec(10);
    const i = setInterval(() => {
      setRetrySec((s) => {
        if (s === null) return null;
        if (s <= 1) {
          setReloadKey((k) => k + 1);
          return 10;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(i);
  }, [reachable]);

  const save = async () => {
    try {
      await setCfg.mutateAsync({ url: pending, enabled: true });
      setUrl(pending);
      toast.success("Grafana endpoint saved");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to save: ${msg}`);
    }
  };

  const [provisioning, setProvisioning] = React.useState(false);
  const reprovision = async () => {
    setProvisioning(true);
    try {
      const r = await fetch("/api/v1/grafana/provision/init", { method: "POST" });
      const d = await r.json() as { ok?: boolean; message?: string };
      if (r.ok) toast.success(d.message ?? "Dashboards provisioned");
      else toast.error("Provision failed — check BFF logs");
    } catch {
      toast.error("Could not reach BFF");
    } finally {
      setProvisioning(false);
      setReloadKey((k) => k + 1);
    }
  };

  const reload = () => setReloadKey((k) => k + 1);

  const copyCmd = () => {
    navigator.clipboard.writeText(DOCKER_CMD);
    toast.success("Command copied — paste in a terminal");
  };

  const statusColor =
    reachable === "ok" ? "var(--success)" :
    reachable === "down" ? "var(--destructive)" :
                           "var(--warning)";
  const statusLabel =
    reachable === "ok" ? "reachable" :
    reachable === "down" ? "unreachable" :
                           "probing";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Metrics Console"
        description="Embedded observability dashboards — metrics, logs, and traces inside Indrajāla."
        icon={LineChart}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={reprovision} disabled={provisioning}>
              {provisioning
                ? <><RefreshCw className="size-3.5 animate-spin" /><span className="ml-1.5 hidden sm:inline">Provisioning…</span></>
                : <><CheckCircle2 className="size-3.5" /><span className="ml-1.5 hidden sm:inline">Re-Provision</span></>
              }
            </Button>
            <Button variant="outline" size="sm" onClick={reload}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Reload</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFullscreen((v) => !v)}>
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              <span className="ml-1.5 hidden sm:inline">{fullscreen ? "Exit" : "Full"}</span>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <a href={url} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" />
                <span className="ml-1.5 hidden sm:inline">Open</span>
              </a>
            </Button>
          </>
        }
      />

      <div className={`px-4 lg:px-6 ${fullscreen ? "lg:px-2" : ""}`}>
        {/* Status strip */}
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-end gap-3 flex-wrap mb-3"
        >
          <div className="space-y-1 flex-1 min-w-[280px]">
            <Label className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
              Grafana endpoint
            </Label>
            <Input
              value={pending}
              onChange={(e) => setPending(e.target.value)}
              placeholder="http://localhost:3000"
              className="font-mono text-xs"
            />
          </div>
          <Button
            size="sm"
            disabled={pending === url || setCfg.isPending}
            onClick={save}
          >
            {setCfg.isPending ? "Saving…" : "Apply"}
          </Button>
          <Badge
            variant="outline"
            className="font-mono text-[10px] uppercase h-7 gap-1.5 px-2.5"
            style={{ borderColor: statusColor, color: statusColor }}
          >
            <span className="size-1.5 rounded-full status-dot" style={{ background: statusColor }} />
            {statusLabel}
            {retrySec !== null && reachable === "down" && (
              <span className="text-muted-foreground/80">· retry in {retrySec}s</span>
            )}
          </Badge>
        </motion.div>

        {/* Embedded iframe area */}
        <Card
          className={`overflow-hidden z-2 transition-all duration-300 relative ${
            fullscreen ? "h-[calc(100dvh-180px)]" : "h-[calc(100dvh-260px)]"
          } min-h-[480px]`}
        >
          <CardContent className="p-0 h-full relative">
            <iframe
              key={reloadKey}
              src={`/api/v1/grafana/`}
              className="w-full h-full border-0 bg-background"
              title="Grafana"
              referrerPolicy="no-referrer-when-downgrade"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            />

            <AnimatePresence>
              {reachable === "down" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-background/95 backdrop-blur-sm flex items-center justify-center p-6 z-10"
                >
                  <div className="max-w-md w-full space-y-5">
                    <div className="text-center">
                      <div className="size-12 mx-auto rounded-full bg-destructive/10 flex items-center justify-center">
                        <AlertCircle className="size-6 text-destructive" />
                      </div>
                      <h3 className="mt-3 text-base font-semibold">Grafana not reachable</h3>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                        Indrajāla can&apos;t reach Grafana at <code className="font-mono text-[11px]">{url}</code>. Most often this means the container isn&apos;t running on this machine yet.
                      </p>
                    </div>

                    {/* Quick fix card */}
                    <div className="rounded-xl border bg-card/60 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground">
                          Quickest fix
                        </p>
                        <Badge variant="outline" className="font-mono text-[9px] h-4 px-1.5">
                          one-line
                        </Badge>
                      </div>
                      <p className="text-xs text-foreground/90 leading-relaxed">
                        Re-run the Indrajāla launcher and it will start Grafana on port 3000 for you with iframe embedding enabled:
                      </p>
                      <pre className="font-mono text-[11px] bg-background/80 border rounded-lg px-2.5 py-1.5">
                        ./start.sh
                      </pre>
                    </div>

                    {/* Manual fallback */}
                    <div className="rounded-xl border bg-card/60 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground flex items-center gap-1.5">
                          <Terminal className="size-3" /> Or run docker manually
                        </p>
                        <Button variant="ghost" size="sm" className="h-6 text-[10px] gap-1" onClick={copyCmd}>
                          <Copy className="size-3" />
                          Copy
                        </Button>
                      </div>
                      <pre className="font-mono text-[10px] bg-background/80 border rounded-lg px-2.5 py-2 overflow-x-auto leading-relaxed">
{DOCKER_CMD}
                      </pre>
                      <p className="text-[10px] text-muted-foreground">
                        Needs Docker installed. Default login: <code className="font-mono">admin / admin</code>, or anonymous Viewer is enabled above so login is optional.
                      </p>
                    </div>

                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <Button variant="outline" size="sm" onClick={reload}>
                        <RefreshCw className="size-3.5" />
                        <span className="ml-1.5">Retry now {retrySec !== null && `(${retrySec}s)`}</span>
                      </Button>
                      <Button size="sm" asChild>
                        <a href={url} target="_blank" rel="noreferrer">
                          <ExternalLink className="size-3.5" />
                          <span className="ml-1.5">Open in new tab</span>
                        </a>
                      </Button>
                    </div>
                  </div>
                </motion.div>
              )}
              {reachable === "unknown" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-background/40 flex items-center justify-center pointer-events-none"
                >
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-full glass border">
                    <RefreshCw className="size-3 animate-spin text-muted-foreground" />
                    <span className="text-[11px] uppercase tracking-wider font-mono text-muted-foreground">
                      probing grafana…
                    </span>
                  </div>
                </motion.div>
              )}
              {reachable === "ok" && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: 0.2 }}
                  className="absolute top-3 right-3 z-10"
                >
                  <Badge
                    variant="outline"
                    className="font-mono text-[9px] uppercase h-5 gap-1 px-1.5 backdrop-blur-md bg-card/60"
                    style={{ borderColor: "var(--success)", color: "var(--success)" }}
                  >
                    <CheckCircle2 className="size-2.5" />
                    live
                  </Badge>
                </motion.div>
              )}
            </AnimatePresence>
          </CardContent>
        </Card>

        {/* ── Catalog + AI Dashboard Creator ── */}
        <div className="mt-4">
          <Tabs defaultValue="catalog">
            <TabsList className="bg-white/5 border border-white/10">
              <TabsTrigger value="catalog" className="gap-2 text-xs">
                <Search className="size-3.5" />Community Catalog
              </TabsTrigger>
              <TabsTrigger value="ai" className="gap-2 text-xs">
                <Brain className="size-3.5" />AI Dashboard Creator
              </TabsTrigger>
              <TabsTrigger value="mine" className="gap-2 text-xs">
                <LayoutDashboard className="size-3.5" />My Dashboards
              </TabsTrigger>
            </TabsList>

            {/* Community Catalog */}
            <TabsContent value="catalog" className="mt-3">
              <CatalogPanel />
            </TabsContent>

            {/* AI Creator */}
            <TabsContent value="ai" className="mt-3">
              <AiDashboardPanel />
            </TabsContent>

            {/* My Dashboards */}
            <TabsContent value="mine" className="mt-3">
              <MyDashboardsPanel onReload={reload} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

// ── Community Catalog ─────────────────────────────────────────────────────────
function CatalogPanel() {
  const [q, setQ] = React.useState("kubernetes");
  const [search, setSearch] = React.useState("kubernetes");
  const [items, setItems] = React.useState<CatalogItem[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState<number | null>(null);

  interface CatalogItem { id: number; slug: string; name: string; description: string; downloads: number; }

  const fetchCatalog = async (query: string) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/v1/grafana/catalog/search?q=${encodeURIComponent(query)}&pageSize=12`);
      const d = await r.json() as { items?: CatalogItem[]; ok?: boolean };
      setItems(d.items ?? []);
    } catch { toast.error("Failed to fetch catalog"); }
    finally { setLoading(false); }
  };

  React.useEffect(() => { fetchCatalog(search); }, [search]);

  const importDash = async (id: number, name: string) => {
    setImporting(id);
    try {
      const r = await fetch(`/api/v1/grafana/catalog/import/${id}`, { method: "POST" });
      const d = await r.json() as { ok?: boolean; url?: string; error?: string };
      if (d.ok) toast.success(`"${name}" imported — opening…`, { action: { label: "Open", onClick: () => window.open(`/api/v1/grafana${d.url ?? ""}`, "_blank") } });
      else toast.error(d.error ?? "Import failed");
    } catch { toast.error("Import failed"); }
    finally { setImporting(null); }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="kubernetes, node exporter, postgres…"
          className="bg-white/5 border-white/10 text-sm flex-1"
          onKeyDown={(e) => e.key === "Enter" && setSearch(q)} />
        <Button size="sm" onClick={() => setSearch(q)} disabled={loading} variant="outline" className="border-white/10">
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
        </Button>
      </div>
      {loading && <div className="text-xs text-muted-foreground animate-pulse">Fetching from Grafana community…</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((item) => (
          <Card key={item.id} className="bg-white/3 border-white/10 hover:border-white/20 transition-colors">
            <CardContent className="pt-4 pb-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-foreground leading-tight">{item.name}</p>
                <Badge variant="outline" className="text-[9px] border-white/10 shrink-0">#{item.id}</Badge>
              </div>
              <p className="text-xs text-muted-foreground line-clamp-2">{item.description || "Community dashboard"}</p>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-muted-foreground font-mono">{(item.downloads ?? 0).toLocaleString()} downloads</span>
                <Button size="sm" variant="outline" className="h-7 text-xs border-violet-500/20 text-violet-300 hover:bg-violet-500/10"
                  onClick={() => importDash(item.id, item.name)} disabled={importing === item.id}>
                  {importing === item.id ? <Loader2 className="size-3 animate-spin mr-1" /> : <Download className="size-3 mr-1" />}
                  Import
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        {!loading && items.length === 0 && (
          <div className="col-span-3 text-center py-8 text-sm text-muted-foreground">No results — try a different search term</div>
        )}
      </div>
    </div>
  );
}

// ── AI Dashboard Creator ──────────────────────────────────────────────────────
function AiDashboardPanel() {
  const [prompt, setPrompt] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const [steps, setSteps] = React.useState<string[]>([]);
  const [result, setResult] = React.useState<{ uid?: string; url?: string; ok?: boolean } | null>(null);

  const create = async () => {
    if (!prompt.trim()) return;
    setStreaming(true);
    setSteps([]);
    setResult(null);
    try {
      const res = await fetch("/api/v1/grafana/ai/create-dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: prompt, title: title || undefined }),
      });
      const reader = res.body?.getReader();
      const dec = new TextDecoder();
      if (!reader) return;
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6)) as { type: string; inference?: string; summary?: string; ok?: boolean; uid?: string; url?: string };
            if (ev.type === "neural_reasoning" && ev.inference) setSteps((p) => [...p.slice(-8), ev.inference!]);
            if (ev.type === "neural_plan") setSteps((p) => [...p.slice(-8), "Planning dashboard structure…"]);
            if (ev.type === "grafana_dashboard_provisioned") setResult({ ok: ev.ok, uid: ev.uid, url: ev.url });
          } catch { /* skip */ }
        }
      }
    } catch { toast.error("AI creation failed"); }
    finally { setStreaming(false); }
  };

  return (
    <Card className="bg-white/3 border-white/10">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Sparkles className="size-4 text-violet-400" />Describe Your Dashboard
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Dashboard Title (optional)</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Production API Overview"
            className="bg-white/5 border-white/10 text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">What do you want to monitor?</Label>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Show me CPU and memory usage, request rate, P95 latency, and error rate for all platforms. Use time series charts with 30s auto-refresh."
            className="w-full min-h-[100px] rounded-lg border border-white/10 bg-white/5 p-3 text-sm resize-y focus:outline-none focus:ring-1 focus:ring-violet-500/40"
          />
        </div>
        <Button onClick={create} disabled={streaming || !prompt.trim()} className="bg-violet-600 hover:bg-violet-500 text-white">
          {streaming ? <><Loader2 className="size-4 mr-2 animate-spin" />Creating…</> : <><Brain className="size-4 mr-2" />Create with AI</>}
        </Button>

        {steps.length > 0 && (
          <div className="rounded-lg border border-white/10 bg-black/20 p-3 space-y-1 max-h-48 overflow-y-auto">
            {steps.map((s, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                <span className="text-violet-400 shrink-0">→</span>{s}
              </div>
            ))}
          </div>
        )}

        {result && (
          <div className={`rounded-lg border p-3 flex items-center gap-3 text-sm ${result.ok ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300" : "border-red-500/30 bg-red-500/5 text-red-300"}`}>
            {result.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertCircle className="size-4 shrink-0" />}
            {result.ok ? "Dashboard created and provisioned in Grafana!" : "Could not provision dashboard — check AI response for JSON"}
            {result.ok && result.url && (
              <a href={`/api/v1/grafana${result.url}`} target="_blank" rel="noreferrer" className="ml-auto">
                <ExternalLink className="size-4" />
              </a>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── My Dashboards ─────────────────────────────────────────────────────────────
function MyDashboardsPanel({ onReload }: { onReload: () => void }) {
  const [dashboards, setDashboards] = React.useState<DashItem[]>([]);
  const [loading, setLoading] = React.useState(false);

  interface DashItem { uid: string; title: string; url: string; type: string; tags?: string[] }

  const fetch_ = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/v1/grafana/dashboards");
      const d = await r.json() as { ok?: boolean; dashboards?: DashItem[] };
      setDashboards(d.dashboards ?? []);
    } catch { /* grafana may be down */ }
    finally { setLoading(false); }
  };

  React.useEffect(() => { fetch_(); }, []);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" className="border-white/10" onClick={fetch_} disabled={loading}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        </Button>
        <span className="text-xs text-muted-foreground">{dashboards.length} dashboard{dashboards.length !== 1 ? "s" : ""} in Grafana</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {dashboards.map((d) => (
          <Card key={d.uid} className="bg-white/3 border-white/10 hover:border-white/20 transition-colors">
            <CardContent className="pt-4 pb-3 space-y-2">
              <p className="text-sm font-medium">{d.title}</p>
              <div className="flex items-center justify-between">
                <div className="flex gap-1 flex-wrap">
                  {(d.tags ?? []).slice(0, 3).map((t) => (
                    <Badge key={t} variant="outline" className="text-[9px] border-violet-500/20 text-violet-300">{t}</Badge>
                  ))}
                </div>
                <Button size="sm" variant="ghost" asChild className="h-7 text-xs">
                  <a href={`/api/v1/grafana${d.url}`} target="_blank" rel="noreferrer" onClick={onReload}>
                    <ExternalLink className="size-3 mr-1" />Open
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        {!loading && dashboards.length === 0 && (
          <div className="col-span-3 text-center py-8 text-sm text-muted-foreground">No dashboards yet — import from catalog or create with AI</div>
        )}
      </div>
    </div>
  );
}
