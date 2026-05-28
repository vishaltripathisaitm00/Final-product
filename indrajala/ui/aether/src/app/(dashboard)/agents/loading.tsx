export default function Loading() {
  return (
    <div className="px-4 lg:px-6 space-y-5 page-enter">
      <div className="flex items-start gap-3.5">
        <div className="size-11 rounded-2xl bg-muted/50 shimmer" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-28 rounded-md bg-muted/50 shimmer" />
          <div className="h-3 w-48 rounded bg-muted/40 shimmer" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border bg-card/40 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-muted/50 shimmer" />
              <div className="space-y-1.5 flex-1">
                <div className="h-4 w-20 rounded bg-muted/50 shimmer" />
                <div className="h-3 w-14 rounded bg-muted/30 shimmer" />
              </div>
            </div>
            <div className="h-20 rounded-lg bg-muted/25 shimmer" />
            <div className="flex gap-1.5">
              <div className="flex-1 h-7 rounded-lg bg-muted/30 shimmer" />
              <div className="flex-1 h-7 rounded-lg bg-muted/30 shimmer" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
