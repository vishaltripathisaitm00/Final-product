"use client";

import * as React from "react";
import { BarChart3, TrendingUp, DollarSign, Zap, Clock, Star, Library, Trash2, Download } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { usePrompts } from "@/lib/api/aiFeatures";

interface FeedbackEntry { messageId: string; content: string; reason: string; at: string }
type RatingMap = Record<string, "up" | "down">;

export default function AiAnalyticsPage() {
  const prompts = usePrompts();
  const [ratings, setRatings] = React.useState<RatingMap>({});
  const [feedback, setFeedback] = React.useState<FeedbackEntry[]>([]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const r = JSON.parse(localStorage.getItem("aether.message.ratings") || "{}") as RatingMap;
      const f = JSON.parse(localStorage.getItem("aether.message.feedback") || "[]") as FeedbackEntry[];
      setRatings(r);
      setFeedback(f);
    } catch { /* ignore */ }
  }, []);

  const upCount = Object.values(ratings).filter((v) => v === "up").length;
  const downCount = Object.values(ratings).filter((v) => v === "down").length;
  const totalRatings = upCount + downCount;
  const positiveRate = totalRatings > 0 ? Math.round((upCount / totalRatings) * 100) : 0;

  // Aggregate prompt library stats
  const promptStats = React.useMemo(() => {
    const items = prompts.data?.items ?? [];
    const totalUses = items.reduce((acc, p) => acc + (p.useCount ?? 0), 0);
    const pinned = items.filter((p) => p.pinned).length;
    const byCategory: Record<string, { count: number; uses: number }> = {};
    for (const p of items) {
      byCategory[p.category] = byCategory[p.category] || { count: 0, uses: 0 };
      byCategory[p.category]!.count++;
      byCategory[p.category]!.uses += (p.useCount ?? 0);
    }
    const top = items.slice().sort((a, b) => (b.useCount ?? 0) - (a.useCount ?? 0)).slice(0, 5);
    return { totalUses, pinned, byCategory, top, total: items.length };
  }, [prompts.data]);

  // Daily feedback distribution (last 14 days)
  const dailyFeedback = React.useMemo(() => {
    const days: Array<{ date: string; count: number }> = [];
    const now = Date.now();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const count = feedback.filter((f) => f.at.startsWith(key)).length;
      days.push({ date: key, count });
    }
    return days;
  }, [feedback]);

  const maxDaily = Math.max(1, ...dailyFeedback.map((d) => d.count));

  const exportAll = () => {
    const payload = {
      ratings, feedback,
      exportedAt: new Date().toISOString(),
      counts: { upvotes: upCount, downvotes: downCount, feedbackEntries: feedback.length, savedPrompts: promptStats.total, promptUses: promptStats.totalUses },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aether-ai-analytics-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Exported");
  };

  const resetLocal = () => {
    if (!confirm("Clear all local rating + feedback history? Saved prompts are kept.")) return;
    if (typeof window === "undefined") return;
    localStorage.removeItem("aether.message.ratings");
    localStorage.removeItem("aether.message.feedback");
    setRatings({});
    setFeedback([]);
    toast.success("Cleared");
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden" style={{ background: "var(--background)" }}>
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-border/40 shrink-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="size-4 text-emerald-400" />
          <h1 className="text-sm font-mono font-semibold tracking-wider uppercase text-foreground/90">AI Analytics</h1>
          <span className="text-[10px] font-mono text-muted-foreground/50">· local-only · zero telemetry sent</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={exportAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-muted/30 text-foreground/80 hover:bg-muted/50 transition-colors">
            <Download className="size-3.5" /> Export JSON
          </button>
          <button onClick={resetLocal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 transition-colors">
            <Trash2 className="size-3.5" /> Clear History
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Headline KPI cards */}
          <div className="grid grid-cols-4 gap-3">
            <KpiCard icon={<TrendingUp className="size-4" />} label="Positive rate" value={`${positiveRate}%`} sub={`${upCount} ↑ / ${downCount} ↓`} accent="emerald" />
            <KpiCard icon={<Star className="size-4" />} label="Total ratings" value={String(totalRatings)} sub="across all conversations" accent="amber" />
            <KpiCard icon={<Library className="size-4" />} label="Saved prompts" value={String(promptStats.total)} sub={`${promptStats.pinned} pinned`} accent="violet" />
            <KpiCard icon={<Zap className="size-4" />} label="Prompt uses" value={String(promptStats.totalUses)} sub="total invocations" accent="cyan" />
          </div>

          {/* Daily feedback bar chart */}
          <section className="rounded-xl border border-border/40 p-4" style={{ background: "var(--card)" }}>
            <header className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-foreground/80">Feedback · Last 14 Days</h2>
              <span className="text-[10px] font-mono text-muted-foreground/60">{feedback.length} entries</span>
            </header>
            <div className="flex items-end gap-1 h-32">
              {dailyFeedback.map((d) => (
                <div key={d.date} className="flex-1 flex flex-col items-center justify-end gap-1">
                  <div
                    className="w-full rounded-sm bg-gradient-to-t from-emerald-500/30 to-emerald-500/80 transition-all hover:from-emerald-500/50 hover:to-emerald-500"
                    style={{ height: `${(d.count / maxDaily) * 100}%`, minHeight: d.count > 0 ? 4 : 0 }}
                    title={`${d.date}: ${d.count} feedback`}
                  />
                  <span className="text-[8px] font-mono text-muted-foreground/40">{d.date.slice(5)}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Two-column grid: top prompts + category mix */}
          <div className="grid grid-cols-2 gap-3">
            <section className="rounded-xl border border-border/40 p-4" style={{ background: "var(--card)" }}>
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-foreground/80 mb-3">Most-Used Prompts</h2>
              {promptStats.top.length === 0 ? (
                <p className="text-[11px] font-mono text-muted-foreground/50 text-center py-6">No prompts used yet</p>
              ) : (
                <div className="space-y-1.5">
                  {promptStats.top.map((p) => (
                    <div key={p.id} className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">{p.title}</p>
                        <p className="text-[10px] text-muted-foreground/50 font-mono">{p.category}</p>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-cyan-400 shrink-0">×{p.useCount ?? 0}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-border/40 p-4" style={{ background: "var(--card)" }}>
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-foreground/80 mb-3">By Category</h2>
              {Object.keys(promptStats.byCategory).length === 0 ? (
                <p className="text-[11px] font-mono text-muted-foreground/50 text-center py-6">No prompts yet</p>
              ) : (
                <div className="space-y-1.5">
                  {Object.entries(promptStats.byCategory).sort((a, b) => b[1].uses - a[1].uses).map(([cat, st]) => {
                    const maxUses = Math.max(1, ...Object.values(promptStats.byCategory).map((c) => c.uses));
                    return (
                      <div key={cat} className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider w-20 text-muted-foreground/80">{cat}</span>
                        <div className="flex-1 h-3 bg-muted/20 rounded-full overflow-hidden">
                          <div className="h-full bg-violet-500/70 rounded-full" style={{ width: `${(st.uses / maxUses) * 100}%` }} />
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground/70 w-12 text-right">{st.uses}×</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Recent feedback */}
          <section className="rounded-xl border border-border/40 p-4" style={{ background: "var(--card)" }}>
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-foreground/80 mb-3 flex items-center gap-1.5">
              <Clock className="size-3.5" /> Recent Feedback ({feedback.length})
            </h2>
            {feedback.length === 0 ? (
              <p className="text-[11px] font-mono text-muted-foreground/50 text-center py-6">No feedback yet — use 👎 on assistant messages to capture reasons</p>
            ) : (
              <div className="space-y-1.5 max-h-[320px] overflow-y-auto">
                {feedback.slice(-30).reverse().map((f, i) => (
                  <div key={i} className="rounded-md border border-border/30 p-2.5" style={{ background: "rgba(15,23,42,0.4)" }}>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground/60 mb-1">
                      <span>{new Date(f.at).toLocaleString()}</span>
                      <span className="text-rose-400">👎</span>
                    </div>
                    <p className="text-xs text-foreground/90 mb-1 line-clamp-2 font-mono">{f.content}</p>
                    {f.reason && <p className="text-[11px] text-amber-300 italic">"{f.reason}"</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <p className="text-[10px] font-mono text-muted-foreground/40 text-center">
            Ratings & feedback stored locally · no data leaves this device · ready for opt-in fine-tuning pipeline
          </p>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, label, value, sub, accent }: { icon: React.ReactNode; label: string; value: string; sub: string; accent: string }) {
  const colors: Record<string, string> = {
    emerald: "text-emerald-400 border-emerald-500/30",
    amber:   "text-amber-400   border-amber-500/30",
    violet:  "text-violet-400  border-violet-500/30",
    cyan:    "text-cyan-400    border-cyan-500/30",
  };
  return (
    <div className={cn("rounded-xl border p-3", colors[accent])} style={{ background: "var(--card)" }}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-mono uppercase tracking-wider opacity-70">{label}</span>
        <div className="opacity-60">{icon}</div>
      </div>
      <p className="text-2xl font-bold font-mono">{value}</p>
      <p className="text-[10px] font-mono opacity-50 mt-0.5">{sub}</p>
    </div>
  );
}
