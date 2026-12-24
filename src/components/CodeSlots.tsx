import { useState, type MutableRefObject } from "react";
import { cn } from "@/lib/utils";

/**
 * One character per box. A transparent text input lies over the row and owns
 * focus, the keyboard, paste and autofill; the boxes only show what it holds.
 * Used for room codes, PINs and the sign-in code.
 */
export function CodeSlots({
  label,
  length,
  value,
  onChange,
  inputRef,
  inputMode = "text",
  obscure = false,
  autoComplete,
  disabled = false,
  errorId,
  align = "center",
}: {
  label: string;
  length: number;
  value: string;
  onChange: (v: string) => void;
  inputRef: MutableRefObject<HTMLInputElement | null>;
  inputMode?: "text" | "numeric";
  obscure?: boolean;
  autoComplete?: string;
  disabled?: boolean;
  /** Id of the message to read out with the field; also marks it invalid. */
  errorId?: string;
  align?: "center" | "start";
}) {
  const [focused, setFocused] = useState(false);

  return (
    <div className="space-y-2">
      <div className={cn("text-sm text-muted-foreground", align === "center" && "text-center")} aria-hidden>{label}</div>
      {/* Codes read left to right in every language. */}
      <div dir="ltr" className={cn("relative flex items-center justify-center gap-2", align === "start" && "w-fit")}>
        {Array.from({ length }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className={cn(
              "flex h-[52px] w-10 items-center justify-center rounded-[10px] border text-xl font-semibold tabular-nums text-cream transition-colors duration-150",
              i < value.length ? "border-primary/60 bg-primary/10" : "border-border bg-secondary/50",
              errorId && "border-rose",
              focused && i === Math.min(value.length, length - 1) && "border-2 !border-primary",
              disabled && "opacity-60",
            )}
          >
            {i < value.length ? (obscure ? "•" : value[i]) : ""}
          </div>
        ))}
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode={inputMode}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete={autoComplete}
          readOnly={disabled}
          className="absolute inset-0 w-full opacity-0 outline-none"
          aria-label={label}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
        />
      </div>
    </div>
  );
}
