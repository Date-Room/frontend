import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/** The page's main action: the way through the door. */
export function DoorButton({ to, className, children }: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  return <Link to={to} className={cn("lp-btn lp-doorbtn", className)}>{children}</Link>;
}
