import { useEffect } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { useUI } from "@/lib/store";
import { useOperatorMode, type OperatorMode } from "@/stores/permissionMode";

const MODES: Array<{ id: OperatorMode; label: string; hint: string }> = [
  {
    id: "audited",
    label: "Audited",
    hint: "Real mutations remain approval-gated. Reads and dry-runs may proceed.",
  },
  {
    id: "autonomous",
    label: "Autonomous",
    hint: "Nārada may execute approved-safe changes after server-side invariants pass.",
  },
];

/**
 * Adapted from shadcn dashboard toggle patterns:
 * `gui-repo/shadcn-dashboard/vite-version/src/components/mode-toggle.tsx`.
 * Mirrors `gui-new.md` Phase 1 with a Zustand store and `/api/config/mode`.
 */
export function PermissionModeSelector() {
  const mode = useOperatorMode((state) => state.mode);
  const pending = useOperatorMode((state) => state.pending);
  const error = useOperatorMode((state) => state.error);
  const setMode = useOperatorMode((state) => state.setMode);
  const setPending = useOperatorMode((state) => state.setPending);
  const setError = useOperatorMode((state) => state.setError);
  const setOraclePermissionMode = useUI((state) => state.setPermissionMode);

  useEffect(() => {
    let cancelled = false;
    api.operatorMode()
      .then((res) => {
        if (!cancelled) setMode(res.mode, "server");
      })
      .catch(() => {
        if (!cancelled) setError("Mode service offline; using local setting.");
      });
    return () => {
      cancelled = true;
    };
  }, [setError, setMode]);

  const selectedIndex = mode === "autonomous" ? 1 : 0;
  const update = async (next: OperatorMode) => {
    if (next === mode || pending) return;
    setMode(next, "local");
    setOraclePermissionMode(next === "autonomous" ? "full_access" : "auto");
    setPending(true);
    try {
      const res = await api.setOperatorMode(next);
      setMode(res.mode, "server");
      setOraclePermissionMode(res.mode === "autonomous" ? "full_access" : "auto");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="hidden xl:flex flex-col gap-1" title={error ?? MODES[selectedIndex]?.hint}>
      <div className="relative grid grid-cols-2 rounded-pill border border-line bg-bg-glass p-0.5">
        <motion.span
          className="absolute bottom-0.5 top-0.5 rounded-pill"
          style={{
            width: "calc(50% - 2px)",
            left: selectedIndex === 0 ? 2 : "calc(50%)",
            background: mode === "autonomous"
              ? "linear-gradient(135deg, rgba(255,149,0,.32), rgba(0,245,255,.18))"
              : "linear-gradient(135deg, rgba(0,245,255,.18), rgba(123,108,255,.22))",
            boxShadow: mode === "autonomous" ? "0 0 18px rgba(255,149,0,.20)" : "0 0 16px rgba(0,245,255,.16)",
          }}
          layout
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        />
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="relative z-10 min-w-[82px] px-2.5 py-1.5 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted transition hover:text-ink-hi disabled:opacity-60"
            aria-pressed={mode === item.id}
            disabled={pending}
            onClick={() => update(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {error && <span className="max-w-[190px] truncate text-[9px] font-mono uppercase tracking-[0.14em] text-accent-amber">Local fallback</span>}
    </div>
  );
}
