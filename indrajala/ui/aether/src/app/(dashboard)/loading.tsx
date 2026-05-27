/* Skeleton fallback while a (dashboard) route is loading.
   Drawn in dimensions roughly matching the toolbar + cards layout so the
   user perceives continuity rather than a flash of empty space. */

export default function DashboardLoading() {
  return (
    <div className="px-4 lg:px-6 space-y-6 page-enter">
      {/* Toolbar skeleton */}
      <div className="flex items-start gap-3.5">
        <div className="size-11 rounded-2xl bg-muted/50 shimmer" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-40 rounded-md bg-muted/50 shimmer" />
          <div className="h-3 w-72 rounded bg-muted/40 shimmer" />
        </div>
      </div>

      {/* KPI row skeleton */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border bg-card/40 p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div className="space-y-2 flex-1">
                <div className="h-3 w-20 rounded bg-muted/40 shimmer" />
                <div className="h-7 w-24 rounded-md bg-muted/50 shimmer" />
              </div>
              <div className="size-9 rounded-xl bg-muted/40 shimmer" />
            </div>
            <div className="h-8 w-full rounded bg-muted/30 shimmer" />
          </div>
        ))}
      </div>

      {/* Body skeleton — two-column area */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border bg-card/40 p-5 space-y-3">
          <div className="h-4 w-32 rounded bg-muted/50 shimmer" />
          <div className="h-48 w-full rounded-lg bg-muted/30 shimmer" />
        </div>
        <div className="rounded-2xl border bg-card/40 p-5 space-y-3">
          <div className="h-4 w-24 rounded bg-muted/50 shimmer" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 rounded-lg bg-muted/30 shimmer" />
          ))}
        </div>
      </div>
    </div>
  );
}
