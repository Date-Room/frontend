/**
 * The parts every admin page is built from, so a number, a card or a state
 * looks the same wherever it appears. Colours come from `.theme-admin`.
 */
import { Component, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="admin-title text-[1.875rem] leading-tight text-cream">{title}</h1>
        {children && <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export type Trend = { text: string; tone: "up" | "down" | "flat" };

const TREND_TONE = { up: "good", down: "bad", flat: "neutral" } as const;

/** How many characters a number has, so its size can fit the card. */
const fit = (value: ReactNode) => ({ "--chars": typeof value === "string" || typeof value === "number" ? Math.max(4, String(value).length) : 6 }) as CSSProperties;

export function StatTile({ label, value, sub, trend }: { label: string; value: ReactNode; sub?: ReactNode; trend?: Trend }) {
  return (
    <div className="admin-tile min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="admin-tile-value mt-1 text-cream" style={fit(value)}>{value}</p>
      {(sub || trend?.text) && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {trend?.text && <StatusChip tone={TREND_TONE[trend.tone]}><span className="font-semibold tabular-nums">{trend.text}</span></StatusChip>}
          {sub && <span className="min-w-0">{sub}</span>}
        </p>
      )}
    </div>
  );
}

/** One of the few numbers a page is about. Larger than every tile around it. */
export function HeadlineTile({
  label,
  value,
  sub,
  trend,
  tone = "accent",
  size = "lg",
  children,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  trend?: Trend;
  tone?: "accent" | "good";
  size?: "lg" | "md";
  children?: ReactNode;
}) {
  return (
    <div className="admin-tile admin-headline min-w-0">
      <p className="text-sm font-medium text-cream/90">{label}</p>
      <p className={cn("admin-headline-value mt-1.5", size === "md" && "admin-headline-value-md", tone === "good" ? "text-good" : "text-primary")} style={fit(value)}>{value}</p>
      {(sub || trend?.text) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-cream/90">
          {trend?.text && <StatusChip tone={TREND_TONE[trend.tone]}><span className="font-semibold tabular-nums">{trend.text}</span></StatusChip>}
          {sub && <span className="min-w-0">{sub}</span>}
        </p>
      )}
      {children && <div className="mt-2 space-y-1">{children}</div>}
    </div>
  );
}

export function Panel({
  title,
  hint,
  right,
  className,
  children,
}: {
  title: string;
  hint?: ReactNode;
  right?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("admin-panel min-w-0", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-cream">{title}</h2>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        {right && <div className="ml-auto">{right}</div>}
      </div>
      {children}
    </section>
  );
}

/** A table that scrolls inside its own card, never the page. */
export function TableScroll({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("overflow-x-auto", className)}>{children}</div>;
}

export type Tone = "neutral" | "accent" | "good" | "warn" | "bad";

const CHIP: Record<Tone, string> = {
  neutral: "bg-secondary text-cream/90",
  accent: "bg-primary/15 text-primary",
  good: "bg-good/15 text-good",
  warn: "bg-warn/15 text-warn",
  bad: "bg-bad/15 text-bad",
};

export function StatusChip({ tone = "neutral", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <span title={title} className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", CHIP[tone])}>
      {children}
    </span>
  );
}

export function PeriodSwitch<T extends number>({
  value,
  options,
  onChange,
  label = "Period",
}: {
  value: T;
  options: readonly T[];
  onChange: (next: T) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-border bg-secondary p-0.5">
      {options.map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={value === d}
          onClick={() => onChange(d)}
          className={cn(
            "focus-ring min-h-8 rounded-md px-3 text-xs transition-colors",
            value === d ? "bg-card font-medium text-cream shadow-sm" : "text-muted-foreground hover:text-cream",
          )}
        >
          {d === 365 ? "1y" : `${d}d`}
        </button>
      ))}
    </div>
  );
}

/** For actions that take something away: the first press asks, the second acts. */
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  onConfirm,
  danger = false,
}: {
  children: ReactNode;
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className={cn("admin-btn w-full", danger && "border-bad/40 text-bad hover:bg-bad/10")}
      >
        {children}
      </button>
    );
  }
  return (
    <div role="group" aria-label={question} className="space-y-3 rounded-lg border border-border bg-secondary p-3">
      <p className="text-sm text-cream">{question}</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
          className={cn("admin-btn flex-1", danger ? "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/90" : "admin-btn-primary")}
        >
          {confirmLabel}
        </button>
        <button type="button" autoFocus onClick={() => setAsking(false)} className="admin-btn flex-1">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** One page failing must not take the whole console down with it. */
export class AdminErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("admin page failed", error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="admin-panel mx-auto mt-16 max-w-md px-6 py-10 text-center">
        <p className="admin-title text-xl text-cream">This page couldn't be shown</p>
        <p className="mt-2 text-sm text-muted-foreground">Something in its data was unexpected. The rest of the console still works.</p>
        <button type="button" onClick={() => this.setState({ failed: false })} className="admin-btn admin-btn-primary mt-5">
          Try again
        </button>
      </div>
    );
  }
}
