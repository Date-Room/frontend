import { tx, uiLocale, useLang } from "@/i18n/tx";
import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Check, History, Heart } from "lucide-react";
import { CardPage } from "@/components/CardPage";
import { FormSkeleton } from "@/components/skeletons/AppSkeletons";
import { PaymentCheckout } from "@/components/PaymentCheckout";
import {
  getBillingConfig,
  getSubscriptionStatus,
  paymentRailLabel,
} from "@/lib/billing";

/**
 * Paywall — premium subscription pitch with location-aware checkout.
 */
export default function Paywall() {
  useLang();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const isSuccess = params.get("status") === "success";

  const {
    data: status,
    isLoading: statusLoading,
    refetch,
  } = useQuery({
    queryKey: ["subscription-status"],
    queryFn: getSubscriptionStatus,
    staleTime: 10_000,
  });

  const { data: config, isLoading: configLoading } = useQuery({
    queryKey: ["billing-config"],
    queryFn: getBillingConfig,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!isSuccess) return;
    if (status?.entitled) return;
    const t = window.setTimeout(() => void refetch(), 2000);
    return () => window.clearTimeout(t);
  }, [isSuccess, status?.entitled, refetch]);

  async function refreshBilling() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["subscription-status"] }),
      queryClient.invalidateQueries({ queryKey: ["billing-config"] }),
      queryClient.invalidateQueries({ queryKey: ["entitlement"] }),
    ]);
  }

  if (statusLoading || configLoading || !status || !config) {
    return (
      <CardPage maxWidth="sm:max-w-md">
        <FormSkeleton lines={3} />
      </CardPage>
    );
  }

  const open = !status.paywall_enabled;
  const entitled = status.entitled === true;

  return (
    <CardPage
      title={isSuccess ? tx("Welcome in") : tx("DateRoom Premium")}
      onBack={() => navigate(-1)}
      maxWidth="sm:max-w-lg lg:max-w-xl"
      bodyClassName="animate-float-up space-y-7"
    >
      <header className="text-center space-y-3">
        <h2 className="font-serif font-medium text-cream text-2xl sm:text-3xl">
          {open
            ? tx("Everything's open right now")
            : entitled
              ? tx("You're all set")
              : tx("Keep the room going forever")}
        </h2>
        <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
          {open
            ? tx("We haven't turned on the paywall yet — every feature is free during the early access window.")
            : entitled
              ? tx("Your subscription unlocks persistent rooms, recap timelines, and every activity that ships.")
              : tx("Persistent Our Rooms, ongoing recaps, and full access to every activity we ship — for the two of you.")}
        </p>
        {!open && (
          <p className="text-[13px] text-muted-foreground">
            {!entitled && config.payment_provider ? tx("Account tier · {{account_tier_label}} · Pay with {{paymentRailLabel}}", { account_tier_label: tx(status.account_tier_label), paymentRailLabel: paymentRailLabel(config.payment_provider) }) : tx("Account tier · {{account_tier_label}}", { account_tier_label: tx(status.account_tier_label) })}
          </p>
        )}
      </header>

      {!open && !entitled && (
        <section className="editorial-card p-5 space-y-3">
          {[
            { Icon: Heart, label: tx("Persistent Our Room"), desc: tx("Same code, every night.") },
            { Icon: History, label: tx("Recap timeline"), desc: tx("Replay how the date played out.") },
            { Icon: Check, label: tx("All activities, every release"), desc: tx("New games unlock automatically.") },
          ].map(({ Icon, label, desc }) => (
            <div key={label} className="flex items-start gap-3">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium text-cream">{label}</p>
                <p className="text-xs text-muted-foreground">{desc}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {entitled && status.subscription && (
        <section className="editorial-card p-5 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{tx("Status")}</span>
            <span className="pill-live">{tx(status.subscription.status)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{tx("Renews")}</span>
            <span className="tabular-nums text-cream">
              {new Date(status.subscription.current_period_end).toLocaleDateString(uiLocale())}
            </span>
          </div>
        </section>
      )}

      <div className="space-y-3">
        {!open && !entitled && (
          <PaymentCheckout
            config={config}
            product="together"
            label={tx("Subscribe with Together")}
            onComplete={refreshBilling}
          />
        )}
        {(open || entitled) && (
          <button
            type="button"
            onClick={() => navigate("/home")}
            className="btn-primary focus-ring w-full py-4 font-semibold"
          >
            {tx("Back to our rooms")}
          </button>
        )}
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {tx("Cancel anytime. We never charge without your explicit go-ahead.")}
      </p>
    </CardPage>
  );
}
