import { tx, txRich, useLang } from "@/i18n/tx";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReducedActivity } from "@/lib/activities/useReducedActivity";
import {
  OB_PASSES,
  OB_REACTIONS,
  OB_TOPICS,
  OB_WRITE_MAX,
  OB_WRITE_MIN,
  buildObDeck,
  initialObState,
  obFromJson,
  obSlots,
  obTopic,
  reduceOb,
  rollTopicQuestions,
} from "@/lib/activities/openBook";
import { setHelpNow } from "@/lib/activityHelpNow";
import { useCinematic, type CinematicStep } from "@/lib/stagecraft/cinematic";
import { GameLanding } from "@/lib/stagecraft/GameLanding";
import { useTypewriter } from "@/lib/stagecraft/typewriter";
import { usePartnerName } from "@/lib/stagecraft/usePartnerName";
import { TRY_CAPS, useTryRoom } from "@/lib/tryDemo";
import { TryCurtain } from "@/components/TryCurtain";

/**
 * Open Book (activity id "questions") — draft topics, not questions. See
 * lib/activities/openBook.ts for the rules. This component keeps the old
 * QuestionDeck name/file so the launcher wiring stays untouched.
 */

const DEAL_STEPS: CinematicStep[] = [
  { id: "shuffle", at: 0 },
  { id: "bins", at: 1000 },
  { id: "card", at: 2600 },
];

const HEAT_STYLE: Record<string, string> = {
  Warm: "text-muted-foreground",
  Real: "text-amber-300",
  Close: "text-rose",
};

export function QuestionDeck() {
  useLang();
  const { state, emit, senderId } = useReducedActivity(
    "questions",
    initialObState,
    obFromJson,
    reduceOb,
  );
  const partnerName = usePartnerName();
  const tryRoom = useTryRoom();
  const obCapped = tryRoom && state.phase === "play" && state.card >= TRY_CAPS.open_book_cards;
  const [draftText, setDraftText] = useState("");
  const [binPick, setBinPick] = useState<string | null>(null);
  const [swapPick, setSwapPick] = useState<string | null>(null);

  const accentBtn = "rounded-full text-primary-foreground transition hover:opacity-90 disabled:opacity-50";
  const accentStyle = { backgroundColor: "var(--room-accent)" } as const;
  const quietBtn = "rounded-full border-white/20 text-cream hover:bg-white/5";

  const playing = state.phase === "play";
  const { stage, witnessed } = useCinematic(playing, DEAL_STEPS);
  const dealRank = playing ? (witnessed ? { shuffle: 0, bins: 1, card: 2 }[stage ?? "shuffle"] ?? 0 : 2) : -1;

  const deck = state.phase === "play" || state.phase === "done" ? buildObDeck(state) : [];
  const card = deck[Math.min(state.card, Math.max(deck.length - 1, 0))];
  const onCard = playing && dealRank >= 2 && card != null;
  const typed = useTypewriter(tx(card?.q) ?? "", onCard || state.phase === "done");

  const slots = obSlots(state.target);
  const starterTurn = state.claims.length % 2 === 0;
  const iAmStarter = state.starter_id === senderId;
  const myTurn = state.phase === "draft" && (starterTurn ? iAmStarter : !iAmStarter);
  const iWrote = senderId in state.writes;
  const iVetoed = senderId in state.vetoes;
  const myVeto = state.vetoes[senderId];
  const theirVeto = Object.entries(state.vetoes).find(([uid]) => uid !== senderId)?.[1];

  // "Right now" help snapshot (see lib/activityHelpNow).
  useEffect(() => {
    const current = deck[Math.min(state.card, Math.max(deck.length - 1, 0))];
    const iAnswerThis = current != null && current.by !== senderId;
    const snap =
      state.phase === "setup"
        ? { now: tx("Pick the night's length: 15 or 21 questions."), step: 0 }
        : state.phase === "draft"
          ? myTurn
            ? { now: tx("Your claim — tap a topic you want in the deck."), step: 1 }
            : { now: tx("{{partnerName}} is claiming a topic.", { partnerName }), step: 1 }
          : state.phase === "write"
            ? iWrote
              ? { now: tx("Waiting for {{partnerName}} to finish writing.", { partnerName }), step: 2 }
              : { now: tx("Write one question of your own — it buys you a veto."), step: 2 }
            : state.phase === "veto"
              ? iVetoed
                ? { now: tx("Waiting for {{partnerName}}'s veto.", { partnerName }), step: 2 }
                : { now: tx("Throw out one topic {{partnerName}} chose and pick its replacement.", { partnerName }), step: 2 }
              : state.phase === "done"
                ? { now: tx("That's the night. A new night deals questions you haven't seen."), step: 3 }
                : iAnswerThis
                  ? state.answered
                    ? { now: tx("{{partnerName}} is ruling your answer.", { partnerName }), step: 3 }
                    : { now: tx("This one's yours. Answer out loud, then tap That's my answer."), step: 3 }
                  : state.answered
                    ? { now: tx("Rule what you heard: Answered, Half of it, or Dodged it."), step: 3 }
                    : { now: tx("{{partnerName}} answers this one. Listen.", { partnerName }), step: 3 };
    setHelpNow("questions", snap);
  }, [state.phase, state.card, state.answered, deck, myTurn, iWrote, iVetoed, senderId, partnerName]);

  const claimTopic = (id: string) => {
    const t = obTopic(id);
    if (!t || !myTurn) return;
    emit(
      "claim",
      { topic: id, q: rollTopicQuestions(t, state.seen[id] ?? []) },
      { event_type: "claimed", payload: { text: `claimed ${t.name}` } },
    );
  };

  const confirmVeto = () => {
    if (!binPick || !swapPick) return;
    const t = obTopic(swapPick);
    if (!t) return;
    emit("veto", { binned: binPick, swap: swapPick, q: rollTopicQuestions(t, state.seen[swapPick] ?? []) });
    setBinPick(null);
    setSwapPick(null);
  };

  // ── Landing / setup ──
  if (state.phase === "setup") {
    return (
      <GameLanding
        gameId="questions"
        title={tx("Open Book")}
        promise={tx("No lists to scroll. You draft topics, each one deals three questions, and the night escalates from warm to close.")}
        minutes={tx("≈ 45–60 min")}
        beats={[
          tx("Take turns claiming topics. Each topic asks three questions: an opener, a specific, a costly one."),
          tx("You each write one question of your own. It replaces a card, and it buys you a veto of one topic {{partnerName}} chose.", { partnerName }),
          tx("One card at a time, out loud. You answer the cards {{partnerName}} chose; say “That's my answer” and they rule it: answered, half of it, or dodged. Pass twice a night. Everything survives to the recap.", { partnerName }),
        ]}
      >
        <div className="flex gap-3">
          {[15, 21].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => emit("choose_length", { target: n })}
              className="focus-ring flex flex-col items-center gap-0.5 rounded-2xl border border-white/15 px-6 py-3 transition hover:border-primary/50 hover:bg-white/[0.04]"
            >
              <span className="font-serif text-display text-cream">{n}</span>
              <span className="text-label text-muted-foreground">
                {n === 15 ? tx("{{nValue}} topics · ≈ 45 min", { nValue: n / 3 }) : tx("{{nValue}} topics · the long way round", { nValue: n / 3 })}
              </span>
            </button>
          ))}
        </div>
        <p className="text-label text-muted-foreground">{tx("Whoever picks the length drafts first.")}</p>
      </GameLanding>
    );
  }

  // ── Draft ──
  if (state.phase === "draft") {
    return (
      <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="lp-serif text-2xl leading-tight text-cream">
            {myTurn ? tx("Your topic") : tx("{{partnerName}} is choosing", { partnerName })}
          </p>
          <p className="text-label text-muted-foreground">
            {tx("{{count}} picks left between you. Each topic deals three questions.", { count: slots - state.claims.length })}
          </p>
        </div>
        <div className="grid flex-1 grid-cols-2 content-start gap-2.5">
          {OB_TOPICS.map((t) => {
            const claim = state.claims.find((c) => c.topic === t.id);
            const byMe = claim?.user === senderId;
            const taken = claim != null;
            return (
              <button
                key={t.id}
                type="button"
                disabled={!myTurn || taken}
                onClick={() => claimTopic(t.id)}
                className={[
                  "focus-ring flex flex-col gap-0.5 rounded-2xl border p-3 text-start transition",
                  byMe
                    ? "border-primary bg-primary/10"
                    : taken
                      ? "border-rose/50 bg-rose/5 opacity-80"
                      : "border-white/[0.10] bg-white/[0.03]",
                  myTurn && !taken ? "hover:-translate-y-0.5 hover:border-primary/50 cursor-pointer" : "",
                ].join(" ")}
              >
                <span className={["text-label", HEAT_STYLE[t.heat]].join(" ")}>{tx(t.heat)}</span>
                <span className="text-body text-cream leading-tight">{tx(t.name)}</span>
                <span className="text-label leading-snug text-muted-foreground">{tx(t.note)}</span>
                <span className="mt-0.5 text-label text-muted-foreground">
                  {byMe ? tx("yours") : taken ? tx("{{partnerName}}'s", { partnerName }) : tx("3 questions")}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Write ──
  if (state.phase === "write") {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-4 overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="lp-serif text-2xl leading-tight text-cream">{tx("One of your own")}</p>
          <p className="max-w-sm text-label text-muted-foreground">
            {tx("It replaces a card rather than adding one, and it buys you a veto of one of {{partnerName}}'s topics.", { partnerName })}
          </p>
        </div>
        {iWrote ? (
          <p className="text-body text-muted-foreground animate-pulse">{tx("sealed · waiting for {{partnerName}}'s question…", { partnerName })}</p>
        ) : (
          <>
            <textarea
              rows={3}
              maxLength={OB_WRITE_MAX}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={tx("Ask {{partnerName}} the thing you wouldn't put in a message…", { partnerName })}
              className="w-full max-w-md rounded-2xl border border-white/15 bg-secondary/60 p-4 text-body text-cream outline-none focus:border-primary/50"
            />
            <p className="text-label text-muted-foreground">{draftText.length}/{OB_WRITE_MAX}</p>
            <Button
              onClick={() => emit("write", { text: draftText })}
              disabled={draftText.trim().length < OB_WRITE_MIN}
              className={accentBtn}
              style={accentStyle}
            >
              {tx("Seal my question")}
            </Button>
          </>
        )}
      </div>
    );
  }

  // ── Veto ──
  if (state.phase === "veto") {
    const theirClaims = state.claims.filter((c) => c.user !== senderId);
    const takenIds = new Set([
      ...state.claims.map((c) => c.topic),
      ...Object.values(state.vetoes).map((v) => v.swap),
    ]);
    const options = OB_TOPICS.filter((t) => !takenIds.has(t.id));
    return (
      <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="lp-serif text-2xl leading-tight text-cream">
            {iVetoed ? tx("Veto sealed") : tx("Bin one of {{partnerName}}'s", { partnerName })}
          </p>
          <p className="max-w-sm text-label text-muted-foreground">
            {iVetoed
              ? tx("waiting for {{partnerName}}'s veto… one of yours goes the same way.", { partnerName })
              : tx("Writing a question bought you this. Choose what replaces it.")}
          </p>
        </div>
        {!iVetoed && (
          <>
            <div className="flex flex-wrap justify-center gap-2">
              {theirClaims.map((c) => {
                const t = obTopic(c.topic)!;
                const gone = Object.values(state.vetoes).some((v) => v.binned === c.topic);
                return (
                  <button
                    key={c.topic}
                    type="button"
                    disabled={gone}
                    onClick={() => setBinPick(c.topic)}
                    className={[
                      "focus-ring rounded-full border px-3 py-1.5 text-label transition",
                      binPick === c.topic
                        ? "border-destructive/60 text-destructive line-through"
                        : "border-white/15 text-cream hover:border-destructive/50",
                      gone ? "opacity-40" : "",
                    ].join(" ")}
                  >
                    {tx(t.name)}
                  </button>
                );
              })}
            </div>
            {binPick && (
              <>
                <p className="text-center text-label text-muted-foreground">{tx("replace it with")}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {options.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSwapPick(t.id)}
                      className={[
                        "focus-ring rounded-full border px-3 py-1.5 text-label transition",
                        swapPick === t.id ? "border-primary text-primary" : "border-white/15 text-cream hover:border-primary/50",
                      ].join(" ")}
                    >
                      {tx(t.name)} <span className={["ms-1", HEAT_STYLE[t.heat]].join(" ")}>· {tx(t.heat)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="flex justify-center">
              <Button onClick={confirmVeto} disabled={!binPick || !swapPick} className={accentBtn} style={accentStyle}>
                {tx("Deal the night")}
              </Button>
            </div>
          </>
        )}
      </div>
    );
  }

  // ── Done ──
  if (state.phase === "done") {
    // How each of you showed up: verdicts received on the cards you answered
    // (you answer the cards your date chose or wrote).
    const tally = (answeredByMe: boolean) => {
      const t = { answered: 0, half: 0, dodged: 0 };
      deck.forEach((c, i) => {
        const mineToAnswer = c.by !== senderId;
        if (mineToAnswer !== answeredByMe) return;
        const v = state.rulings[String(i)];
        if (v) t[v] += 1;
      });
      return t;
    };
    const myTally = tally(true);
    const theirTally = tally(false);
    const showTallies = Object.keys(state.rulings).length > 0;
    const comeBack = deck
      .map((c, i) => ({ c, i }))
      .filter(({ i }) => state.passes.includes(i) || state.rulings[String(i)] === "dodged");
    const tallyLine = (t: { answered: number; half: number; dodged: number }) =>
      tx("{{answered}} answered · {{half}} half · {{dodged}} dodged", { answered: t.answered, half: t.half, dodged: t.dodged });
    const VERDICT_CHIP: Record<string, [string, string]> = {
      answered: ["answered", "text-emerald-300"],
      half: [tx("half of it"), "text-amber-300"],
      dodged: ["dodged", "text-destructive"],
    };
    return (
      <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="lp-serif text-3xl leading-tight text-cream">{tx("The whole night")}</p>
          <p className="max-w-sm text-label text-muted-foreground">
            {comeBack.length ? tx("{{length}} of {{deck}} answered. The passed and dodged ones are worth coming back to.", { length: deck.length - state.passes.length, deck: deck.length }) : tx("{{length}} of {{deck}} answered. Nothing passed, nothing dodged.", { length: deck.length - state.passes.length, deck: deck.length })}
          </p>
        </div>
        {showTallies && (
          <div className="flex shrink-0 flex-col items-center gap-1 text-center">
            <p className="text-label font-semibold text-muted-foreground">
              {tx("How you showed up")}
            </p>
            <p className="text-label text-cream/85">
              <span className="text-primary">{tx("You")}</span> · {tallyLine(myTally)}
            </p>
            <p className="text-label text-cream/85">
              <span className="text-rose">{partnerName}</span> · {tallyLine(theirTally)}
            </p>
          </div>
        )}
        <div className="flex flex-1 flex-col gap-2">
          {deck.map((c, i) => {
            const passed = state.passes.includes(i);
            const verdict = state.rulings[String(i)];
            const chip = verdict ? VERDICT_CHIP[verdict] : null;
            const rx = Object.values(state.reacts[String(i)] ?? {});
            return (
              <div
                key={i}
                className={[
                  "rounded-2xl border p-3",
                  passed ? "border-dashed border-white/15 opacity-70" : "border-white/[0.08] bg-white/[0.02]",
                ].join(" ")}
              >
                <p className="text-body leading-relaxed text-cream/90">&ldquo;{tx(c.q)}&rdquo;</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-label text-muted-foreground">
                  <span className={c.by === senderId ? "text-primary" : "text-rose"}>
                    {c.written ? tx("written by {{value}}", { value: c.by === senderId ? tx("you") : partnerName }) : `${tx(c.topicName)} · ${c.by === senderId ? tx("yours") : tx("{{partnerName}}'s", { partnerName })}`}
                  </span>
                  {rx.map((e, j) => (
                    <span key={j} className="text-body">{e}</span>
                  ))}
                  {chip && <span className={chip[1]}>{chip[0]}</span>}
                  {passed && <span className="text-destructive">{tx("passed")}</span>}
                </p>
              </div>
            );
          })}
        </div>
        <div className="flex justify-center">
          <Button
            onClick={() =>
              emit("restart", {}, {
                event_type: "night",
                payload: { text: `${deck.length - state.passes.length} of ${deck.length} answered` },
              })
            }
            className={accentBtn}
            style={accentStyle}
          >
            {tx("New night")}
          </Button>
        </div>
      </div>
    );
  }

  // ── Play ──
  return (
    <div className={["dr-stageroom flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5 sm:p-6 animate-fade-in", "dr-stageroom--dim"].join(" ")}>
      <div className="dr-stageroom-shade" aria-hidden />

      <div className="relative flex shrink-0 flex-col items-center gap-1 text-center">
        <p className="text-label font-semibold text-muted-foreground">
          {tx("Card {{min}} of {{deck}}", { min: Math.min(state.card + 1, deck.length), deck: deck.length })}
        </p>
        <p className="lp-serif text-2xl leading-tight text-cream">
          {dealRank < 2 ? tx("Shuffling") : card?.heat === "Close" ? tx("Deeper in") : tx(card?.topicName)}
        </p>
      </div>

      {dealRank < 2 ? (
        <div className="relative flex flex-1 flex-col items-center justify-center gap-4">
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: 6 }).map((_, i) => (
              <span
                key={i}
                className="dr-tod-back relative h-14 w-10 animate-fade-in rounded-lg"
                style={{ position: "relative", animationDelay: `${i * 110}ms` }}
              />
            ))}
          </div>
          {dealRank >= 1 && (
            <div className="flex flex-col items-center gap-1 text-label text-muted-foreground animate-fade-in">
              {theirVeto && (
                <p>
                  {txRich("{{partnerName}} binned <s>{{name}}</s> from your side.", { partnerName, s: (c) => <span className="text-rose">{c}</span>, name: tx(obTopic(theirVeto.binned)?.name) })}
                </p>
              )}
              {myVeto && (
                <p>
                  {txRich("You binned <s>{{name}}</s> from theirs.", { s: (c) => <span className="text-primary">{c}</span>, name: tx(obTopic(myVeto.binned)?.name) })}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        card && (
          <div className="relative flex flex-1 flex-col items-center justify-center gap-4">
            <div className="dr-beam" aria-hidden />
            <blockquote
              key={state.card}
              className={["dr-plaque w-full max-w-md text-start", typed.complete ? "dr-plaque--settled" : ""].join(" ")}
              style={card.written ? { borderColor: "color-mix(in srgb, var(--room-accent) 70%, transparent)" } : undefined}
            >
              <span className="dr-plaque-glyph" aria-hidden>{card.written ? "✍" : "?"}</span>
              <p className="flex items-center gap-2 text-label font-semibold" style={{ color: "var(--room-accent)" }}>
                {card.written
                  ? tx("written by {{value}}", { value: card.by === senderId ? tx("you") : partnerName })
                  : `${tx(card.topicName)} · ${tx(card.heat)} · ${card.by === senderId ? tx("yours") : tx("{{partnerName}}'s", { partnerName })}`}
              </p>
              <p aria-live="polite" className="mt-2 lp-serif text-2xl leading-snug text-cream">
                {typed.shown}
                {!typed.complete && <span className="dr-caret" aria-hidden />}
              </p>
            </blockquote>

            <div className="flex gap-2">
              {OB_REACTIONS.map((r) => {
                const mineNow = state.reacts[String(state.card)]?.[senderId] === r;
                return (
                  <button
                    key={r}
                    type="button"
                    aria-label={tx("React {{rValue}}", { rValue: r })}
                    onClick={() => emit("react", { index: state.card, emoji: r })}
                    className={[
                      "focus-ring flex h-10 w-10 items-center justify-center rounded-full border text-title transition hover:-translate-y-0.5",
                      mineNow ? "border-primary bg-primary/15 scale-110" : "border-white/15",
                    ].join(" ")}
                  >
                    {r}
                  </button>
                );
              })}
            </div>

            {obCapped && (
              <TryCurtain line={tx("Three cards were the taste. The full drafted night lives in a date room.")} />
            )}
            {!obCapped && typed.complete &&
              (card.by !== senderId ? (
                // The card is theirs — I answer it.
                !state.answered ? (
                  <div className="flex flex-col items-center gap-2 animate-fade-in">
                    <p className="text-label text-muted-foreground">{tx("This one's for you. Out loud.")}</p>
                    <div className="flex gap-2">
                      <Button
                        onClick={() => emit("my_answer", { index: state.card })}
                        className={accentBtn}
                        style={accentStyle}
                      >
                        {tx("That's my answer")}
                      </Button>
                      <Button
                        onClick={() => emit("pass", { index: state.card })}
                        disabled={state.passes.length >= OB_PASSES}
                        variant="outline"
                        className={quietBtn}
                      >
                        {tx("Pass ({{OB_PASSES}} left)", { OB_PASSES: OB_PASSES - state.passes.length })}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-body text-muted-foreground animate-pulse">
                    {tx("{{partnerName}} heard you. They're ruling it…", { partnerName })}
                  </p>
                )
              ) : // The card is mine — they answer, then I rule it.
              !state.answered ? (
                <p className="text-body text-muted-foreground animate-fade-in">
                  {tx("{{partnerName}} answers this one. Listen.", { partnerName })}
                </p>
              ) : (
                <div className="flex flex-col items-center gap-2 animate-fade-in">
                  <p className="text-label text-muted-foreground">{tx("Did they? Your ruling is noticing, not scoring.")}</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      onClick={() =>
                        emit("rule", { index: state.card, verdict: "answered" }, {
                          event_type: "ruled",
                          payload: { text: `answered · ${card.written ? "a written question" : card.topicName}` },
                        })
                      }
                      className="rounded-full border border-emerald-400/60 bg-emerald-400/10 text-emerald-300 hover:bg-emerald-400/20"
                      variant="outline"
                    >
                      {tx("Answered")}
                    </Button>
                    <Button
                      onClick={() =>
                        emit("rule", { index: state.card, verdict: "half" }, {
                          event_type: "ruled",
                          payload: { text: `half of it · ${card.written ? "a written question" : card.topicName}` },
                        })
                      }
                      className="rounded-full border border-amber-300/50 bg-amber-300/10 text-amber-300 hover:bg-amber-300/20"
                      variant="outline"
                    >
                      {tx("Half of it")}
                    </Button>
                    <Button
                      onClick={() =>
                        emit("rule", { index: state.card, verdict: "dodged" }, {
                          event_type: "ruled",
                          payload: { text: `dodged · ${card.written ? "a written question" : card.topicName}` },
                        })
                      }
                      className="rounded-full border border-destructive/60 bg-destructive/10 text-destructive hover:bg-destructive/20"
                      variant="outline"
                    >
                      {tx("Dodged it")}
                    </Button>
                  </div>
                </div>
              ))}

            <ol className="flex flex-wrap justify-center gap-1" aria-hidden>
              {deck.map((c, i) => (
                <li
                  key={i}
                  className={[
                    "rounded-full",
                    c.written ? "h-2 w-2.5" : "h-1 w-2.5",
                    i === state.card
                      ? "bg-[var(--room-accent)]"
                      : state.passes.includes(i)
                        ? "bg-destructive/70"
                        : i < state.card
                          ? "bg-white/40"
                          : "bg-white/10",
                  ].join(" ")}
                />
              ))}
            </ol>
          </div>
        )
      )}
    </div>
  );
}
