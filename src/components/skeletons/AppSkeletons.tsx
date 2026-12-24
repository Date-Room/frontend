/**
 * Content placeholders. Use these while a query has no data yet.
 * Button actions keep a spinner — a skeleton is for a region that will
 * be replaced by real content, not for "this click is in flight".
 */
import { tx, useLang } from "@/i18n/tx";
import { ShimmerSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function SkeletonLines({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  const widths = ["92%", "74%", "58%", "80%", "46%"];
  return (
    <div className={cn("space-y-2.5", className)} aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <ShimmerSkeleton key={i} height={12} width={widths[i % widths.length]} className="max-w-full" />
      ))}
    </div>
  );
}

export function SkeletonCard({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  useLang();
  return (
    <div
      className={cn("editorial-card space-y-4 p-6", className)}
      role="status"
      aria-label={tx("Loading")}
    >
      <ShimmerSkeleton height={18} width="42%" />
      <SkeletonLines lines={lines} />
    </div>
  );
}

export function SkeletonStats({ count = 4, className }: { count?: number; className?: string }) {
  useLang();
  return (
    <div
      className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)}
      role="status"
      aria-label={tx("Loading")}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-lg border border-white/[0.08] bg-card/40 px-4 py-3">
          <ShimmerSkeleton height={10} width="55%" />
          <ShimmerSkeleton height={22} width="40%" className="mt-3" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  useLang();
  return (
    <ul
      className={cn("divide-y divide-white/[0.06] overflow-hidden rounded-lg border border-white/[0.08]", className)}
      role="status"
      aria-label={tx("Loading")}
    >
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-3">
          <ShimmerSkeleton circle={32} />
          <div className="min-w-0 flex-1 space-y-2">
            <ShimmerSkeleton height={12} width={i % 2 === 0 ? "48%" : "62%"} />
            <ShimmerSkeleton height={10} width="32%" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Drop-in rows for an existing table body. */
export function SkeletonTableRows({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="border-t border-white/[0.06]" aria-hidden>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="px-4 py-3">
              <ShimmerSkeleton height={12} width={c === 0 ? "72%" : "46%"} className="max-w-[14rem]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function SkeletonBlock({ className, height = 160 }: { className?: string; height?: number }) {
  useLang();
  return (
    <div role="status" aria-label={tx("Loading")} className={className}>
      <ShimmerSkeleton height={height} width="100%" rounded="rounded-xl" />
    </div>
  );
}

/** Admin page while the first query is in flight: title, stats, then rows. */
export function AdminPageSkeleton({ stats = 4, rows = 5 }: { stats?: number; rows?: number }) {
  useLang();
  return (
    <div className="space-y-6" role="status" aria-label={tx("Loading")}>
      <div className="space-y-2">
        <ShimmerSkeleton height={26} width={180} />
        <ShimmerSkeleton height={12} width={280} />
      </div>
      <SkeletonStats count={stats} />
      <SkeletonList rows={rows} />
    </div>
  );
}

/** Settings / paywall / squad request: a form-shaped card. */
export function FormSkeleton({ lines = 4 }: { lines?: number }) {
  useLang();
  return (
    <div className="editorial-card space-y-4 p-6" role="status" aria-label={tx("Loading")}>
      <ShimmerSkeleton height={14} width="36%" />
      {Array.from({ length: lines }, (_, i) => (
        <ShimmerSkeleton key={i} height={44} width="100%" rounded="rounded-xl" />
      ))}
      <ShimmerSkeleton height={48} width="100%" rounded="rounded-full" />
    </div>
  );
}
