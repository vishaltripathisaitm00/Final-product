"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Brain, TrendingUp, Sparkles } from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLearningPatterns } from "@/lib/api";

export default function LearningPage() {
  const patterns = useLearningPatterns();

  // Compute auto-resolution gain from high-confidence patterns (>80%)
  const patternList = patterns.data?.patterns ?? [];
  const highConfCount = patternList.filter((p) => Number(p.confidence) > 0.8).length;
  const autoResGain = patternList.length > 0
    ? (highConfCount / patternList.length) * 25 // Each high-conf pattern contributes ~25% of max gain
    : 0;
  const autoResGainStr = autoResGain > 0 ? `+${autoResGain.toFixed(1)}%` : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Engine"
        description="The institutional memory. Every fix becomes a pattern. Every pattern raises the floor."
        icon={Brain}
      />

      <div className="px-4 lg:px-6 space-y-4">
        {/* Summary */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="py-4">
              <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                Patterns captured
              </p>
              <p className="text-2xl font-semibold tabular-nums mt-1">
                {patterns.data?.patterns.length ?? "—"}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4">
              <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                Avg confidence
              </p>
              <p className="text-2xl font-semibold tabular-nums mt-1 text-success">
                {patterns.data?.patterns.length
                  ? Math.round(
                      (patterns.data.patterns.reduce(
                        (a, p) => a + Number(p.confidence),
                        0
                      ) / patterns.data.patterns.length) * 100
                    ) + "%"
                  : "—"}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4">
              <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                Auto-resolution gain
              </p>
              <p className="text-2xl font-semibold tabular-nums mt-1 flex items-center gap-1.5">
                {autoResGain > 0 && <TrendingUp className="size-4 text-success" />}
                {autoResGainStr}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Pattern list */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="size-4" />
              Patterns
            </CardTitle>
          </CardHeader>
          <CardContent>
            {patterns.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-16" />
                ))}
              </div>
            ) : (
              <ul className="space-y-2">
                {patterns.data?.patterns.map((p, i) => {
                  const conf = Number(p.confidence);
                  return (
                    <motion.li
                      key={p.pattern_name + i}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="rounded-xl border bg-card/50 p-4 lift"
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{p.pattern_name}</p>
                          <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${conf * 100}%` }}
                              transition={{ duration: 0.8, delay: i * 0.05 + 0.2, ease: [0.16, 1, 0.3, 1] }}
                              className="h-full"
                              style={{
                                background:
                                  conf > 0.9
                                    ? "var(--success)"
                                    : conf > 0.7
                                    ? "var(--info)"
                                    : "var(--warning)",
                              }}
                            />
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className="font-mono tabular-nums"
                          style={{
                            borderColor:
                              conf > 0.9
                                ? "var(--success)"
                                : conf > 0.7
                                ? "var(--info)"
                                : "var(--warning)",
                            color:
                              conf > 0.9
                                ? "var(--success)"
                                : conf > 0.7
                                ? "var(--info)"
                                : "var(--warning)",
                          }}
                        >
                          {Math.round(conf * 100)}%
                        </Badge>
                      </div>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
