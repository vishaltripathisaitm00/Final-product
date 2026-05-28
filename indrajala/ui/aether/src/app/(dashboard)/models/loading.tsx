export default function Loading() {
  return (
    <div className="px-4 lg:px-6 space-y-5 page-enter">
      <div className="flex items-start gap-3.5">
        <div className="size-11 rounded-2xl bg-muted/50 shimmer" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-24 rounded-md bg-muted/50 shimmer" />
          <div className="h-3 w-52 rounded bg-muted/40 shimmer" />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border bg-card/40 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-xl bg-muted/50 shimmer" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-32 rounded bg-muted/50 shimmer" />
                <div className="h-3 w-full rounded bg-muted/30 shimmer" />
                <div className="h-3 w-2/3 rounded bg-muted/30 shimmer" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="h-6 w-20 rounded-full bg-muted/30 shimmer" />
              <div className="h-6 w-16 rounded-full bg-muted/30 shimmer" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
