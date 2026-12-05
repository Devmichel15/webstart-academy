export function Skeleton({ className = '' }) {
  return (
    <div
      className={`animate-pulse rounded-[10px] border-2 border-border bg-surface-hover motion-reduce:animate-none ${className}`}
      aria-hidden="true"
    />
  )
}

export function CardSkeleton({ className = '' }) {
  return (
    <div className={`rounded-[14px] border-2 border-border-strong bg-surface p-6 shadow-[3px_3px_0_0_var(--shadow-color)] ${className}`}>
      <Skeleton className="mb-4 h-10 w-10" />
      <Skeleton className="mb-2 h-4 w-24" />
      <Skeleton className="h-8 w-16" />
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="w-full max-w-5xl space-y-6">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-4 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <Skeleton className="h-32 w-full" />
    </div>
  )
}

export function ProfileSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  )
}
