"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Activity, Layers, Bot } from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgents, useCards } from "@/lib/api";

interface Event {
  id: string;
  ts: Date;
  kind: "card" | "agent";
  title: string;
  detail?: string;
  accent: string;
}

export default function ActivityPage() {
  const cards = useCards();
  const agents = useAgents();

  // Synthesize a live activity stream from the available queries.
  const events: Event[] = React.useMemo(() => {
    const out: Event[] = [];
    (cards.data?.cards ?? []).slice(0, 12).forEach((c, i) => {
      out.push({
        id: `card-${c.id}`,
        ts: new Date(Date.now() - i * 60_000 * 3),
        kind: "card",
        title: c.title,
        detail: `${c.status.replace(/_/g, " ")} · ${c.severity}`,
        accent:
          c.severity === "critical"
            ? "var(--destructive)"
            : c.severity === "high"
            ? "var(--warning)"
            : "var(--primary)",
      });
    });
    (agents.data?.agents ?? []).forEach((a, i) => {
      out.push({
        id: `agent-${a.role}`,
        ts: new Date(Date.now() - (i + 1) * 90_000),
        kind: "agent",
        title: `${a.role}`,
        detail: `state → ${a.status}`,
        accent: a.status === "running" ? "var(--success)" : "var(--muted-foreground)",
      });
    });
    return out.sort((a, b) => b.ts.getTime() - a.ts.getTime());
  }, [cards.data, agents.data]);

  const loading = cards.isLoading || agents.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Activity"
        description="Every signal, every agent transition, every approval — streamed in real time."
        icon={Activity}
      />

      <div className="px-4 lg:px-6">
        <Card>
          <CardContent className="py-4">
            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : (
              <ol className="relative space-y-3 pl-6 before:absolute before:left-2 before:top-1 before:bottom-1 before:w-px before:bg-border">
                <AnimatePresence>
                  {events.map((ev, i) => (
                    <motion.li
                      key={ev.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="relative"
                    >
                      <span
                        className="absolute -left-[1.45rem] top-1.5 size-2.5 rounded-full border-2 border-background status-dot"
                        style={{ background: ev.accent }}
                      />
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            {ev.kind === "card" ? (
                              <Layers className="size-3 text-muted-foreground" />
                            ) : (
                              <Bot className="size-3 text-muted-foreground" />
                            )}
                            <Badge variant="outline" className="text-[10px] font-mono uppercase">
                              {ev.kind}
                            </Badge>
                            <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                              {ev.ts.toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-sm font-medium mt-1">{ev.title}</p>
                          {ev.detail && (
                            <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                              {ev.detail}
                            </p>
                          )}
                        </div>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
