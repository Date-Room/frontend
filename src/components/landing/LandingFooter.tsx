import { tx, txMark, useLang } from "@/i18n/tx";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Play, Smartphone } from "lucide-react";
import { LandingLanguageMenu } from "@/components/LandingLanguageMenu";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStores";
import { DoorButton } from "./DoorButton";
import { JoinForm } from "./JoinForm";

const STORES = [
  { url: APP_STORE_URL, top: "landing2.final.appStoreTop", name: txMark("App Store"), Icon: Smartphone },
  { url: PLAY_STORE_URL, top: "landing2.final.googleTop", name: txMark("Google Play"), Icon: Play },
];

/** Back in the hall, door still ajar: the last ask, then the small print. */
export function LandingFooter({ start }: { start: string }) {
  useLang();
  const { t } = useTranslation();
  const link = "text-[#c9bcae] transition-colors hover:text-lpcream";

  return (
    <>
      <section data-shot className="lp-close">
        <div className="relative mx-auto w-full max-w-7xl px-5 sm:px-8">
          <div className="max-w-[34rem]">
            <h2 className="lp-h1">{t("landing2.final.title")}</h2>
            <p className="mt-4 text-[17px] text-[#e4d8ca]">{t("landing2.final.subtitle")}</p>
            <DoorButton to={start} className="mt-7">{t("landing2.hero.write")}</DoorButton>
            <div className="lp-glass mt-10 p-5">
              <h3 className="lp-serif mb-1 text-center text-xl">{t("landing2.final.received")}</h3>
              <JoinForm wide />
            </div>
          </div>
        </div>
      </section>
      <footer className="lp-floor text-[15px]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-8 px-5 py-12 sm:px-8 md:grid-cols-[1.8fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <div className="lp-serif text-2xl text-lpcream">{tx("DateRoom")}</div>
            <p className="mt-1 text-[#b3a89f]">{t("landing2.footer.tagline")}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              {STORES.map(({ url, top, name, Icon }) => (
                <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-xl border border-[#5a4b42] px-4 py-2 text-lpcream transition-colors hover:border-lpcream">
                  <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden />
                  <span className="leading-tight"><span className="block text-xs text-[#b3a89f]">{t(top)}</span>{name}</span>
                </a>
              ))}
            </div>
          </div>
          <ul className="space-y-2">
            <li><a href="#dates" className={link}>{t("landing2.footer.dates")}</a></li>
            <li><a href="#pricing" className={link}>{t("landing2.footer.pricing")}</a></li>
            <li><Link to="/support" className={link}>{t("landing2.footer.help")}</Link></li>
          </ul>
          <ul className="space-y-2">
            <li><Link to="/child-safety" className={link}>{t("landing2.footer.safety")}</Link></li>
            <li><Link to="/privacy" className={link}>{t("landing2.footer.privacy")}</Link></li>
            <li><Link to="/terms" className={link}>{t("landing2.footer.terms")}</Link></li>
          </ul>
          <ul className="col-span-2 flex items-center justify-between gap-4 md:col-span-1 md:block md:space-y-3">
            <li><a href="mailto:support@dateroom.io" className={link}>{t("landing2.footer.contact")}</a></li>
            <li className="inline-block"><LandingLanguageMenu align="up" /></li>
          </ul>
        </div>
        <p className="mx-auto max-w-7xl px-5 pb-8 text-[13px] text-[#b3a89f] sm:px-8">
          {t("landing2.footer.copyright", { year: new Date().getFullYear() })}
        </p>
      </footer>
    </>
  );
}
