import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowDown } from "lucide-react";
import { DoorButton } from "./DoorButton";

/** Hero, out in the hall. Scrolling on walks through the door behind it. */
export function DoorScene({ start, join }: { start: string; join: string }) {
  const { t } = useTranslation();

  return (
    <section data-shot className="lp-hero">
      <div className="lp-hero-copy mx-auto w-full max-w-7xl px-5 sm:px-8">
        <h1 className="lp-h1 whitespace-pre-line">{t("landing2.hero.title")}</h1>
        <p className="mt-4 max-w-[27rem] text-[15px] leading-relaxed text-[#e4d8ca] sm:text-lg md:mt-6">
          {t("landing2.hero.subtitle")}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 md:mt-8">
          <DoorButton to={start}>{t("landing2.hero.write")}</DoorButton>
          <Link to={join} className="lp-textlink">{t("landing2.hero.enterCode")}</Link>
        </div>
      </div>
      <a href="#programme" className="lp-comein">
        {t("landing2.hero.comeIn")}
        <ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden />
      </a>
    </section>
  );
}
