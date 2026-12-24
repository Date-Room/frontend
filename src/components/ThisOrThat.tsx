import { tx, useLang } from "@/i18n/tx";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReducedActivity } from "@/lib/activities/useReducedActivity";
import {
  TOT_CLOCK_SECONDS,
  TOT_ROUNDS_PER_RUN,
  initialTotState,
  reduceTot,
  totFromJson,
  totRunDone,
  totSetForRun,
  type TotSide,
} from "@/lib/activities/thisOrThat";
import { setHelpNow } from "@/lib/activityHelpNow";
import { useCinematic, type CinematicStep } from "@/lib/stagecraft/cinematic";
import { GameChoiceCard, type ChoiceBadge } from "@/lib/stagecraft/GameChoiceCard";
import { GameStage } from "@/lib/stagecraft/GameStage";
import { GameStageHeader } from "@/lib/stagecraft/GameStageHeader";
import { Scoreboard } from "@/lib/stagecraft/Scoreboard";
import { StagePrompt } from "@/lib/stagecraft/StagePrompt";
import { usePartnerName } from "@/lib/stagecraft/usePartnerName";
import { TRY_CAPS, useTryRoom } from "@/lib/tryDemo";
import { TryCurtain } from "@/components/TryCurtain";

/**
 * This or That — the run. Two halves own the room; a 7s clock pressures the
 * pick (expiring costs nothing, the hesitation is the insight); you call
 * their side before the reveal; the halves tug on the verdict — same side
 * and both tags land on one swelling half, split and they pull apart.
 */

const REVEAL_STEPS: CinematicStep[] = [
  { id: "dim", at: 0 },
  { id: "theirs", at: 900 },
  { id: "verdict", at: 2100 },
];

export function ThisOrThat() {
  useLang();
  const { state, emit, senderId } = useReducedActivity(
    "this_or_that",
    initialTotState,
    totFromJson,
    reduceTot,
  );
  const partnerName = usePartnerName();
  const tryRoom = useTryRoom();

  const set = totSetForRun(state.run);
  const roundIndex = Math.min(state.round, TOT_ROUNDS_PER_RUN - 1);
  const pair = set[roundIndex];
  const board = totRunDone(state);

  const myPick = state.picks[senderId];
  const myPrediction = state.predictions[senderId];
  const otherPickEntry = Object.entries(state.picks).find(([uid]) => uid !== senderId);
  const theirPick = otherPickEntry?.[1];
  const revealing = !board && state.phase === "revealing";

  const { stage, witnessed } = useCinematic(revealing, REVEAL_STEPS);
  const revealRank = revealing ? (witnessed ? { dim: 0, theirs: 1, verdict: 2 }[stage ?? "dim"] ?? 0 : 2) : -1;
  const theirsLit = revealRank >= 1;
  const settled = revealRank >= 2;

  const myReads = state.reads[senderId] ?? 0;
  const theirReads = Object.entries(state.reads).reduce((n, [k, v]) => (k === senderId ? n : n + v), 0);
  const roundsDone = state.log.length + (revealing ? 1 : 0);

  // "Right now" help snapshot (see lib/activityHelpNow).
  useEffect(() => {
    const snap = board
      ? { now: tx("See how you lined up, then tap Run a new set."), step: 3 }
      : revealing
        ? { now: tx("Watch which side lights up, then tap Next pair."), step: 2 }
        : myPick == null
          ? { now: tx("Tap the side YOU want — the 7 seconds are ticking."), step: 0 }
          : myPrediction == null
            ? { now: tx("Your pick is locked. Now tap the side you think {{partnerName}} chose.", { partnerName }), step: 1 }
            : { now: tx("Locked. Waiting for {{partnerName}}…", { partnerName }), step: 1 };
    setHelpNow("this_or_that", snap);
  }, [board, revealing, myPick, myPrediction, partnerName]);

  // The 7s clock: purely local, purely cosmetic — expiring costs nothing.
  const [clock, setClock] = useState(TOT_CLOCK_SECONDS);
  const startedAt = useRef(Date.now());
  useEffect(() => {
    if (board || revealing || myPick != null) return;
    startedAt.current = Date.now();
    setClock(TOT_CLOCK_SECONDS);
    const id = window.setInterval(() => setClock((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.round, state.run, board, myPick != null]);

  const sameSide = revealing && myPick != null && myPick === theirPick;
  const iReadThem = revealing && myPrediction != null && myPrediction === theirPick;
  const theyReadMe =
    revealing && otherPickEntry != null && state.predictions[otherPickEntry[0]] === myPick;

  const accentBtn = "rounded-full text-primary-foreground transition hover:opacity-90 disabled:opacity-50";
  const accentStyle = { backgroundColor: "var(--room-accent)" } as const;

  const scoreboard = (
    <Scoreboard
      label={tx("Reads")}
      entries={[
        { name: tx("You"), value: myReads, accent: true },
        { name: partnerName, value: theirReads },
      ]}
    />
  );

  if (board) {
    const players = Object.keys(state.reads);
    const longestFor = (uid: string) => {
      let best = { ms: -1, i: 0 };
      state.log.forEach((r, i) => {
        const v = r.ms[uid] ?? -1;
        if (v > best.ms) best = { ms: v, i };
      });
      return best;
    };
    const mySlow = longestFor(senderId);
    const theirUid = players.find((p) => p !== senderId) ?? otherPickEntry?.[0];
    const theirSlow = theirUid ? longestFor(theirUid) : null;
    return (
      <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="font-serif text-display text-cream">{tx("How you two line up")}</p>
          <p className="max-w-sm text-label text-muted-foreground">
            {state.same_count >= 4
              ? tx("You want almost the same life. Check the one you didn't.")
              : state.same_count <= 1
                ? tx("You disagree on nearly everything and you're still here.")
                : tx("Same side {{same_count}} of {{TOT_ROUNDS_PER_RUN}}. The splits are the interesting part.", { same_count: state.same_count, TOT_ROUNDS_PER_RUN })}
          </p>
        </div>
        {scoreboard}
        <div className="flex flex-1 flex-col gap-2">
          {state.log.map((r, i) => {
            const p = set[i];
            const mine = r.picks[senderId];
            const theirs = Object.entries(r.picks).find(([uid]) => uid !== senderId)?.[1];
            const same = mine != null && mine === theirs;
            const sideLabel = (s: TotSide | undefined) => (s === "a" ? p.a : s === "b" ? p.b : null);
            return (
              <div
                key={i}
                className={[
                  "rounded-2xl border p-3",
                  same ? "border-emerald-400/40 bg-emerald-400/5" : "border-white/[0.10] bg-white/[0.03]",
                ].join(" ")}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex-1 text-body text-cream/90">
                    {tx(p.a.label)} <span className="text-label text-muted-foreground">{tx("or")}</span> {tx(p.b.label)}
                  </span>
                  <span className="rounded-full border border-primary/50 px-2 py-0.5 text-label text-primary">
                    {tx("You · {{emoji}}", { emoji: sideLabel(mine)?.emoji })}
                  </span>
                  <span className="rounded-full border border-rose/50 px-2 py-0.5 text-label text-rose">
                    {partnerName} · {sideLabel(theirs)?.emoji}
                  </span>
                </div>
                {!same && <p className="mt-1.5 text-label text-muted-foreground">{tx(p.split)}</p>}
              </div>
            );
          })}
        </div>
        <div className="flex flex-col items-center gap-1 text-center text-label text-muted-foreground">
          {mySlow.ms > 800 && (
            <p>
              {tx("You hesitated longest on {{label}} or {{label2}} · {{toFixed}}s. The pause said something.", { label: tx(set[mySlow.i].a.label), label2: tx(set[mySlow.i].b.label), toFixed: (mySlow.ms / 1000).toFixed(1) })}
            </p>
          )}
          {theirSlow && theirSlow.ms > 800 && (
            <p>
              {tx("{{partnerName}} paused longest on {{label}} or {{label2}} · {{toFixed}}s.", { partnerName, label: tx(set[theirSlow.i].a.label), label2: tx(set[theirSlow.i].b.label), toFixed: (theirSlow.ms / 1000).toFixed(1) })}
            </p>
          )}
        </div>
        <div className="flex justify-center">
          {tryRoom ? (
            <TryCurtain line={tx("A date room deals a fresh set of five, and the sets keep coming.")} />
          ) : (
            <Button onClick={() => emit("new_run")} className={accentBtn} style={accentStyle}>
              {tx("Run a new set")}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const title = revealing
    ? settled
      ? sameSide ? tx("Same side") : "Split"
      : theirsLit
        ? tx("{{partnerName}}'s side", { partnerName })
        : tx("Both locked")
    : myPick == null
      ? tx("Pick fast")
      : myPrediction == null
        ? tx("Now call {{partnerName}}'s", { partnerName })
        : tx("Locked in");

  const status = revealing
    ? settled
      ? `${sameSide ? pair.together : pair.split}${iReadThem ? tx(" And you read them right.") : tx(" You had {{partnerName}} on the other side.", { partnerName })}`
      : theirsLit
        ? tx("Watch which one lights.")
        : tx("Neither of you can change it now.")
    : myPick == null
      ? tx("Don't think it through. The clock is the point.")
      : myPrediction == null
        ? tx("Before you see it — which side did {{partnerName}} take?", { partnerName })
        : tx("waiting for {{partnerName}}…", { partnerName });

  const tap = (side: TotSide) => {
    if (revealing) return;
    if (myPick == null) {
      emit("pick", { round: state.round, side, ms: Date.now() - startedAt.current });
    } else if (myPrediction == null) {
      emit(
        "predict",
        { round: state.round, side },
        { event_type: "called", payload: { text: `${pair.a.label} or ${pair.b.label}` } },
      );
    }
  };

  const half = (side: TotSide) => {
    const opt = side === "a" ? pair.a : pair.b;
    const isMine = myPick === side;
    const isMyCall = myPrediction === side;
    const isTheirs = revealing && theirsLit && theirPick === side;
    const litSame = settled && sameSide && isMine;
    const fadedOut = revealing && theirsLit && !isMine && !isTheirs;
    const clickable = !revealing && (myPick == null || myPrediction == null);

    let cardState: Parameters<typeof GameChoiceCard>[0]["state"] = "default";
    if (litSame || (isMine && isTheirs)) cardState = "swell";
    else if (isTheirs) cardState = "theirs";
    else if (isMine) cardState = "mine";
    else if (fadedOut) cardState = "faded";
    if (settled && !sameSide && (isMine || isTheirs)) {
      cardState = side === "a" ? "tug-l" : "tug-r";
    }

    const badges: ChoiceBadge[] = [];
    if (isMine) badges.push({ text: "you", tone: "you" });
    if (isMyCall && !revealing) badges.push({ text: tx("your call"), tone: "call" });
    if (isTheirs) badges.push({ text: partnerName, tone: "partner" });

    return (
      <GameChoiceCard
        key={`${state.run}-${state.round}-${side}`}
        label={tx(opt.label)}
        emoji={opt.emoji}
        tone={state.round * 2 + (side === "a" ? 0 : 1)}
        disabled={!clickable}
        onClick={() => tap(side)}
        state={cardState}
        badges={badges}
      />
    );
  };

  return (
    <GameStage gameId="this_or_that" dimmed={revealing && witnessed && !settled}>
      <GameStageHeader
        kicker={tx("Round {{min}} of {{TOT_ROUNDS_PER_RUN}} · {{tier}}", { min: Math.min(roundsDone + (revealing ? 0 : 1), TOT_ROUNDS_PER_RUN), TOT_ROUNDS_PER_RUN, tier: tx(pair.tier) })}
        title={title}
        status={status}
        titleKey={`${state.run}-${state.round}-${title}`}
        statusKey={`${state.run}-${state.round}-${status}`}
      />

      {!revealing && myPick != null && myPrediction == null && (
        <StagePrompt
          id={`tot-call-${state.run}-${state.round}`}
          lead={tx("✓ Your pick is locked")}
          text={tx("Now tap the side you think {{partnerName}} took.", { partnerName })}
        />
      )}

      <div
        key={`${state.run}-${state.round}-pair`}
        className="dr-tot-pair relative flex flex-1 items-center justify-center gap-2 animate-fade-in"
      >
        {half("a")}
        <span className="dr-versus-or">{tx("or")}</span>
        {half("b")}
      </div>

      <div className="relative flex min-h-[4.5rem] flex-col items-center justify-center gap-2">
        {!revealing && myPick == null && (
          <div
            className={["dr-ring", clock <= 3 ? "dr-ring--urgent" : ""].join(" ")}
            style={{ ["--p" as string]: clock / TOT_CLOCK_SECONDS }}
          >
            <span className="tabular-nums">{clock}</span>
          </div>
        )}
        {settled && (
          <div className="flex flex-col items-center gap-2 animate-fade-in">
            <p className={["text-label", theyReadMe ? "text-rose" : "text-muted-foreground"].join(" ")}>
              {theyReadMe ? tx("👀 {{partnerName}} read you too.", { partnerName }) : tx("{{partnerName}} thought you'd go the other way.", { partnerName })}
            </p>
            {scoreboard}
            <Button
              onClick={() =>
                emit(
                  "next_round",
                  { round: state.round },
                  {
                    event_type: "pair",
                    payload: {
                      text: `${pair.a.label} or ${pair.b.label} · ${sameSide ? "same side" : "split"}${iReadThem ? " · read them right" : ""}`,
                    },
                  },
                )
              }
              className={accentBtn}
              style={accentStyle}
            >
              {state.round + 1 >= TOT_ROUNDS_PER_RUN ? tx("See how you line up") : tx("Next pair")}
            </Button>
          </div>
        )}
      </div>
    </GameStage>
  );
}
