/**
 * What people paid, by where they are: Kenya in KES, Morocco in MAD and
 * everyone else in USD. There is no grand total, because the three are
 * different currencies.
 */
import type { MarketRevenue, RevenueRates } from "@/lib/admin";
import { HeadlineTile } from "./AdminUI";
import { countryName, flag } from "./CountryBars";
import { formatMoney } from "./money";

const MARKET: Record<MarketRevenue["market"], { mark: string; name: string }> = {
  KE: { mark: "🇰🇪", name: "Kenya" },
  MA: { mark: "🇲🇦", name: "Morocco" },
  other: { mark: "🌍", name: "Everyone else" },
};

/** Pure: the card for one chosen country, or all three. */
export function marketsFor(markets: MarketRevenue[], country: string | null): MarketRevenue[] {
  if (!country) return markets;
  const code = country.toUpperCase();
  const market = code === "KE" || code === "MA" ? code : "other";
  return markets.filter((m) => m.market === market);
}

/** Pure: the big number. "≈" and whole units once anything in it was converted. */
export function marketTotal(m: MarketRevenue): string {
  const converted = m.paid.some((p) => p.currency !== m.currency && p.converted != null);
  return converted ? `≈ ${formatMoney(Math.round(m.amount), m.currency)}` : formatMoney(m.amount, m.currency);
}

/** Pure: what the big number is made of, and what it leaves out. */
export function marketNotes(m: MarketRevenue): string[] {
  const foreign = m.paid.filter((p) => p.currency !== m.currency);
  const converted = foreign.filter((p) => p.converted != null).map((p) => formatMoney(p.amount, p.currency));
  const left = foreign.filter((p) => p.converted == null).map((p) => formatMoney(p.amount, p.currency));
  return [
    converted.length > 0 ? `Includes ${converted.join(" and ")}, converted` : "",
    left.length > 0 ? `+ ${left.join(" and ")}, not in the total (no rate)` : "",
    m.no_amount > 0 ? `${m.no_amount} of them from Google Play, amount not reported` : "",
  ].filter(Boolean);
}

export function RevenueByMarket({
  markets,
  rates,
  period,
  country,
  roomFilter,
}: {
  markets: MarketRevenue[];
  rates?: RevenueRates;
  period: string;
  country: string | null;
  /** A room filter is on; payments can't be split by it. */
  roomFilter: boolean;
}) {
  const shown = marketsFor(markets, country);
  const converted = shown.some((m) => m.paid.some((p) => p.currency !== m.currency && p.converted != null));
  return (
    <section aria-label="Revenue from payments" className="space-y-2">
      <div className={shown.length > 1 ? "grid gap-3 md:grid-cols-3" : "grid gap-3"}>
        {shown.map((m) => {
          const place = m.market === "other" && country ? { mark: flag(country), name: countryName(country) } : MARKET[m.market];
          const buyers = m.sales > 0 ? ` from ${m.buyers.toLocaleString("en")} ${m.buyers === 1 ? "person" : "people"}` : "";
          return (
            <HeadlineTile
              key={m.market}
              size="md"
              label={<>Revenue · <span aria-hidden>{place.mark}</span> {place.name}</>}
              value={marketTotal(m)}
              sub={`${m.sales.toLocaleString("en")} ${m.sales === 1 ? "payment" : "payments"}${buyers}, ${period}`}
            >
              {marketNotes(m).map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
            </HeadlineTile>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Real payments, before refunds and store fees. The card depends on where the person is, not the currency they paid in.
        {converted && rates && ` Converted at fixed rates from ${new Date(`${rates.as_of}T12:00:00`).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })}: 1 USD = ${Object.entries(rates.per_usd).map(([c, r]) => `${r} ${c}`).join(" = ")}.`}
        {roomFilter && " The room filter doesn't apply to payments."}
      </p>
    </section>
  );
}
