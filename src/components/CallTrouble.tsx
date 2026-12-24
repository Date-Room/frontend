import { tx, useLang } from "@/i18n/tx";
import { cn } from "@/lib/utils";

/** The call's own "couldn't start" screen. The server's words are for us, not
 *  for two people on a date, so they go to the console; this says what
 *  happened and gives the one thing worth doing about it. The floating window
 *  has room for a line and the button, the phone's bubble only the button. */
export function CallTrouble({ onRetry, size = "full" }: { onRetry: () => void; size?: "full" | "window" | "bubble" }) {
  useLang();
  const full = size === "full";
  return (
    <div
      role="status"
      className={cn(
        "flex h-full flex-col items-center justify-center text-center",
        full ? "gap-4 p-6" : size === "window" ? "gap-3 p-3" : "p-1",
      )}
    >
      <p className={full ? "lp-serif text-2xl text-cream" : size === "window" ? "text-body leading-snug text-cream" : "sr-only"}>
        {tx("We couldn't start the video")}
      </p>
      {full && (
        <p className="max-w-xs text-body text-muted-foreground">
          {tx("Everything else in the room still works while you try again.")}
        </p>
      )}
      <button
        type="button"
        // The floating window drags on pointer-down and opens on tap; this
        // button is neither.
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onRetry();
        }}
        className={
          full
            ? "lp-btn lp-btn-small focus-ring"
            : "focus-ring rounded-full border border-primary/45 bg-black/40 whitespace-nowrap px-3 py-1.5 text-label font-semibold text-cream transition-colors hover:bg-black/60"
        }
      >
        {tx("Try again")}
      </button>
    </div>
  );
}
