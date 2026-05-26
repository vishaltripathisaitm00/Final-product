import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useToasts, useSelection, useUI } from "@/lib/store";
import { api } from "@/lib/api";
import { I } from "@/lib/icons";
import type { Metrics } from "@/lib/types";

interface Props { metrics?: Metrics; online: boolean; }

export function CommandBar({ metrics, online }: Props) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const push = useToasts((s) => s.push);
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const nav = useNavigate();

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = q.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const queryText = webSearch ? `[Live Web Search Egress Active] ${trimmed}` : trimmed;
      const ans = await api.ask(queryText);
      setCtx({
        title: `Nārada · ${trimmed.slice(0, 40)}`,
        kind: "oracle",
        data: { question: trimmed, answer: ans.answer, provider: ans.provider, confidence: ans.confidence, wisdom: ans.wisdom, command: ans.command },
      });
      setDrawer("open");
      push({ title: "Nārada replied", body: ans.answer.slice(0, 60) + "…", tone: "info" });
    } catch {
      push({ title: "Oracle unreachable", body: "Open Oracle page for full chat.", tone: "warn" });
    } finally {
      setBusy(false);
      setQ("");
    }
  };

  return (
    <footer
      className="cmdbar relative z-10 flex items-center gap-3 px-4 glass border-t"
      style={{ borderColor: "var(--border)", height: "var(--cmdbar-h)" }}
      role="contentinfo"
    >
      <span className={`chip ${online ? "ok" : "err"}`}>
        <span className="relative w-1.5 h-1.5 rounded-full" style={{ background: online ? "var(--mint)" : "var(--rose)" }}>
          {online && <span className="absolute inset-0 rounded-full animate-ping opacity-40" style={{ background: "var(--mint)" }} />}
        </span>
        API · {online ? "OK" : "OFFLINE"}
      </span>
      <span className="chip">↯ {metrics ? `${metrics.p95Ms}ms p95` : "—"}</span>
      <span className="chip violet hidden sm:inline-flex">Platforms {metrics?.totals.platforms ?? 0}</span>
      <span className="chip gold hidden md:inline-flex">Sessions {metrics?.totals.sessions ?? 0}</span>
      <span className="chip info hidden md:inline-flex">Events {metrics?.totals.events24h ?? 0}</span>

      <div className="flex-1" />

      <form className="cmdbar-ask flex items-center gap-2 px-3 py-1 rounded-pill border bg-bg-glass max-w-xl flex-1 min-w-0 group focus-within:border-accent-sky focus-within:shadow-[0_0_0_3px_rgba(77,196,255,.14)] transition-all" style={{ borderColor: "var(--border)" }} onSubmit={submit}>
        <I.oracle width={14} height={14} className="text-accent-gold group-focus-within:text-accent-sky transition-colors" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Quick ask Nārada… (Enter)"
          className="flex-1 min-w-0 bg-transparent text-sm text-ink-hi placeholder:text-ink-muted focus:outline-hidden"
        />
        <button
          type="button"
          onClick={() => setWebSearch(!webSearch)}
          className={`p-1 rounded-full transition-all flex items-center justify-center ${
            webSearch
              ? "text-emerald-500 bg-emerald-500/10 shadow-sm animate-pulse scale-105"
              : "text-ink-muted hover:text-accent-sky"
          }`}
          title="Web Search Egress Mode"
        >
          <GlobeIcon width={14} height={14} />
        </button>
        <button type="button" className="text-ink-muted hover:text-ink-hi transition text-xs" onClick={() => nav("/oracle")} title="Open full chat">
          <I.arrowRight width={14} height={14} />
        </button>
        <motion.button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={busy}
          whileTap={{ scale: 0.95 }}
        >
          {busy ? "…" : "Ask"}
        </motion.button>
      </form>

      <div className="hidden lg:flex items-center gap-1.5">
        <span className="kbd">⌘K</span><span className="kbd">/</span><span className="kbd">g d</span>
      </div>
    </footer>
  );
}

function GlobeIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} {...props}>
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}
