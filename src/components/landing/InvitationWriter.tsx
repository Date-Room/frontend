import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceTabs } from "./ChoiceTabs";
import { DoorButton } from "./DoorButton";
import { Keyhole } from "./Keyhole";

type Card = {
  tab: string; to: string; what: string; when: string; bring: string; note: string;
  admit: string; terms: string; code: string; pin: string; cta: string; alt: string;
};
type Step = { t: string; d: string };

const ART = ["/landing/table.webp", "/dock-tiles/fridge-notes.webp", "/dock-tiles/most-likely.webp"];

/** Pick who it is for and the invitation rewrites itself. `links` runs in card order. */
export function InvitationWriter({ links }: { links: string[] }) {
  const { t } = useTranslation();
  const [who, setWho] = useState(0);
  const cards = t("landing2.invite.cards", { returnObjects: true }) as Card[];
  const steps = t("landing2.invite.steps", { returnObjects: true }) as Step[];
  const card = cards[who];

  return (
    <section id="dates" data-shot className="lp-scene">
      <div className="mx-auto max-w-5xl">
        <h2 className="lp-h2 text-center">{t("landing2.invite.title")}</h2>
        <ChoiceTabs
          label={t("landing2.invite.choose")}
          options={cards.map((c) => c.tab)}
          value={who}
          onChange={setWho}
          className="mt-6 justify-center"
        />
        <div className="lp-lift mt-8">
        <article key={who} className="lp-paper lp-invitation" aria-live="polite">
          <img src={ART[who]} alt={card.alt} loading="lazy" />
          <div className="lp-letter">
            <p className="text-[15px] text-[#5a4636]">{t("landing2.invite.to")} <span className="lp-serif text-xl text-[#2a1d15]">{card.to}</span></p>
            <p className="mt-5 text-[15px] text-[#5a4636]">{t("landing2.invite.invited")}</p>
            <p className="lp-serif text-[38px] leading-tight md:text-[52px]">{card.what}</p>
            <p className="mt-3 text-[17px]">{card.when}</p>
            <p className="mt-5 text-[15px] text-[#5a4636]">{t("landing2.invite.bring")}</p>
            <p className="text-[17px]">{card.bring}</p>
            <p className="mt-5 text-[15px] text-[color:var(--amber-ink)]">{card.note}</p>
          </div>
          <span className="lp-seal" aria-hidden><Keyhole /></span>
          <dl className="lp-stub">
            <div><dt>{card.admit}</dt><dd>{card.terms}</dd></div>
            <div><dt>{t("landing2.invite.code")}</dt><dd className="font-mono" dir="ltr">{card.code}</dd></div>
            <div><dt>{t("landing2.invite.pin")}</dt><dd className="font-mono" dir="ltr">{card.pin}</dd></div>
          </dl>
        </article>
        </div>
        <div className="mt-8 text-center">
          <DoorButton to={links[who]}>{card.cta}</DoorButton>
        </div>
        <ol className="mt-14 grid gap-6 sm:grid-cols-3 sm:gap-8">
          {steps.map((step) => (
            <li key={step.t}>
              <h3 className="lp-serif text-xl">{step.t}</h3>
              <p className="mt-1 text-[15px] text-[#e4d8ca]">{step.d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
