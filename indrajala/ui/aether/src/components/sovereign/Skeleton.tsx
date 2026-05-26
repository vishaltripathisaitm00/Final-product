interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  style?: React.CSSProperties;
}

export function Skeleton({ width = "100%", height = 16, style }: SkeletonProps) {
  return (
    <span
      className="sov-skeleton"
      style={{ display: "block", width, height, ...style }}
      aria-hidden
    />
  );
}

interface SkeletonBlockProps {
  rows?: number;
  gap?: number;
  widths?: Array<number | string>;
}

export function SkeletonBlock({ rows = 3, gap = 8, widths }: SkeletonBlockProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton
          key={i}
          width={widths?.[i] ?? (i === rows - 1 ? "60%" : "100%")}
          height={14}
        />
      ))}
    </div>
  );
}
