import { cn } from "./cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-control bg-line", className)} />;
}

export function DishRowSkeleton() {
  return (
    <div className="flex gap-4 py-5">
      <div className="flex-1 space-y-2.5">
        <Skeleton className="h-5 w-3/5" />
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <Skeleton className="aspect-square w-28 rounded-panel sm:w-32" />
    </div>
  );
}

export function DishCardSkeleton() {
  return (
    <div className="shrink-0 basis-[44%] space-y-2.5 sm:basis-[28.5%]">
      <Skeleton className="aspect-4/3 rounded-panel" />
      <Skeleton className="h-5 w-4/5" />
      <Skeleton className="h-4 w-3/5" />
    </div>
  );
}
