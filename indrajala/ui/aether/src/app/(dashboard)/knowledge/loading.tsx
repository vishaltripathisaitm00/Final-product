export default function Loading() {
  return (
    <div className="px-4 lg:px-6 space-y-5 page-enter">
      <div className="flex items-start gap-3.5">
        <div className="size-11 rounded-2xl bg-muted/50 shimmer" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-36 rounded-md bg-muted/50 shimmer" />
          <div className="h-3 w-64 rounded bg-muted/40 shimmer" />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl border bg-card/40 p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="size-9 rounded-xl bg-muted/50 shimmer" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-28 rounded bg-muted/50 shimmer" />
                <div className="h-3 w-20 rounded bg-muted/30 shimmer" />
              </div>
            </div>
            <div className="h-16 rounded-lg bg-muted/25 shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}
