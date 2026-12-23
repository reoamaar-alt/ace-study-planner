import { Skeleton } from "@/components/ui/skeleton";

/** Shown while any signed-in page loads: keeps layout stable instead of flashing a blank screen. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
      <Skeleton className="mt-5 h-64 w-full" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
