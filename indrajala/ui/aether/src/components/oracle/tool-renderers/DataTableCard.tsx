import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface DataTableCardProps {
  name: string;
  args?: Record<string, unknown>;
  result?: string;
  status: "pending" | "running" | "success" | "error";
}

interface RowData {
  [key: string]: unknown;
}

/**
 * DataTableCard — renders tabular data from tool call results with sorting.
 * Used for kubectl_get, list operations, etc.
 * Pattern: ai-elements/schema-display.tsx
 */
export function DataTableCard({ name, result, status }: DataTableCardProps) {
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [expanded, setExpanded] = useState(true);

  const { columns, rows } = useMemo(() => {
    if (!result) return { columns: [] as string[], rows: [] as RowData[] };
    try {
      const parsed = JSON.parse(result);
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
        const cols = Object.keys(parsed[0] as object);
        return { columns: cols, rows: parsed as RowData[] };
      }
      // Try to handle key-value objects
      if (typeof parsed === "object" && !Array.isArray(parsed)) {
        const cols = ["Key", "Value"];
        const r = Object.entries(parsed as Record<string, unknown>).map(([k, v]) => ({
          Key: k,
          Value: typeof v === "object" ? JSON.stringify(v) : String(v ?? ""),
        }));
        return { columns: cols, rows: r };
      }
    } catch {
      // Not JSON — fall back to raw display
    }
    return { columns: [] as string[], rows: [] as RowData[] };
  }, [result]);

  const sortedRows = useMemo(() => {
    if (!sortCol) return rows;
    return [...rows].sort((a, b) => {
      const aVal = String((a as any)[sortCol] ?? "");
      const bVal = String((b as any)[sortCol] ?? "");
      const cmp = aVal.localeCompare(bVal, undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, sortCol, sortDir]);

  const handleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-xl border p-3 my-2 text-xs font-mono"
      style={{
        borderColor: status === "error" ? "var(--oracle-red)" : "var(--oracle-cyan, #00f5ff)33",
        background: "var(--oracle-surface, #141b2d)",
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm">📊</span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
          style={{ background: "var(--oracle-cyan, #00f5ff)", color: "#000" }}
        >
          {name}
        </span>
        <span className="ml-auto text-[10px]" style={{ color: "var(--oracle-text-dim)" }}>
          {rows.length} row{rows.length !== 1 ? "s" : ""}
        </span>
        <button onClick={() => setExpanded((e) => !e)} style={{ color: "var(--oracle-text-dim)" }}>
          <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.15 }} className="inline-block">▾</motion.span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {expanded && columns.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="overflow-x-auto rounded" style={{ background: "rgba(0,0,0,0.3)" }}>
              <table className="w-full text-[10px]">
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--oracle-border)" }}>
                    {columns.map((col) => (
                      <th
                        key={col}
                        className="text-left px-2 py-1.5 cursor-pointer select-none"
                        style={{ color: "var(--oracle-cyan)" }}
                        onClick={() => handleSort(col)}
                      >
                        {col} {sortCol === col ? (sortDir === "asc" ? "↑" : "↓") : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                    {sortedRows.slice(0, 50).map((row, i) => (
                      <tr
                        key={i}
                        style={{ borderBottom: "1px solid rgba(0,245,255,0.05)" }}
                      >
                        {columns.map((col) => (
                          <td key={col} className="px-2 py-1" style={{ color: "var(--oracle-text)" }}>
                            {String((row as any)[col] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
              {rows.length > 50 && (
                <div className="px-2 py-1 text-[9px]" style={{ color: "var(--oracle-text-dim)" }}>
                  Showing 50 of {rows.length} rows
                </div>
              )}
            </div>
          </motion.div>
        )}
        {expanded && columns.length === 0 && result && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <pre
              className="text-[10px] rounded p-2 overflow-x-auto max-h-40 whitespace-pre-wrap"
              style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}
            >
              {result}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
