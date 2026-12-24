import { useLayoutEffect, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type PageShellProps = {
  children: ReactNode;
  className?: string;
  /** The page paints its own backdrop (the live room, the waiting room and the
   *  lobby show the mood their host picked), so leave out the candlelit room. */
  ownBackdrop?: boolean;
  /** Inline style — used by LiveRoom to paint the customized
   *  background gradient + drop the --room-accent CSS variable. */
  style?: CSSProperties;
  /** Anything else lands on the root element. `data-*` hooks in particular:
   *  LiveRoom marks this as the room's accent scope so UI portalled out of
   *  it (the chat drawer) can find the variables it left behind. Without the
   *  spread those attributes were silently dropped. */
} & Omit<HTMLAttributes<HTMLDivElement>, "children" | "className" | "style">;

const SCOPE = ["evening", "surface-dark"];
let shells = 0;

/** Dialogs, sheets and menus are drawn on <body>, outside the page. Giving the
 *  body the same colours while a page is up keeps them in the same evening. */
function useEveningBody() {
  useLayoutEffect(() => {
    shells += 1;
    document.body.classList.add(...SCOPE);
    return () => {
      shells -= 1;
      if (shells === 0) document.body.classList.remove(...SCOPE);
    };
  }, []);
}

/**
 * Shared full-page backdrop: the landing page's candlelit room, far behind the
 * page and out of focus, with its colours (`.evening` in index.css).
 */
export function PageShell({ children, className, ownBackdrop = false, style, ...rest }: PageShellProps) {
  useEveningBody();
  return (
    <div
      {...rest}
      className={cn(
        "surface-dark evening isolate min-h-screen relative bg-background text-foreground overflow-x-hidden",
        ownBackdrop && "own-backdrop",
        className,
      )}
      style={style}
    >
      {ownBackdrop ? null : (
        <picture className="evening-room" aria-hidden>
          <source media="(max-aspect-ratio: 1/1)" srcSet="/landing/room-tall-soft.webp" />
          <img src="/landing/room-soft.webp" alt="" />
        </picture>
      )}
      {children}
    </div>
  );
}
