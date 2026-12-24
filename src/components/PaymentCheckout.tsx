import { tx, useLang } from "@/i18n/tx";
import { isMpesaStillConfirming } from "@/lib/mpesaFlow";
import { useMemo, useState } from "react";
import { Loader2, MapPin, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  checkoutBlockedMessage,
  formatProductPrice,
  isStoreCheckout,
  paymentRailLabel,
  purchaseProduct,
  type BillingConfig,
  type BillableProduct,
  type CheckoutReturnPaths,
} from "@/lib/billing";
import { COUNTRIES, countryLabel, flagFor } from "@/lib/countries";
import { tierPriceForProduct } from "@/lib/tierPricing";
import { updateMe } from "@/lib/users";
import { cn } from "@/lib/utils";
import { StoreDownloadCta } from "@/components/StoreDownloadCta";

type PaymentCheckoutProps = {
  config: BillingConfig;
  product: BillableProduct;
  label: string;
  busy?: boolean;
  className?: string;
  returnPaths?: CheckoutReturnPaths;
  onComplete?: () => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  onConfigRefresh?: () => void | Promise<void>;
};

/**
 * Location-aware checkout — Stripe redirect for global users,
 * M-Pesa STK Push + phone field for KE/TZ/UG.
 */
export function PaymentCheckout({
  config,
  product,
  label,
  busy: busyProp,
  className,
  returnPaths,
  onComplete,
  onBusyChange,
  onConfigRefresh,
}: PaymentCheckoutProps) {
  useLang();
  const [phone, setPhone] = useState("");
  const [countryQuery, setCountryQuery] = useState("");
  const [savingCountry, setSavingCountry] = useState(false);
  const [internalBusy, setInternalBusy] = useState(false);
  const busy = busyProp ?? internalBusy;

  const productMeta = config.products.find((p) => p.id === product);
  const priceHint =
    tierPriceForProduct(product, config.products) ||
    (productMeta ? formatProductPrice(productMeta) : null);
  const isMpesa = config.payment_provider === "mpesa";
  const isStore = isStoreCheckout(config);
  const needsCountry = !config.country_code;
  const blocked = checkoutBlockedMessage(config);

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return COUNTRIES.slice(0, 8);
    return COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || countryLabel(c).toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    ).slice(0, 12);
  }, [countryQuery]);

  async function handleCountryPick(code: string) {
    setSavingCountry(true);
    try {
      await updateMe({ country: code });
      await onConfigRefresh?.();
      // Routing follows the server-persisted billing region, not this
      // profile country — so saving here doesn't change the payment rail.
      toast.success(tx("Location saved to your profile."));
    } catch (e) {
      toast.error(e instanceof Error ? tx(e.message) : tx("Could not save country."));
    } finally {
      setSavingCountry(false);
    }
  }

  async function handlePay() {
    if (blocked || needsCountry) return;
    const setBusy = (v: boolean) => {
      setInternalBusy(v);
      onBusyChange?.(v);
    };
    setBusy(true);
    try {
      const result = await purchaseProduct(product, config, phone, returnPaths);
      if (result === "completed") {
        toast.success(tx("Payment received — you're all set."));
        await onComplete?.();
      }
    } catch (e) {
      if (isMpesaStillConfirming(e)) toast.message(tx(e.message));
      else toast.error(e instanceof Error ? tx(e.message) : tx("Payment could not start."));
      setBusy(false);
    }
  }

  if (isStore) {
    return (
      <div className={cn("space-y-3", className)}>
        {priceHint && (
          <p className="text-label leading-relaxed text-muted-foreground">
            {label} · {priceHint}
          </p>
        )}
        <StoreDownloadCta />
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      {blocked && (
        <p className="rounded-xl border border-amber/25 bg-amber/10 px-3 py-2.5 text-label leading-relaxed text-amber/90">
          {blocked}
        </p>
      )}

      {needsCountry && !blocked && (
        <div className="space-y-2 rounded-xl border border-white/[0.08] bg-black/20 p-3">
          <label
            htmlFor="checkout-country"
            className="flex items-center gap-2 text-label text-muted-foreground"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            {tx("Your location")}
          </label>
          <input
            id="checkout-country"
            type="search"
            value={countryQuery}
            onChange={(e) => setCountryQuery(e.target.value)}
            placeholder={tx("Search country…")}
            className="w-full rounded-xl border border-white/[0.08] bg-black/25 py-3 px-4 text-body text-ondark placeholder:text-muted-foreground/45 focus:border-primary/25 focus:outline-none focus:ring-2 focus:ring-primary/35"
          />
          <ul className="max-h-40 space-y-1 overflow-y-auto">
            {filteredCountries.map((c) => (
              <li key={c.code}>
                <button
                  type="button"
                  disabled={savingCountry}
                  onClick={() => void handleCountryPick(c.code)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start text-body text-cream transition hover:bg-white/[0.06] disabled:opacity-50"
                >
                  <span aria-hidden>{flagFor(c.code)}</span>
                  <span className="flex-1">{countryLabel(c)}</span>
                  <span className="text-label text-muted-foreground">
                    {c.code}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-label leading-relaxed text-muted-foreground">
            {tx("Saved to your profile. Your payment region is set separately, so this doesn't change how you pay.")}
          </p>
        </div>
      )}

      {!needsCountry && isMpesa && !blocked && (
        <div className="space-y-2">
          <label
            htmlFor="mpesa-phone"
            className="block text-label text-muted-foreground"
          >
            {tx("M-Pesa number")}
          </label>
          <div className="relative">
            <Smartphone
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              id="mpesa-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={tx("07XX XXX XXX")}
              className="w-full rounded-xl border border-white/[0.08] bg-black/25 py-3.5 ps-10 pe-4 text-body text-ondark placeholder:text-muted-foreground/45 focus:border-primary/25 focus:outline-none focus:ring-2 focus:ring-primary/35"
            />
          </div>
          <p className="text-label leading-relaxed text-muted-foreground">
            {priceHint ? tx("You'll get an STK prompt on this phone. Pay with {{paymentRailLabel}} · {{priceHint}}.", { paymentRailLabel: paymentRailLabel(config.payment_provider), priceHint }) : tx("You'll get an STK prompt on this phone. Pay with {{paymentRailLabel}}.", { paymentRailLabel: paymentRailLabel(config.payment_provider) })}
          </p>
        </div>
      )}

      {!needsCountry && !isMpesa && !blocked && (
        <p className="text-label leading-relaxed text-muted-foreground">
          {priceHint ? tx("You'll complete checkout on Stripe · {{priceHint}}.", { priceHint }) : tx("You'll complete checkout on Stripe.")}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handlePay()}
        disabled={
          busy ||
          Boolean(blocked) ||
          needsCountry ||
          (isMpesa && !needsCountry && !phone.trim())
        }
        className="btn-primary focus-ring flex w-full items-center justify-center gap-2 py-4 font-semibold"
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {isMpesa ? tx("Waiting for M-Pesa…") : tx("Opening {{paymentRailLabel}}…", { paymentRailLabel: paymentRailLabel(config.payment_provider) })}
          </>
        ) : needsCountry ? (
          tx("Pick your country first")
        ) : (
          <>
            {label}
            {!isMpesa && priceHint ? ` · ${priceHint}` : null}
          </>
        )}
      </button>
    </div>
  );
}
