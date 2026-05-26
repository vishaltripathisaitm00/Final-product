"use client";

import { Bell, Check } from "lucide-react";
import { motion } from "framer-motion";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCards } from "@/lib/api";

export default function NotificationsPage() {
  const cards = useCards();

  const items = (cards.data?.cards ?? []).slice(0, 12).map((c, i) => ({
    id: c.id,
    title: c.title,
    severity: c.severity,
    when: `${(i + 1) * 4}m ago`,
    body: `${c.status.replace(/_/g, " ")} · ${c.affected_service ?? "—"}`,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="System-level alerts, approval requests, and operator-visible signals."
        icon={Bell}
        actions={
          <Button variant="outline" size="sm">
            <Check className="size-3.5" />
            <span className="ml-1.5">Mark all read</span>
          </Button>
        }
      />
      <div className="px-4 lg:px-6 space-y-2">
        {items.length === 0 ? (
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
