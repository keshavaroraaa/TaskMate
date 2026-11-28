import { cx } from "./ui";

export const Skeleton = ({ className }) => <div className={cx("skeleton", className)} aria-hidden />;

/** Placeholder rows that match the real TaskRow's footprint, so content doesn't jump when it arrives. */
export function RowsSkeleton({ rows = 6 }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-start gap-3 px-2 py-3.5">
          <Skeleton className="mt-0.5 size-[22px] shrink-0 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4" style={{ width: `${48 + ((i * 17) % 40)}%` }} />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function FiguresSkeleton({ n = 5 }) {
  return (
    <div role="status" aria-label="Loading" className="grid grid-cols-2 gap-6 border-y border-line py-5 sm:grid-cols-5">
      {Array.from({ length: n }, (_, i) => <div key={i} className="grid gap-2.5"><Skeleton className="h-3 w-12" /><Skeleton className="h-8 w-16" /></div>)}
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="grid gap-4 md:grid-cols-3">
      {[3, 2, 4].map((n, c) => (
        <div key={c} className="rounded-xl border border-line bg-sunken/40 p-2.5">
          <Skeleton className="m-1.5 mb-3 h-4 w-24" />
          <div className="grid gap-2">{Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-[74px] rounded-xl" />)}</div>
        </div>
      ))}
    </div>
  );
}
