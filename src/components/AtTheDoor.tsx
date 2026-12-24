import { tx, useLang } from "@/i18n/tx";
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { LandingLanguageMenu } from "@/components/LandingLanguageMenu";
import { DoorSet } from "@/components/landing/Evening";

/**
 * Sign-in stands in the landing page's hall, beside the same half-open door.
 * `open` swings it wide and walks through; the caller navigates after that.
 */
export function AtTheDoor({ open = false, children }: { open?: boolean; children: ReactNode }) {
  useLang();
  // Fetched now, so the room is ready when the door opens.
  useEffect(() => {
    void import("@/pages/Home");
  }, []);

  return (
    <div className="lp lp-evening at-door surface-dark evening" data-open={open}>
      <DoorSet />
      <header className="at-door-bar">
        <Link to="/" className="flex min-h-11 items-center gap-2.5">
          <img src="/dateroom-logo.png" alt="" width={32} height={32} className="h-8 w-8 rounded-md object-contain" />
          <span className="lp-serif text-2xl text-lpcream">{tx("DateRoom")}</span>
        </Link>
        <LandingLanguageMenu />
      </header>
      <main className="at-door-copy">
        <div>{children}</div>
      </main>
    </div>
  );
}
