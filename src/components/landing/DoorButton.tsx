import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/** The page's main action: a button with a small door that opens under the pointer. */
export function DoorButton({ to, tone = "gold", className, children }: {
  to: string;
  tone?: "gold" | "wax";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link to={to} className={cn(tone === "wax" ? "lp-btn-ink" : "lp-btn", "lp-doorbtn", className)}>
      {children}
      <span className="lp-tinydoor" aria-hidden><span /></span>
    </Link>
  );
}
