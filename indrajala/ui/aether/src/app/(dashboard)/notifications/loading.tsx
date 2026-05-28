export default function Loading() {
  return (
    <div className="px-4 lg:px-6 space-y-5 page-enter">
      <div className="flex items-start gap-3.5">
        <div className="size-11 rounded-2xl bg-muted/50 shimmer" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-36 rounded-md bg-muted/50 shimmer" />
          <div className="h-3 w-52 rounded bg-muted/40 shimmer" />
        </div>
      </div>
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-xl border bg-card/40 p-3.5 flex items-start gap-3">
            <div className="size-8 rounded-full bg-muted/50 shimmer mt-0.5" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-64 rounded bg-muted/50 shimmer" />
              <div className="h-3 w-40 rounded bg-muted/30 shimmer" />
            </div>
            <div className="h-3 w-12 rounded bg-muted/30 shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}
