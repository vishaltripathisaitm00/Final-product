"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  LineChart,
  ExternalLink,
  RefreshCw,
  Maximize2,
  Minimize2,
  AlertCircle,
} from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

/* Grafana Controller — embeds Grafana inside the GUI (no second tab).
   Defaults to http://localhost:3000 ; user can override. */

const STORAGE_KEY = "aether.grafana.url";
const DEFAULT_URL =
  process.env.NEXT_PUBLIC_GRAFANA_URL ?? "http://localhost:3000";

export default function GrafanaPage() {
  const [url, setUrl] = React.useState<string>(DEFAULT_URL);
  const [pending, setPending] = React.useState<string>(DEFAULT_URL);
  const [reachable, setReachable] = React.useState<"unknown" | "ok" | "down">("unknown");
  const [fullscreen, setFullscreen] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const iframeRef = React.useRef<HTMLIFrameElement>(null);

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setUrl(saved);
        setPending(saved);
      }
    } catch {}
  }, []);

  React.useEffect(() => {
    // Probe reachability (likely CORS-blocked on cross-origin, so no-cors)
    let alive = true;
    (async () => {
      try {
        await fetch(url, { method: "HEAD", mode: "no-cors" });
        if (alive) setReachable("ok");
      } catch {
        if (alive) setReachable("down");
      }
    })();
    return () => {
      alive = false;
    };
  }, [url, reloadKey]);

  const save = () => {
    setUrl(pending);
    try { localStorage.setItem(STORAGE_KEY, pending); } catch {}
  };

  const reload = () => {
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Grafana Controller"
        description="Embedded Grafana dashboards — observed inside Indrajāla, not a separate tab."
        icon={LineChart}
        actions={
          <>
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
        {/* URL configuration strip */}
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
          <Button size="sm" disabled={pending === url} onClick={save}>
            Apply
          </Button>
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
            <span
              className="size-1.5 rounded-full status-dot"
              style={{
                background:
                  reachable === "ok" ? "var(--success)" :
                  reachable === "down" ? "var(--destructive)" :
                                          "var(--warning)",
              }}
            />
            {reachable === "ok" ? "reachable" : reachable === "down" ? "unreachable" : "probing"}
          </div>
        </motion.div>

        {/* Embedded iframe */}
        <Card
          className={`overflow-hidden z-2 transition-all duration-300 ${
            fullscreen ? "h-[calc(100dvh-180px)]" : "h-[calc(100dvh-260px)]"
          } min-h-[480px]`}
        >
          <CardContent className="p-0 h-full relative">
            <iframe
              key={reloadKey}
              ref={iframeRef}
              src={url}
              className="w-full h-full border-0 bg-background"
              title="Grafana"
              referrerPolicy="no-referrer-when-downgrade"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              onLoad={() => setReachable("ok")}
              onError={() => setReachable("down")}
            />
            {reachable === "down" && (
              <div className="absolute inset-0 bg-background/95 flex items-center justify-center p-6">
                <div className="text-center max-w-sm">
                  <AlertCircle className="size-8 mx-auto text-destructive" />
                  <p className="mt-3 text-sm font-medium">Grafana not reachable</p>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    Start Grafana and ensure its <code className="font-mono text-[10px]">[security]</code> config allows iframe embedding (set <code className="font-mono text-[10px]">allow_embedding = true</code>).
                  </p>
                  <Button variant="outline" size="sm" className="mt-4" onClick={reload}>
                    <RefreshCw className="size-3.5" />
                    <span className="ml-1.5">Retry</span>
                  </Button>
                </div>
              </div>
            )}
            {reachable === "unknown" && (
              <div className="absolute inset-0 bg-background/40 flex items-center justify-center pointer-events-none">
                <Skeleton className="w-64 h-6" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
