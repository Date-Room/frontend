import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * An activity with nothing in it yet: a small drawing, its name, one sentence
 * on what it is for, and a button that says what it adds.
 */

type Variant = "vision" | "notes" | "music" | "watch" | "bookshelf";

const svgProps = {
  className: "h-16 w-auto text-primary sm:h-20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ILLUSTRATIONS: Record<Variant, JSX.Element> = {
  vision: (
    <svg viewBox="0 0 120 88" {...svgProps}>
      <rect x="10" y="14" width="46" height="34" rx="4" />
      <path d="M10 40l12-10 9 8 8-6 17 12" />
      <circle cx="23" cy="24" r="3.2" />
      <rect x="68" y="20" width="40" height="52" rx="4" />
      <path d="M68 60l11-9 8 7 7-5 14 10" />
      <circle cx="79" cy="32" r="2.6" />
      <path d="M18 60h30M18 70h18" className="text-primary/45" />
    </svg>
  ),
  // A note, not an appliance: the fridge drawing described where the notes
  // used to live rather than what they are.
  notes: (
    <svg viewBox="0 0 104 104" {...svgProps}>
      {/* A square with the corner turned up — the shape of a sticky note. */}
      <path d="M14 12h56l20 20v60H14z" />
      <path d="M70 12v20h20" />
      <path d="M30 46h40M30 60h40M30 74h24" className="text-primary/[0.45]" />
    </svg>
  ),
  music: (
    <svg viewBox="0 0 110 96" {...svgProps}>
      <path d="M46 66V20l40-10v46" />
      <circle cx="34" cy="70" r="12" />
      <circle cx="86" cy="60" r="12" />
      <path d="M20 44h14M20 56h10" className="text-primary/45" />
    </svg>
  ),
  watch: (
    <svg viewBox="0 0 120 88" {...svgProps}>
      <rect x="12" y="12" width="96" height="58" rx="7" />
      <path d="M50 32l22 13-22 13V32z" className="text-primary/60" />
      <path d="M44 82h32" />
    </svg>
  ),
  bookshelf: (
    <svg viewBox="0 0 110 96" {...svgProps}>
      <rect x="20" y="14" width="16" height="60" rx="2" />
      <rect x="40" y="22" width="16" height="52" rx="2" />
      <path d="M62 74l10-52 15 4-10 52z" />
      <path d="M14 78h84" strokeWidth={3} />
      <path d="M26 26h4M46 34h4" className="text-primary/45" />
    </svg>
  ),
};

export function EmptyState({
  variant,
  title,
  subtitle,
  onAdd,
  addLabel = "Add",
  onPaper = false,
}: {
  variant: Variant;
  title: string;
  subtitle?: string;
  onAdd?: () => void;
  addLabel?: string;
  /** Sitting on something light (the fridge door), so the words are ink. */
  onPaper?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-full flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center",
        onPaper && "[&_svg]:text-[#8a4a2c]",
      )}
    >
      <div className="mb-1">{ILLUSTRATIONS[variant]}</div>
      <h2 className={cn("lp-serif text-3xl font-medium leading-tight", onPaper ? "text-[#2a1712]" : "text-cream")}>
        {title}
      </h2>
      {subtitle && (
        <p className={cn("max-w-xs text-body leading-relaxed", onPaper ? "text-[#5a4030]" : "text-muted-foreground")}>
          {subtitle}
        </p>
      )}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="btn-primary focus-ring mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-body font-semibold"
        >
          <Plus className="h-4 w-4" aria-hidden />
          {addLabel}
        </button>
      )}
    </div>
  );
}
