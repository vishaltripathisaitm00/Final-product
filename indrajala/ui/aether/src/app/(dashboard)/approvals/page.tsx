"use client";

import * as React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, Check, X, Clock, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCards,
  useApproveAction,
  useRejectAction,
} from "@/lib/api";

export default function ApprovalsPage() {
  const cards = useCards();
  const approve = useApproveAction();
  const reject = useRejectAction();

  // Cards awaiting approval
  const queue = (cards.data?.cards ?? []).filter(
    (c) => c.status === "awaiting_approval"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Gate"
        description="Human-in-the-loop oversight. Every consequential change passes through here."
        icon={ShieldCheck}
      />

      <div className="px-4 lg:px-6 space-y-4">
        {cards.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        ) : queue.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-16 text-center">
              <ShieldCheck className="size-8 mx-auto text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                No pending approvals. The swarm is operating within autonomy.
              </p>
            </CardContent>
          </Card>
        ) : (
          <AnimatePresence mode="popLayout">
            {queue.map((c, i) => (
              <motion.div
                key={c.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -40, scale: 0.96 }}
                transition={{ delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
              >
                <Card className="overflow-hidden relative">
                  <div className="absolute top-0 left-0 bottom-0 w-1 bg-warning" />
                  <CardContent className="py-5">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className="font-mono text-[10px]" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
                            <Clock className="size-3 mr-1" />
                            AWAITING APPROVAL
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {c.severity.toUpperCase()}
                          </Badge>
                          <span className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                            risk · {c.risk_score}
                          </span>
                        </div>
                        <Link href={`/cards/${c.id}`}>
                          <h3 className="mt-2 text-base font-semibold hover:text-primary transition-colors">
                            {c.title}
                          </h3>
                        </Link>
                        {c.affected_service && (
                          <p className="text-xs text-muted-foreground font-mono mt-1">
                            {c.affected_cluster ?? "—"} / {c.affected_namespace ?? "—"} / {c.affected_service}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={async () => {
                            try {
                              await reject.mutateAsync({ approvalId: c.id });
                              toast.success("Rejected");
                            } catch {
                              toast.error("Failed to reject");
                            }
                          }}
                          disabled={reject.isPending}
                        >
                          <X className="size-3.5" />
                          <span className="ml-1.5">Reject</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={async () => {
                            try {
                              await approve.mutateAsync(c.id);
                              toast.success("Approved — rollout dispatched");
                            } catch {
                              toast.error("Failed to approve");
                            }
                          }}
                          disabled={approve.isPending}
                          className="bg-success hover:bg-success/90 text-success-foreground"
                          style={{ background: "var(--success)", color: "var(--primary-foreground)" }}
                        >
                          <Check className="size-3.5" />
                          <span className="ml-1.5">Approve</span>
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
