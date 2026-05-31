"use client";

import * as React from "react";
import { Bell, Check, RefreshCw, Info } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useCards,
  useNotifications,
  useMarkAllNotificationsRead,
} from "@/lib/api";

type FeedItem = {
  id: string;
  title: string;
  severity: string;
  when: string;
  body: string;
  isCard?: boolean;
};

function timeAgo(iso?: string | null): string {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "—";
  const diff = Math.max(0, Date.now() - ts);
  const m = Math.round(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function sevColor(sev: string): string {
  if (sev === "critical") return "var(--destructive)";
  if (sev === "high")     return "var(--warning)";
  if (sev === "medium")   return "var(--info)";
  return "var(--primary)";
}

export default function NotificationsPage() {
  const cards = useCards();
  const notif = useNotifications(50);
  const markAll = useMarkAllNotificationsRead();

  const realFeed: FeedItem[] = (notif.data?.items ?? []).map((n) => ({
    id: n.id,
    title: n.title ?? "Notification",
    severity: n.severity ?? "info",
    when: timeAgo(n.created_at),
    body: n.body ?? "",
    isCard: false,
  }));

  const cardFeed: FeedItem[] = (cards.data?.cards ?? []).slice(0, 20).map((c) => ({
    id: c.id,
    title: c.title,
    severity: c.severity,
    when: timeAgo((c as Record<string, unknown>).created_at as string | undefined),
    body: `${c.status.replace(/_/g, " ")} · ${c.affected_service ?? "—"}`,
    isCard: true,
  }));

  const usingFallback = realFeed.length === 0 && cardFeed.length > 0;
  const items = usingFallback ? cardFeed : realFeed;
  const isLoading = notif.isLoading && cards.isLoading;

  const handleMarkAll = async () => {
    try {
      await markAll.mutateAsync();
      toast.success("All notifications marked as read");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Failed to mark read: ${msg}`);
    }
  };

  const handleRefresh = () => {
    notif.refetch();
    cards.refetch();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="System-level alerts, approval requests, and operator-visible signals."
        icon={Bell}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={notif.isFetching || cards.isFetching}
            >
              <RefreshCw
                className={`size-3.5 ${notif.isFetching || cards.isFetching ? "animate-spin" : ""}`}
              />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleMarkAll}
              disabled={markAll.isPending || items.length === 0}
            >
              <Check className="size-3.5" />
              <span className="ml-1.5">
                {markAll.isPending ? "Marking…" : "Mark all read"}
              </span>
            </Button>
          </div>
        }
      />

      <div className="px-4 lg:px-6 space-y-3">
        {/* Fallback notice — shown when no real notifications exist yet */}
        {usingFallback && (
          <div className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/20 px-3 py-2.5 text-sm text-muted-foreground">
            <Info className="size-4 shrink-0 mt-0.5" />
            <span>
              Showing active cards as signals — no explicit notifications have been surfaced yet.
              These update in real-time as the swarm acts on incidents.
            </span>
          </div>
        )}

        {isLoading ? (
          <Card className="border-dashed">
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              <Bell className="size-6 mx-auto mb-2 opacity-40 animate-pulse" />
              Loading notifications…
            </CardContent>
          </Card>
        ) : items.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              <Bell className="size-6 mx-auto mb-2 opacity-40" />
              You&apos;re all caught up.
            </CardContent>
          </Card>
        ) : (
          <div
            className="space-y-2"
            role="log"
            aria-live="polite"
            aria-label="Notification feed"
            aria-atomic="false"
            aria-relevant="additions text"
          >
            {items.map((n, i) => (
              <motion.div
                key={n.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.02 }}
              >
                <Card className="lift">
                  <CardContent className="py-4 flex items-start gap-3">
                    <span
                      className="size-2 rounded-full mt-1.5 shrink-0"
                      style={{ background: sevColor(n.severity) }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium truncate">{n.title}</p>
                        <Badge variant="outline" className="text-[10px] font-mono uppercase h-4 px-1.5">
                          {n.severity}
                        </Badge>
                        {n.isCard && (
                          <Badge variant="secondary" className="text-[10px] font-mono h-4 px-1.5">
                            card
                          </Badge>
                        )}
                      </div>
                      {n.body && (
                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                          {n.body}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono shrink-0">
                      {n.when}
                    </span>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
