import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TIER_PRICING } from "@/lib/tierPricing";

type Group = { name: string; admit: string; cta: string; plans: { name: string; unit: string }[] };

/** Squad has no tier in TIER_PRICING while it is in beta: the USD pack price per seat. */
const SQUAD_SEAT_PRICE = "$0.99";

/** Three kinds of date, three tickets. `links` runs in ticket order. */
export function PriceTickets({ links }: { links: string[] }) {
  const { t } = useTranslation();
  const groups = t("landing2.pricing.groups", { returnObjects: true }) as Group[];
  const prices = [
    [t("landing2.pricing.free"), TIER_PRICING.date_pack.priceLabel, TIER_PRICING.long_pack.priceLabel],
    [TIER_PRICING.together.priceLabel],
    [SQUAD_SEAT_PRICE],
  ];

  return (
    <section id="pricing" data-shot className="lp-scene">
      <div className="mx-auto max-w-6xl">
        <h2 className="lp-h2 mx-auto max-w-2xl text-center">{t("landing2.pricing.title")}</h2>
        <div className="lp-tickets mt-10">
          {groups.map((group, g) => (
            <article key={group.name} className="lp-ticket-hold">
              <div className="lp-paper lp-ticket">
              <header className="flex items-baseline justify-between gap-4">
                <h3 className="lp-serif text-2xl">{group.name}</h3>
                <span className="shrink-0 text-[13px] text-[#5a4636]">{group.admit}</span>
              </header>
              <ul className="mt-5 flex-1">
                {group.plans.map((plan, i) =>
                  group.plans.length > 1 ? (
                    <li key={plan.name} className="flex items-center justify-between gap-4 border-t border-[#2a1d15]/10 py-3 first:border-0 first:pt-0">
                      <span>
                        <span className="block text-[17px]">{plan.name}</span>
                        <span className="block text-[15px] text-[#5a4636]">{plan.unit}</span>
                      </span>
                      <span className="lp-price text-[30px]">{prices[g][i]}</span>
                    </li>
                  ) : (
                    <li key={plan.name}>
                      <span className="lp-price block text-[56px]">{prices[g][i]}</span>
                      <span className="mt-3 block text-[17px]">{plan.name}</span>
                      <span className="block text-[15px] text-[#5a4636]">{plan.unit}</span>
                    </li>
                  ),
                )}
              </ul>
              <Link to={links[g]} className="lp-ticket-cta">{group.cta}</Link>
              </div>
            </article>
          ))}
        </div>
        <p className="mx-auto mt-8 max-w-2xl text-center text-[15px] text-[#e4d8ca]">{t("landing2.pricing.note")}</p>
      </div>
    </section>
  );
}
