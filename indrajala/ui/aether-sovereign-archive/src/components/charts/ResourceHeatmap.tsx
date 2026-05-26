import { useEffect, useRef, useState, useMemo } from "react";

export interface HeatCell {
  row: string;
  col: string;
  value: number;
}

interface ResourceHeatmapProps {
  data: HeatCell[];
  /** Override colour scale max (default: auto). */
  maxValue?: number;
  /** Title shown above the heatmap. */
  title?: string;
}

/** Maps a 0..1 ratio to a CSS colour in the INDRAJĀLA scale:
 *  dark-blue → cyan → amber → red */
function valueToColor(ratio: number): string {
  if (ratio < 0.33) {
    const t = ratio / 0.33;
    const r = Math.round(0 + t * 77);
    const g = Math.round(30 + t * 167);
    const b = Math.round(60 + t * 195);
    return `rgb(${r},${g},${b})`;
  }
  if (ratio < 0.66) {
    const t = (ratio - 0.33) / 0.33;
    const r = Math.round(77 + t * 178);
    const g = Math.round(197 - t * 48);
    const b = Math.round(255 - t * 244);
    return `rgb(${r},${g},${b})`;
  }
  const t = (ratio - 0.66) / 0.34;
  const r = Math.round(255);
  const g = Math.round(149 - t * 149);
  const b = Math.round(11 - t * 11);
  return `rgb(${r},${g},${b})`;
}

/**
 * ResourceHeatmap — high-performance Canvas‑backed heatmap for resource utilisation.
 * Built natively to support 10k+ data points smoothly in air-gapped installations
 * without requiring external heavy bundle packages like @nivo/heatmap.
 */
export function ResourceHeatmap({ data, maxValue, title }: ResourceHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ row: string; col: string; value: number; x: number; y: number } | null>(null);

  const { rows, cols, grid, rawGrid, maxVal } = useMemo(() => {
    const rows = [...new Set(data.map((d) => d.row))];
    const cols = [...new Set(data.map((d) => d.col))];
    const max = maxValue ?? Math.max(...data.map((d) => d.value), 1);
    const grid: Record<string, number> = {};
    const rawGrid: Record<string, number> = {};
    for (const d of data) {
      grid[`${d.row}::${d.col}`] = d.value / max;
      rawGrid[`${d.row}::${d.col}`] = d.value;
    }
    return { rows, cols, grid, rawGrid, maxVal: max };
  }, [data, maxValue]);

  // Dimensions
  const cellWidth = 28;
  const cellHeight = 24;
  const cellGap = 2;

  const canvasWidth = cols.length * (cellWidth + cellGap) - cellGap;
  const canvasHeight = rows.length * (cellHeight + cellGap) - cellGap;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear and draw grid
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    rows.forEach((row, rowIndex) => {
      cols.forEach((col, colIndex) => {
        const ratio = grid[`${row}::${col}`] ?? 0;
        const x = colIndex * (cellWidth + cellGap);
        const y = rowIndex * (cellHeight + cellGap);

        ctx.fillStyle = valueToColor(ratio);
        // Rounded rect for premium aesthetic
        const radius = 3;
        ctx.beginPath();
        ctx.roundRect(x, y, cellWidth, cellHeight, radius);
        ctx.fill();
      });
    });
  }, [rows, cols, grid]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const colIndex = Math.floor(x / (cellWidth + cellGap));
    const rowIndex = Math.floor(y / (cellHeight + cellGap));

    if (colIndex >= 0 && colIndex < cols.length && rowIndex >= 0 && rowIndex < rows.length) {
      const col = cols[colIndex];
      const row = rows[rowIndex];
      if (col && row) {
        const val = rawGrid[`${row}::${col}`] ?? 0;

        // Position tooltip above the canvas relative to the container
        setHoveredCell({
          row,
          col,
          value: val,
          x: colIndex * (cellWidth + cellGap) + cellWidth / 2 + 80, // Offset for row header width
          y: rowIndex * (cellHeight + cellGap) - 10,
        });
      } else {
        setHoveredCell(null);
      }
    } else {
      setHoveredCell(null);
    }
  };

  const handleMouseLeave = () => {
    setHoveredCell(null);
  };

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-ink-muted font-mono">
        No heatmap data
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 relative" ref={containerRef}>
      {title && (
        <p className="text-[10px] font-mono uppercase tracking-widest text-ink-muted">{title}</p>
      )}

      {/* Heatmap Area */}
      <div className="overflow-x-auto pr-1 pb-1">
        <div className="flex flex-col min-w-max">
          {/* Column headers */}
          <div className="flex" style={{ paddingLeft: "84px" }}>
            {cols.map((c) => (
              <div
                key={c}
                style={{ width: `${cellWidth}px`, marginRight: `${cellGap}px` }}
                className="text-[8px] font-mono text-ink-muted text-center truncate"
              >
                {c}
              </div>
            ))}
          </div>

          {/* Row Headers + Canvas Grid */}
          <div className="flex items-start mt-1">
            {/* Row Headers */}
            <div className="flex flex-col gap-[2px] w-[80px] pr-2 flex-shrink-0">
              {rows.map((row) => (
                <div
                  key={`r-${row}`}
                  style={{ height: `${cellHeight}px` }}
                  className="text-[8px] font-mono text-ink-muted text-right truncate flex items-center justify-end"
                >
                  {row}
                </div>
              ))}
            </div>

            {/* Canvas Grid element */}
            <div className="relative">
              <canvas
                ref={canvasRef}
                width={canvasWidth}
                height={canvasHeight}
                onMouseMove={handleMouseMove}
                onMouseLeave={handleMouseLeave}
                className="cursor-crosshair rounded"
                style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }}
              />

              {/* Glowing Interactive Tooltip */}
              {hoveredCell && (
                <div
                  className="absolute z-30 pointer-events-none bg-bg-glass border border-line-strong rounded-xl p-2 shadow-2xl text-[9px] font-mono text-ink-hi flex flex-col gap-0.5 min-w-[120px] backdrop-blur-md animate-in fade-in zoom-in-95 duration-100"
                  style={{
                    left: `${hoveredCell.x}px`,
                    top: `${hoveredCell.y}px`,
                    transform: "translate(-50%, -100%)",
                    boxShadow: "var(--holo-glow-cyan)",
                  }}
                >
                  <div className="font-semibold text-accent-sky border-b border-line pb-1 mb-1 uppercase tracking-wider">
                    Metrics Details
                  </div>
                  <div><span className="text-ink-muted">Node:</span> {hoveredCell.row}</div>
                  <div><span className="text-ink-muted">Metric:</span> {hoveredCell.col}</div>
                  <div>
                    <span className="text-ink-muted">Usage:</span>{" "}
                    <span className="font-bold text-ink-hi">{hoveredCell.value.toFixed(1)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-2 mt-1">
        <span className="text-[8px] text-ink-muted font-mono">0%</span>
        <div
          className="flex-1 h-1.5 rounded-full"
          style={{
            background: "linear-gradient(to right, rgb(0,30,60), rgb(77,197,255), rgb(255,149,11), rgb(255,0,11))",
          }}
        />
        <span className="text-[8px] text-ink-muted font-mono">100% (Max: {maxVal})</span>
      </div>
    </div>
  );
}
