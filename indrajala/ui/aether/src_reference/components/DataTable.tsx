import { useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  sortable?: boolean;
  width?: string;
}

interface Props<T> {
  data: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  emptyMessage?: string;
}

export function DataTable<T extends object>({
  data, columns, rowKey, onRowClick, pageSize = 20, emptyMessage = "No records found."
}: Props<T>) {
  const [page, setPage] = useState(0);
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const sorted = useMemo(() => {
    if (!sortCol) return data;
    return [...data].sort((a, b) => {
      const av = (a as Record<string, unknown>)[sortCol], bv = (b as Record<string, unknown>)[sortCol];
      const cmp = typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av ?? "").localeCompare(String(bv ?? ""));
      return sortAsc ? cmp : -cmp;
    });
  }, [data, sortCol, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const paged = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const toggleSort = (col: string) => {
    if (sortCol === col) setSortAsc(!sortAsc);
    else { setSortCol(col); setSortAsc(true); }
  };

  if (data.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed px-5 py-10 text-center text-ink-muted text-sm" style={{ borderColor: "var(--border)" }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div>
      <div className="overflow-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-3 py-2 font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted border-b ${col.sortable !== false ? "cursor-pointer select-none hover:text-ink-hi transition-colors" : ""}`}
                  style={{ borderColor: "var(--border)", width: col.width }}
                  onClick={() => col.sortable !== false && toggleSort(col.key)}
                >
                  {col.label}
                  {sortCol === col.key && <span className="ml-1">{sortAsc ? "↑" : "↓"}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map((row, i) => (
              <motion.tr
                key={rowKey(row)}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 10) * 0.015 }}
                className={`${onRowClick ? "cursor-pointer" : ""} hover:bg-[rgba(120,148,255,.05)] transition-colors`}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-3 py-3 border-b" style={{ borderColor: "var(--hairline)" }}>
                    {col.render ? col.render(row) : formatCell((row as Record<string, unknown>)[col.key])}
                  </td>
                ))}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 px-3 pt-3 text-sm text-ink-muted">
          <span className="font-mono text-xs">{sorted.length} records · page {safePage + 1}/{totalPages}</span>
          <div className="flex gap-1.5">
            <button className="btn btn-sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>← Prev</button>
            <button className="btn btn-sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)}>Next →</button>
          </div>
        </div>
      )}
    </div>
  );
}

function formatCell(v: unknown): ReactNode {
  if (v === null || v === undefined) return <span className="text-ink-faint">—</span>;
  if (typeof v === "boolean") return <span className={v ? "text-accent-mint" : "text-ink-muted"}>{v ? "Yes" : "No"}</span>;
  if (Array.isArray(v)) return <span className="font-mono text-xs">{v.join(", ")}</span>;
  if (typeof v === "number") return <span className="font-mono tabular-nums text-ink-hi">{v.toLocaleString()}</span>;
  return <span className="text-ink">{String(v)}</span>;
}
