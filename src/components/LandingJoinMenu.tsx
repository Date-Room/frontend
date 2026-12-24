import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { JoinForm } from "@/components/landing/JoinForm";
import { cn } from "@/lib/utils";

/** Landing-page "Join a room": the join form in a dropdown, so joining doesn't navigate away. */
export function LandingJoinMenu({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex items-center gap-1.5 whitespace-nowrap text-[15px] text-[#d8cbbd] transition-colors hover:text-lpcream"
      >
        {t("landing2.nav.join")}
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} strokeWidth={1.5} aria-hidden />
      </button>
      {open && (
        <div className="absolute end-0 top-full z-50 mt-3 w-[22rem] lp-glass lp-glass-solid p-5">
          <JoinForm autoFocus />
        </div>
      )}
    </div>
  );
}
