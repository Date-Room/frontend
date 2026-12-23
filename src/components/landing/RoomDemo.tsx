import { useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceTabs } from "./ChoiceTabs";
import { Keyhole } from "./Keyhole";

type Pair = { a: string; b: string; theirs: "a" | "b"; same: string; split: string };

function Face({ who, name }: { who: "her" | "him"; name: string }) {
  return (
    <figure className="lp-face">
      <picture>
        <source media="(max-width: 767px)" srcSet={`/landing/${who}-wide.webp`} />
        <img src={`/landing/${who}.webp`} alt="" width={900} height={1200} loading="lazy" />
      </picture>
      <figcaption>{name}</figcaption>
    </figure>
  );
}

function Deck() {
  const { t } = useTranslation();
  const questions = t("landing2.room.deck.questions", { returnObjects: true }) as string[];
  const [index, setIndex] = useState(0);
  const [turned, setTurned] = useState(false);

  function press() {
    if (turned) setIndex((i) => (i + 1) % questions.length);
    setTurned(!turned);
  }

  return (
    <>
      <div className="lp-card" data-turned={turned}>
        <div className="lp-card-face lp-card-back" aria-hidden={turned}>
          <Keyhole className="h-16 w-16 text-[#e3b880]" />
          <span>{t("landing2.room.deck.back")}</span>
        </div>
        <div className="lp-card-face lp-card-front" aria-live="polite">
          {turned && (
            <>
              <p className="lp-serif text-[22px] leading-snug sm:text-[28px]">{questions[index]}</p>
              <span className="text-[13px] tabular-nums text-[#6e5646]">
                {t("landing2.room.deck.count", { n: index + 1, total: questions.length })}
              </span>
            </>
          )}
        </div>
      </div>
      <button type="button" onClick={press} className="lp-btn-line">
        {turned ? t("landing2.room.deck.next") : t("landing2.room.deck.turn")}
      </button>
    </>
  );
}

function ThisOrThat() {
  const { t } = useTranslation();
  const pairs = t("landing2.room.tot.pairs", { returnObjects: true }) as Pair[];
  const [index, setIndex] = useState(0);
  const [mine, setMine] = useState<"a" | "b" | null>(null);
  const pair = pairs[index];

  function next() {
    setIndex((i) => (i + 1) % pairs.length);
    setMine(null);
  }

  return (
    <>
      <div className="lp-tot">
        {(["a", "b"] as const).map((side) => (
          <button key={side} type="button" aria-pressed={mine === side} data-theirs={mine !== null && pair.theirs === side} disabled={mine !== null} onClick={() => setMine(side)}>
            {pair[side]}
          </button>
        ))}
        <p aria-live="polite">
          {mine === null ? (
            t("landing2.room.tot.prompt")
          ) : (
            <>
              <strong>{t("landing2.room.tot.theyPicked", { pick: pair[pair.theirs] })}</strong>
              <br />
              {mine === pair.theirs ? pair.same : pair.split}
            </>
          )}
        </p>
      </div>
      <button type="button" onClick={next} disabled={mine === null} className="lp-btn-line">
        {t("landing2.room.tot.next")}
      </button>
    </>
  );
}

/** Tile art, in the order of `landing2.room.also`. */
const ALSO_ART = ["the-36", "truth-or-dare", "2-truths", "rank-it", "pick-a-door", "guacamole", "watch", "dj"];

/** A working corner of the product: turn a real kind of card, play a real kind of round. */
export function RoomDemo() {
  const { t } = useTranslation();
  const [game, setGame] = useState(0);
  const also = t("landing2.room.also", { returnObjects: true }) as string[];

  return (
    <section id="programme" data-shot className="lp-scene lp-scene-first">
      <div className="mx-auto max-w-5xl">
        <div className="text-center">
          <h2 className="lp-h2">{t("landing2.room.title")}</h2>
          <p className="mx-auto mt-3 max-w-md text-[17px] text-[#efe3d4]">{t("landing2.room.subtitle")}</p>
        </div>
        <div className="lp-room mt-8" role="group" aria-label={t("landing2.room.example")}>
          <Face who="her" name={t("landing2.room.them")} />
          <div className="lp-table">
            <ChoiceTabs
              label={t("landing2.room.example")}
              options={[t("landing2.room.tabs.deck"), t("landing2.room.tabs.tot")]}
              value={game}
              onChange={setGame}
              className="justify-center"
            />
            {game === 0 ? <Deck /> : <ThisOrThat />}
          </div>
          <Face who="him" name={t("landing2.room.you")} />
        </div>
        <h3 className="lp-serif mt-12 text-center text-2xl">{t("landing2.room.alsoLabel")}</h3>
        <ul className="lp-also mt-5" tabIndex={0} aria-label={t("landing2.room.alsoLabel")}>
          {also.map((name, i) => (
            <li key={name} style={{ "--i": i - (also.length - 1) / 2 } as CSSProperties}>
              <img src={`/dock-tiles/${ALSO_ART[i]}.webp`} alt="" width={512} height={512} loading="lazy" />
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
