import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Sparkles } from "lucide-react";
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
  tierPricingMeta,
} from "@/lib/tierPricing";
import { cn } from "@/lib/utils";
import { PlanTierCard } from "@/components/billing/PlanTierCard";

type TierOption = {
  id: AccountTier;
  product: BillableProduct | null;
  title: string;
  desc: string;
  emoji: string;
};

const TIER_OPTIONS: TierOption[] = [
  {
    id: "try",
    product: null,
    title: "Try",
    desc: "One free session, 20 minutes.",
    emoji: "🕯️",
  },
  {
    id: "date_pack",
    product: "date_pack",
    title: "Date Pack",
    desc: "Three sessions, 1 hour each.",
    emoji: "💌",
  },
  {
    id: "long_pack",
    product: "long_pack",
    title: "Long Pack",
    desc: "Five sessions, 2 hours each.",
    emoji: "🌙",
  },
  {
    id: "together",
    product: "together",
    title: "Together",
    desc: "A persistent room, just for the two of you.",
    emoji: "🏠",
  },
  {
    id: "crew",
    product: "crew",
    title: "Crew",
    desc: "Group watch parties for up to 5 people.",
    emoji: "🎬",
  },
];

function tierOption(id: AccountTier): TierOption {
  return TIER_OPTIONS.find((t) => t.id === id) ?? TIER_OPTIONS[0];
}

function currentTierDetail(entitlement: Entitlement): string {
  if (entitlement.has_active_subscription) {
    return entitlement.account_tier === "crew"
      ? "Subscription active · group watch"
      : "Subscription active · persistent room";
  }
  const parts: string[] = [];
  if (entitlement.account_tier === "try") {
    parts.push("Free · 20-minute sessions");
  } else {
    parts.push(entitlement.account_tier_label || tierOption(entitlement.account_tier).title);
  }
  if (entitlement.date_pack_remaining > 0) {
    parts.push(`${entitlement.date_pack_remaining} Date Pack session${entitlement.date_pack_remaining === 1 ? "" : "s"} left`);
  }
  if (entitlement.long_pack_remaining > 0) {
    parts.push(`${entitlement.long_pack_remaining} Long Pack session${entitlement.long_pack_remaining === 1 ? "" : "s"} left`);
  }
  if ((entitlement.together_remaining ?? 0) > 0 && !entitlement.has_active_subscription) {
    parts.push(`${entitlement.together_remaining} Together credit${(entitlement.together_remaining ?? 0) === 1 ? "" : "s"}`);
  }
  if ((entitlement.crew_remaining ?? 0) > 0 && entitlement.account_tier !== "crew") {
    parts.push(`${entitlement.crew_remaining} Crew credit${(entitlement.crew_remaining ?? 0) === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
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
}: {
  entitlement: Entitlement | undefined;
  billingConfig: BillingConfig | undefined;
  loading?: boolean;
  /** @deprecated Layout is always full-width on profile. */
  dense?: boolean;
}) {
  const queryClient = useQueryClient();
  const [upgradeProduct, setUpgradeProduct] = useState<BillableProduct | null>(null);

  const earlyAccess = billingConfig && !billingConfig.paywall_enabled;
  const currentTier = entitlement?.account_tier ?? "try";
  const currentMeta = tierOption(currentTier);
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
      ? "Subscribe to Crew"
      : upgradeProduct === "together"
        ? "Subscribe to Together"
        : upgradeProduct === "long_pack"
          ? "Buy Long Pack"
          : upgradeProduct === "date_pack"
            ? "Buy Date Pack"
            : "Upgrade";

  const checkoutBlocked =
    billingConfig && upgradeProduct ? checkoutBlockedMessage(billingConfig) : null;

  // Crew is no longer sold (Squad replaces it as an invite-only beta); it
  // only stays listed for an account that still holds it.
  const paidTiers = TIER_OPTIONS.filter(
    (o) => o.product && (o.id !== "crew" || (entitlement ? isActiveTier(entitlement, "crew") : false)),
  );

  return (
    <>
      <section>
        <div className="editorial-card overflow-hidden">
          <div className="relative border-b border-white/[0.06] bg-gradient-to-br from-primary/[0.12] via-transparent to-transparent px-5 py-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary/85">Your plan</p>
                {loading && !entitlement ? (
                  <div className="mt-2 space-y-2">
                    <ShimmerSkeleton width={160} height={28} />
                    <ShimmerSkeleton width={220} height={14} />
                  </div>
                ) : (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/30 text-lg ring-1 ring-primary/30">
                      {currentMeta.emoji}
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl italic text-cream sm:text-2xl">
                        {entitlement?.account_tier_label ?? currentMeta.title}
                      </h2>
                      <p className="mt-0.5 line-clamp-2 max-w-xl text-sm text-muted-foreground">
                        {entitlement ? currentTierDetail(entitlement) : currentMeta.desc}
                      </p>
                    </div>
                  </div>
                )}
              </div>
              {suggestProduct && !loading && (
                <button
                  type="button"
                  onClick={() => setUpgradeProduct(suggestProduct)}
                  className="btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold shadow-[0_12px_32px_rgba(232,166,83,0.22)]"
                >
                  Upgrade
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            {earlyAccess && (
              <p className="mt-3 rounded-lg border border-primary/20 bg-primary/[0.06] px-3 py-1.5 text-xs leading-snug text-cream/80">
                Early access — everything is unlocked while we&apos;re in beta.
              </p>
            )}
          </div>

          {billingConfig && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-2 text-xs text-muted-foreground sm:px-6">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-primary" aria-hidden />
                {isStoreCheckout(billingConfig)
                  ? "Purchases happen in the DateRoom app"
                  : `Pay with ${paymentRailLabel(billingConfig.payment_provider)}`}
              </span>
              {billingConfig.dev_checkout_enabled && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
                  Dev checkout on
                </span>
              )}
            </div>
          )}

          <div className="border-b border-white/[0.06] px-5 py-2.5 text-center sm:px-6">
            <p className="text-sm font-medium text-cream">Upgrade your plan</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pick a pack or subscription — your current plan is marked below.
            </p>
          </div>

          <ul className="flex flex-wrap justify-center gap-3 p-3 sm:gap-3.5 sm:p-4">
            {paidTiers.map((option) => {
              const meta = billingProductForTier(option.id, billingConfig?.products);
              const price = formatTierPrice(option.id, meta);
              const unit = tierPricingMeta(option.id).unit;
              const isCurrent = entitlement ? isActiveTier(entitlement, option.id) : false;
              const isSuggested = option.product === suggestProduct;

              return (
                <li key={option.id} className="w-full max-w-[16.75rem] sm:w-[16.75rem]">
                  <PlanTierCard
                    emoji={option.emoji}
                    title={option.title}
                    price={price}
                    description={unit ? `${option.desc} · ${unit}` : option.desc}
                    actionLabel={isCurrent ? "Your plan" : "Upgrade"}
                    badge={isCurrent ? "current" : isSuggested ? "suggested" : null}
                    selected={isCurrent}
                    disabled={loading || isCurrent || !option.product}
                    onClick={() => option.product && setUpgradeProduct(option.product)}
                  />
                </li>
              );
            })}
          </ul>

          {/* Squad (beta) — friend nights, by request */}
          <div className="border-t border-white/[0.06] px-5 py-2 sm:px-6">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-lg" aria-hidden>
                🛋️
              </span>
              <div className="min-w-0 flex-1">
                <span className="font-medium text-cream">Squad</span>
                <span className="text-muted-foreground"> · beta, a room for 2 to 5 friends</span>
              </div>
              <Link
                to="/squad"
                className="focus-ring rounded-full border border-primary/35 bg-primary/15 px-3 py-1 text-label font-semibold uppercase tracking-[0.12em] text-primary hover:bg-primary/20"
              >
                Request access
              </Link>
            </div>
          </div>

          {/* Free Try tier — reference row */}
          <div className="border-t border-white/[0.06] px-5 py-2 sm:px-6">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-lg" aria-hidden>
                {TIER_OPTIONS[0].emoji}
              </span>
              <div className="min-w-0 flex-1">
                <span className="font-medium text-cream">Try</span>
                <span className="text-muted-foreground"> — free 20-minute session for every account</span>
              </div>
              {currentTier === "try" && (
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-label font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Included
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      <Dialog open={upgradeProduct !== null} onOpenChange={(open) => !open && setUpgradeProduct(null)}>
        <DialogContent className="border-white/10 bg-card/95 text-cream sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-semibold text-title">{upgradeTitle}</DialogTitle>
          </DialogHeader>
          {billingConfig && isStoreCheckout(billingConfig) ? (
            <StoreDownloadCta note={`${upgradeTitle} is available in the DateRoom app.`} />
          ) : checkoutBlocked ? (
            <div className="space-y-4 text-body text-muted-foreground">
              <p>{checkoutBlocked}</p>
              {checkoutBlocked.includes("country") && (
                <Link
                  to="/settings"
                  className="btn-primary inline-flex w-full items-center justify-center rounded-[1.15rem] py-3 font-semibold"
                  onClick={() => setUpgradeProduct(null)}
                >
                  Set country in profile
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
            <p className="text-body text-muted-foreground">Loading checkout…</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
