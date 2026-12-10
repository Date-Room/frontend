import { useTranslation } from "react-i18next";
import { EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ArrivalNotice } from "@/lib/togetherArrival";

/**
 * The private-room ("home alone") switch in a Together room's header.
 * While it is on, no video flows either way (see lib/togetherArrival).
 */
export function PrivateRoomToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const hint = t(on ? "room.privateRoomOnHint" : "room.privateRoomOffHint");
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      title={hint}
      className={cn(
        "focus-ring inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
        on
          ? "border-primary/50 bg-primary/20 text-cream hover:bg-primary/25"
          : "border-white/[0.12] bg-white/[0.04] text-cream/80 hover:border-primary/40 hover:bg-primary/10 hover:text-cream",
      )}
    >
      <EyeOff className={cn("h-3.5 w-3.5", on ? "text-cream" : "text-primary")} aria-hidden />
      <span>{t("room.privateRoom")}</span>
      <span className="sr-only">{hint}</span>
    </button>
  );
}

/** The calm line under the header while someone's private room is on. */
export function ArrivalNoticeBanner({
  notice,
  partnerName,
  className,
}: {
  notice: ArrivalNotice;
  partnerName: string;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!notice) return null;
  const title =
    notice === "partner_private"
      ? t("room.partnerHerePrivate", { name: partnerName })
      : t("room.youPrivatePartnerHere", { name: partnerName });
  const body =
    notice === "partner_private" ? t("room.partnerHerePrivateDesc") : t("room.youPrivatePartnerHereDesc");
  return (
    <div
      role="status"
      data-arrival-notice={notice}
      className={cn(
        "relative z-20 flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 text-cream backdrop-blur-md animate-fade-in",
        className,
      )}
    >
      <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0">
        <p className="text-body font-semibold leading-tight">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}
