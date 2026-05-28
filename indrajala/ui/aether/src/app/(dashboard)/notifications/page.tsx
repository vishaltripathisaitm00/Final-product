"use client";

import * as React from "react";
import { Bell, Check, RefreshCw } from "lucide-react";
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

export default function NotificationsPage() {
  const cards = useCards();
  const notif = useNotifications(50);
  const markAll = useMarkAllNotificationsRead();

  const realFeed: FeedItem[] = (notif.data?.items ?? []).map((n, i) => ({
    id: n.id,
    title: n.title ?? "Notification",
    severity: n.severity ?? "info",
    when: timeAgo(n.created_at) || `${(i + 1) * 4}m ago`,
    body: n.body ?? "",
  }));

  // Fall back to live card stream if the backend hasn't surfaced explicit
  // notifications yet — every open card is an operator-visible signal.
  const cardFeed: FeedItem[] = (cards.data?.cards ?? []).slice(0, 12).map((c, i) => ({
    id: c.id,
    title: c.title,
    severity: c.severity,
    when: `${(i + 1) * 4}m ago`,
    body: `${c.status.replace(/_/g, " ")} · ${c.affected_service ?? "—"}`,
  }));

  const items = realFeed.length > 0 ? realFeed : cardFeed;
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
      <div className="px-4 lg:px-6 space-y-2">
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
          items.map((n, i) => (
            <motion.div
              key={n.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.03 }}
            >
              <Card className="lift">
                <CardContent className="py-4 flex items-start gap-3">
                  <span
                    className="size-2 rounded-full mt-1.5 status-dot shrink-0"
                    style={{
                      background:
                        n.severity === "critical"
                          ? "var(--destructive)"
                          : n.severity === "high"
                          ? "var(--warning)"
                          : "var(--primary)",
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium truncate">{n.title}</p>
                      <Badge variant="outline" className="text-[10px] font-mono uppercase">
                        {n.severity}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                      {n.body}
                    </p>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                    {n.when}
                  </span>
                </CardContent>
              </Card>
            </motion.div>
          ))
        )}
      </div>
    </div>
  );
}
