import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { ChoiceTabs } from "./ChoiceTabs";

/** One moment, two screens: the note is on yours and not on theirs. */
export function ChaperonViews() {
  const { t } = useTranslation();
  const [view, setView] = useState(0);
  const mine = view === 0;

  return (
    <section id="chaperon" data-shot className="lp-scene">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="lp-h2">{t("landing2.chaperon.title")}</h2>
          <p className="mt-5 text-[17px] leading-relaxed text-[#e4d8ca]">{t("landing2.chaperon.body")}</p>
          <dl className="mt-7 space-y-4 text-[17px]">
            <div>
              <dt className="font-medium text-lpcream">{t("landing2.chaperon.protect")}</dt>
              <dd className="text-[#e4d8ca]">{t("landing2.chaperon.protectBody")}</dd>
            </div>
            <div>
              <dt className="font-medium text-lpcream">{t("landing2.chaperon.coach")}</dt>
              <dd className="text-[#e4d8ca]">{t("landing2.chaperon.coachBody")}</dd>
            </div>
          </dl>
          <p className="mt-7 text-[15px] leading-relaxed text-[#d8cbbd]">{t("landing2.chaperon.also")}</p>
        </div>
        <div>
          <ChoiceTabs
            label={t("landing2.chaperon.view")}
            options={[t("landing2.chaperon.yours"), t("landing2.chaperon.theirs")]}
            value={view}
            onChange={setView}
            className="mb-4"
          />
          <div className="lp-screen">
            <img src={mine ? "/landing/her-wide.webp" : "/landing/him-wide.webp"} alt="" width={1080} height={810} loading="lazy" />
            <div className="lp-note" aria-live="polite">
              {mine ? (
                <>
                  <p className="flex items-center gap-2 text-[13px] text-lppeachsoft">
                    <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden />
                    {t("landing2.chaperon.noteLabel")}
                  </p>
                  <p className="mt-2 text-[17px] leading-relaxed text-lpcream">{t("landing2.chaperon.noteBody")}</p>
                </>
              ) : (
                <>
                  <p className="text-[17px] text-lpcream">{t("landing2.chaperon.theirsNone")}</p>
                  <p className="mt-2 text-[15px] text-[#e4d8ca]">{t("landing2.chaperon.theirsTold")}</p>
                </>
              )}
            </div>
          </div>
          <p className="mt-3 text-[13px] text-[#d8cbbd]">{t("landing2.chaperon.example")}</p>
        </div>
      </div>
    </section>
  );
}
