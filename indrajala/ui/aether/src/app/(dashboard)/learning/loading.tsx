export default function Loading() {
  return (
    <div className="px-4 lg:px-6 space-y-5 page-enter">
      <div className="flex items-start gap-3.5">
        <div className="size-11 rounded-2xl bg-muted/50 shimmer" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-28 rounded-md bg-muted/50 shimmer" />
          <div className="h-3 w-56 rounded bg-muted/40 shimmer" />
        </div>
      </div>
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl border bg-card/40 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="h-4 w-52 rounded bg-muted/50 shimmer" />
              <div className="h-5 w-16 rounded-full bg-muted/40 shimmer" />
            </div>
            <div className="h-3 w-full rounded bg-muted/30 shimmer" />
            <div className="h-3 w-4/5 rounded bg-muted/25 shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}
