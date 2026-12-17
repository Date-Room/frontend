import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export type PlanTierBadge = "current" | "suggested";

type PlanTierCardProps = {
  emoji: string;
  title: string;
  price: string;
  description: string;
  actionLabel: string;
  badge?: PlanTierBadge | null;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  to?: string;
  className?: string;
};

const surfaceClass =
  "flex h-full w-full flex-col rounded-2xl border p-4 text-left transition-all duration-200";

export function PlanTierCard({
  emoji,
  title,
  price,
  description,
  actionLabel,
  badge = null,
  selected = false,
  disabled = false,
  onClick,
  to,
  className,
}: PlanTierCardProps) {
  const stateClass = cn(
    surfaceClass,
    selected
      ? "border-primary/45 bg-primary/[0.08] shadow-[0_0_0_1px_hsl(var(--primary)/0.25),0_0_28px_-6px_hsl(var(--primary)/0.35)]"
      : "border-white/[0.08] bg-white/[0.02] hover:-translate-y-1 hover:border-primary/40 hover:bg-white/[0.05] hover:shadow-[0_14px_40px_-18px_rgba(0,0,0,0.55),0_0_36px_-8px_hsl(var(--primary)/0.38)] active:translate-y-0",
    disabled && "pointer-events-none opacity-50",
    className,
  );

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-title ring-1 ring-primary/20 transition-shadow duration-200 group-hover:shadow-[0_0_20px_-4px_hsl(var(--primary)/0.45)]">
          {emoji}
        </span>
        {badge === "current" && (
          <span className="rounded-full border border-primary/35 bg-primary/15 px-2 py-0.5 text-label font-bold uppercase tracking-[0.14em] text-primary">
            Current
          </span>
        )}
        {badge === "suggested" && (
          <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-label font-bold uppercase tracking-[0.14em] text-cream/70">
            Suggested
          </span>
        )}
      </div>
      <p className="mt-3 text-title text-cream">{title}</p>
      <p className="mt-1 text-title font-semibold tabular-nums text-primary">{price}</p>
      <p className="mt-1 flex-1 text-label leading-relaxed text-muted-foreground">{description}</p>
      <span
        className={cn(
          "mt-4 w-full rounded-full py-2.5 text-center text-label font-bold uppercase tracking-[0.14em] transition",
          selected
            ? "border border-primary/25 bg-primary/10 text-primary/80"
            : "border border-primary/35 bg-primary/12 text-primary group-hover:bg-primary/20",
        )}
      >
        {actionLabel}
      </span>
    </>
  );

  if (to) {
    return (
      <Link to={to} className={cn(stateClass, "group focus-ring")}>
        {body}
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(stateClass, "group focus-ring disabled:hover:translate-y-0")}
    >
      {body}
    </button>
  );
}