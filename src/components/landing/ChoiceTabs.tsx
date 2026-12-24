import { cn } from "@/lib/utils";

/** A row of choices. The chosen one has light under it, like the door. */
export function ChoiceTabs({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: string[];
  value: number;
  onChange: (index: number) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-x-4 gap-y-1 sm:gap-x-6", className)}>
      {options.map((option, i) => (
        <button key={option} type="button" aria-pressed={i === value} onClick={() => onChange(i)} className="lp-choice">
          {option}
        </button>
      ))}
    </div>
  );
}
