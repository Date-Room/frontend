import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { FaceMark } from "@/components/FaceMark";
import { ProfilePlanSection, type SquadEntry } from "@/components/ProfilePlanSection";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import { PurchaseHistory } from "@/components/billing/PurchaseHistory";
import type { BillingConfig, Entitlement } from "@/lib/billing";
import type { UserMe } from "@/lib/users";
import { cn } from "@/lib/utils";

export function ProfilePane({
  me,
  entitlement,
  billingConfig,
  billingLoading,
  squad,
  onSignOut,
}: {
  me: UserMe | undefined;
  entitlement: Entitlement | undefined;
  billingConfig: BillingConfig | undefined;
  billingLoading: boolean;
  squad: SquadEntry | undefined;
  onSignOut: () => void;
}) {
  const { t } = useTranslation();
  const [history, setHistory] = useState(false);

  return (
    <div className="animate-fade-in space-y-10">
      <header className="flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-primary font-serif text-2xl text-primary-foreground">
            <UserAvatarImg
              src={me?.photo_url}
              alt=""
              className="h-full w-full object-cover"
              fallback={<span><FaceMark name={me?.display_name || me?.email || null} /></span>}
            />
          </span>
          <div className="min-w-0">
            <h1 className="lp-serif truncate text-3xl font-medium text-cream sm:text-4xl">
              {me?.display_name || me?.email?.split("@")[0]}
            </h1>
            <p className="truncate text-[15px] text-muted-foreground">{me?.email}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to="/settings" className="lp-btn-line">{t("app.profile.edit")}</Link>
          <button type="button" onClick={onSignOut} className="lp-textlink">{t("home.signOut")}</button>
        </div>
      </header>

      <ProfilePlanSection
        entitlement={entitlement}
        billingConfig={billingConfig}
        loading={billingLoading}
        squad={squad}
      />

      <section>
        <button
          type="button"
          aria-expanded={history}
          onClick={() => setHistory((v) => !v)}
          className="focus-ring flex min-h-11 items-center gap-2 rounded-lg text-primary"
        >
          {t("app.profile.history")}
          <ChevronDown className={cn("h-4 w-4 transition-transform", history && "rotate-180")} aria-hidden />
        </button>
        {history && <PurchaseHistory className="mt-3" />}
      </section>
    </div>
  );
}
