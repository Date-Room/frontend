import { tx, txMark, useLang } from "@/i18n/tx";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Link } from "react-router-dom";
import { PaymentCheckout } from "@/components/PaymentCheckout";
import { StoreDownloadCta } from "@/components/StoreDownloadCta";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ShimmerSkeleton } from "@/components/ui/skeleton";
import {
  type AccountTier,
  type BillableProduct,
  type BillingConfig,
  type Entitlement,
  checkoutBlockedMessage,
  isStoreCheckout,
  paymentRailLabel,
} from "@/lib/billing";
import {
  billingProductForTier,
  formatTierPrice,
} from "@/lib/tierPricing";

/** Where the Squad row leads, decided by whoever knows the account's rooms. */
export type SquadEntry = { state: "room" | "live" | "granted" | "pending" | "request"; to: string };

/** Plan names are product names, so they stay as they are in every language. */
const PAID_TIERS: { id: BillableProduct; title: string }[] = [
  { id: "date_pack", title: txMark("Date Pack") },
  { id: "long_pack", title: txMark("Long Pack") },
  { id: "together", title: txMark("Together") },
  { id: "crew", title: txMark("Crew") },
];

/** What the account holds right now, one line. */
function holding(entitlement: Entitlement, t: TFunction): string {
  if (entitlement.has_active_subscription) return t("app.plan.active");
  const left = [
    ["app.plan.dateLeft", entitlement.date_pack_remaining],
    ["app.plan.longLeft", entitlement.long_pack_remaining],
    ["app.plan.togetherLeft", entitlement.together_remaining ?? 0],
    ["app.plan.crewLeft", entitlement.crew_remaining ?? 0],
  ] as const;
  const lines = left.filter(([, n]) => n > 0).map(([key, n]) => t(key, { n }));
  return lines.length > 0 ? lines.join(" · ") : t("app.plan.free");
}

function isActiveTier(entitlement: Entitlement, tierId: AccountTier): boolean {
  if (entitlement.account_tier === tierId) return true;
  if (tierId === "together" && entitlement.has_active_subscription && entitlement.account_tier === "together") {
    return true;
  }
  if (tierId === "crew" && entitlement.has_active_subscription && entitlement.account_tier === "crew") {
    return true;
  }
  return false;
}

function recommendedUpgrade(entitlement: Entitlement | undefined): BillableProduct | null {
  if (!entitlement) return "date_pack";
  if (entitlement.has_active_subscription && entitlement.account_tier === "crew") return null;
  if (entitlement.has_active_subscription && entitlement.account_tier === "together") return null;
  if (entitlement.account_tier === "long_pack" || entitlement.long_pack_remaining > 0) return "together";
  if (entitlement.account_tier === "date_pack" || entitlement.date_pack_remaining > 0) return "long_pack";
  return "date_pack";
}

export function ProfilePlanSection({
  entitlement,
  billingConfig,
  loading,
  squad,
}: {
  entitlement: Entitlement | undefined;
  billingConfig: BillingConfig | undefined;
  loading?: boolean;
  squad?: SquadEntry;
}) {
  useLang();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [upgradeProduct, setUpgradeProduct] = useState<BillableProduct | null>(null);

  const earlyAccess = billingConfig && !billingConfig.paywall_enabled;
  const suggestProduct = useMemo(() => recommendedUpgrade(entitlement), [entitlement]);

  async function refreshBilling() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["entitlement"] }),
      queryClient.invalidateQueries({ queryKey: ["billing-config"] }),
      queryClient.invalidateQueries({ queryKey: ["subscription-status"] }),
    ]);
    setUpgradeProduct(null);
  }

  const upgradeTitle =
    upgradeProduct === "crew"
      ? tx("Subscribe to Crew")
      : upgradeProduct === "together"
        ? tx("Subscribe to Together")
        : upgradeProduct === "long_pack"
          ? tx("Buy Long Pack")
          : upgradeProduct === "date_pack"
            ? tx("Buy Date Pack")
            : "Upgrade";

  const checkoutBlocked =
    billingConfig && upgradeProduct ? checkoutBlockedMessage(billingConfig) : null;

  // Crew is no longer sold (Squad replaces it as an invite-only beta); it
  // only stays listed for an account that still holds it.
  const paidTiers = PAID_TIERS.filter(
    (o) => o.id !== "crew" || (entitlement ? isActiveTier(entitlement, "crew") : false),
  );

  return (
    <>
      <section className="space-y-5">
        <div>
          {loading && !entitlement ? (
            <div className="space-y-2">
              <ShimmerSkeleton width={200} height={28} />
              <ShimmerSkeleton width={240} height={16} />
            </div>
          ) : (
            <>
              <h2 className="lp-serif text-2xl font-medium text-cream sm:text-3xl">
                {t("app.plan.title", { plan: tx(entitlement?.account_tier_label ?? "Try") })}
              </h2>
              <p className="mt-1 text-muted-foreground">{entitlement ? holding(entitlement, t) : t("app.plan.free")}</p>
            </>
          )}
          {earlyAccess && <p className="mt-1 text-primary">{t("app.plan.earlyAccess")}</p>}
        </div>

        <ul className="plan-tickets">
          {paidTiers.map((option) => {
            const isCurrent = entitlement ? isActiveTier(entitlement, option.id) : false;
            const isSuggested = !isCurrent && option.id === suggestProduct;
            return (
              <li key={option.id} className="lp-ticket-hold">
                <div className="lp-paper lp-ticket">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="lp-serif text-2xl">{tx(option.title)}</h3>
                    {isSuggested && <span className="text-sm text-[color:var(--amber-ink)]">{t("app.plan.suggested")}</span>}
                  </div>
                  <p className="mt-2 flex-1 text-[15px] text-[#5a4636]">{t(`app.plan.${option.id}`)}</p>
                  <p className="lp-price mt-6 text-[34px]">
                    {formatTierPrice(option.id, billingProductForTier(option.id, billingConfig?.products))}
                  </p>
                  <button
                    type="button"
                    disabled={loading || isCurrent}
                    data-suggested={isSuggested || undefined}
                    onClick={() => setUpgradeProduct(option.id)}
                    className="lp-ticket-cta"
                  >
                    {isCurrent ? t("app.plan.current") : t("app.plan.choose", { plan: option.title })}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {billingConfig && (
          <p className="text-[15px] text-muted-foreground">
            {isStoreCheckout(billingConfig)
              ? t("app.plan.payInApp")
              : t("app.plan.payWith", { rail: paymentRailLabel(billingConfig.payment_provider) })}
            {billingConfig.dev_checkout_enabled && tx(" Dev checkout on.")}
          </p>
        )}

        {squad && (
          <div className="editorial-card flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-6">
            <div>
              <h3 className="lp-serif text-xl text-cream">{tx("Squad")}</h3>
              <p className="mt-1 text-[15px] text-muted-foreground">
                {t(squad.state === "live" ? "app.plan.squadLive" : "app.plan.squad")}
              </p>
            </div>
            <Link to={squad.to} className="lp-btn-line">
              {t(
                squad.state === "pending"
                  ? "app.plan.squadPending"
                  : squad.state === "request"
                    ? "app.plan.squadRequest"
                    : "app.plan.squadOpen",
              )}
            </Link>
          </div>
        )}
      </section>

      <Dialog open={upgradeProduct !== null} onOpenChange={(open) => !open && setUpgradeProduct(null)}>
        <DialogContent className="border-white/10 bg-card/95 text-cream sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-semibold text-title">{upgradeTitle}</DialogTitle>
          </DialogHeader>
          {billingConfig && isStoreCheckout(billingConfig) ? (
            <StoreDownloadCta note={tx("{{upgradeTitle}} is available in the DateRoom app.", { upgradeTitle })} />
          ) : checkoutBlocked ? (
            <div className="space-y-4 text-body text-muted-foreground">
              <p>{checkoutBlocked}</p>
              {checkoutBlocked.includes("country") && (
                <Link
                  to="/settings"
                  className="btn-primary inline-flex w-full items-center justify-center py-3 font-semibold"
                  onClick={() => setUpgradeProduct(null)}
                >
                  {tx("Set country in profile")}
                </Link>
              )}
            </div>
          ) : billingConfig && upgradeProduct ? (
            <PaymentCheckout
              config={billingConfig}
              product={upgradeProduct}
              label={upgradeTitle}
              onConfigRefresh={refreshBilling}
              onComplete={refreshBilling}
            />
          ) : (
            <p className="text-body text-muted-foreground">{tx("Loading checkout…")}</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
