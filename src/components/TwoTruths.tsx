import { tx, useLang } from "@/i18n/tx";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useReducedActivity } from "@/lib/activities/useReducedActivity";
import {
  TWO_TRUTHS_SPARKS,
  initialTwoTruthsState,
  reduceTwoTruths,
  twoTruthsFromJson,
} from "@/lib/activities/twoTruths";
import { setHelpNow } from "@/lib/activityHelpNow";
import { useCinematic, type CinematicStep } from "@/lib/stagecraft/cinematic";
import { Scoreboard } from "@/lib/stagecraft/Scoreboard";
import { StagePrompt } from "@/lib/stagecraft/StagePrompt";
import { GameStage } from "@/lib/stagecraft/GameStage";
import { usePartnerName } from "@/lib/stagecraft/usePartnerName";
import { TRY_CAPS, useTryRoom } from "@/lib/tryDemo";
import { TryCurtain } from "@/components/TryCurtain";

/**
 * 2 Truths and a Lie — press and stakes. Statements deal in one at a time;
 * the guesser may press exactly one (the storyteller elaborates out loud),
 * stakes the call (1 safe / 2 confident, wrong hands 2 to the liar), and the
 * unmasking seals the truths green one at a time before the lie flips.
 */

/** Cards land one at a time so you read their face between landings. */
const DEAL_STEPS: CinematicStep[] = [
  { id: "one", at: 300 },
  { id: "two", at: 1400 },
  { id: "three", at: 2500 },
  { id: "ready", at: 3300 },
];
const DEAL_RANK: Record<string, number> = { one: 1, two: 2, three: 3, ready: 4 };

/** The unmasking: call pins, truths seal green beat by beat, the lie flips. */
const UNMASK_STEPS: CinematicStep[] = [
  { id: "pin", at: 0 },
  { id: "seal1", at: 1100 },
  { id: "seal2", at: 2200 },
  { id: "flip", at: 3300 },
  { id: "settle", at: 4200 },
];
const UNMASK_RANK: Record<string, number> = { pin: 0, seal1: 1, seal2: 2, flip: 3, settle: 4 };

export function TwoTruths() {
  useLang();
  const { state, emit, senderId } = useReducedActivity(
    "2_truths",
    initialTwoTruthsState,
    twoTruthsFromJson,
    reduceTwoTruths,
  );
  const partnerName = usePartnerName();
  const tryRoom = useTryRoom();

  const [drafts, setDrafts] = useState(["", "", ""]);
  const [lie, setLie] = useState<number | null>(null);
  const [suspect, setSuspect] = useState<number | null>(null);
  const [stake, setStake] = useState<1 | 2>(1);
  const [skippedPress, setSkippedPress] = useState(false);
  const [pressPick, setPressPick] = useState<number | null>(null);

  const round = state.round;
  const isStoryteller = round?.storyteller_id === senderId;

  // "Right now" help snapshot (see lib/activityHelpNow).
  useEffect(() => {
    const phase = round?.phase ?? null;
    const snap =
      phase == null
        ? { now: tx("Start a round — one of you writes, the other reads."), step: 0 }
        : phase === "composing"
          ? isStoryteller
            ? { now: tx("Write two truths and one lie. Mark the lie, then seal them."), step: 0 }
            : { now: tx("{{partnerName}} is writing. Get your poker face ready.", { partnerName }), step: 1 }
          : phase === "guessing"
            ? isStoryteller
              ? round?.pressed != null
                ? { now: tx("You've been pressed — say more about that one, out loud."), step: 2 }
                : { now: tx("{{partnerName}} is reading you. Give nothing away.", { partnerName }), step: 2 }
              : round?.pressed == null && !skippedPress
                ? { now: tx("Your one press: tap a statement and {{partnerName}} must say more. Or skip to the call.", { partnerName }), step: 2 }
                : { now: tx("Choose your bet (1 safe, 2 bold), then tap the statement you think is the lie."), step: 3 }
            : { now: tx("The truths seal green, then the lie flips over."), step: 4 };
    setHelpNow("2_truths", snap);
  }, [round?.phase, round?.pressed, isStoryteller, skippedPress, partnerName]);
  const myScore = state.scores[senderId] ?? 0;
  const theirScore = Object.entries(state.scores).reduce((n, [k, v]) => (k === senderId ? n : n + v), 0);

  const scoreboard = (
    <Scoreboard
      label={tx("Points")}
      entries={[
        { name: tx("You"), value: myScore, accent: true },
        { name: partnerName, value: theirScore },
      ]}
    />
  );

  const accentBtn = "rounded-full text-primary-foreground transition hover:opacity-90 disabled:opacity-50";
  const accentStyle = { backgroundColor: "var(--room-accent)" } as const;
  const quietBtn = "rounded-full border-white/20 text-cream hover:bg-white/5";

  const guessing = round?.phase === "guessing";
  const revealing = round?.phase === "revealing";

  // Deal-in for the guesser; unmask for both. Witnessed-live rules apply.
  const deal = useCinematic(Boolean(guessing && !isStoryteller), DEAL_STEPS);
  const dealtRank = guessing && !isStoryteller ? (deal.witnessed ? DEAL_RANK[deal.stage ?? ""] ?? 0 : 4) : 4;
  const unmask = useCinematic(Boolean(revealing), UNMASK_STEPS);
  const unmaskRank = revealing ? (unmask.witnessed ? UNMASK_RANK[unmask.stage ?? "pin"] ?? 0 : 4) : -1;
  const settled = unmaskRank >= 4;

  // No round — anyone can claim the storyteller seat.
  if (!round) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 p-6 text-center animate-fade-in">
        <p className="lp-serif text-3xl leading-tight text-cream">{tx("Two truths and a lie")}</p>
        <p className="max-w-xs text-body leading-relaxed text-muted-foreground">
          {tx("One of you tells three things, two true and one made up. The other presses, stakes, and calls the lie.")}
        </p>
        {scoreboard}
        <Button
          onClick={() => {
            setDrafts(["", "", ""]);
            setLie(null);
            setSuspect(null);
            setStake(1);
            setSkippedPress(false);
            setPressPick(null);
            emit("claim_turn");
          }}
          className={accentBtn}
          style={accentStyle}
        >
          {tx("I'll go first")}
        </Button>
      </div>
    );
  }

  // Composing.
  if (round.phase === "composing") {
    if (!isStoryteller) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center animate-fade-in">
          <p className="text-title font-medium text-cream">{tx("{{partnerName}} is writing their three…", { partnerName })}</p>
          <p className="text-label text-muted-foreground">{tx("Two are true. One is about to be invented.")}</p>
          {scoreboard}
        </div>
      );
    }
    const canSubmit = drafts.every((d) => d.trim().length > 2) && lie !== null;
    return (
      <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto p-5 sm:p-6">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="lp-serif text-2xl leading-tight text-cream">{tx("Write three")}</p>
          <p className="text-label text-muted-foreground">
            {tx("Two true, one made up. Mark the lie — {{partnerName}} never sees the mark.", { partnerName })}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {drafts.map((d, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setLie(i)}
                aria-pressed={lie === i}
                aria-label={tx("Mark statement {{iValue}} as the lie", { iValue: i + 1 })}
                className={`focus-ring h-8 w-8 shrink-0 rounded-full border text-label uppercase transition ${
                  lie === i
                    ? "border-primary bg-fill text-primary-foreground shadow-[0_0_0_4px_hsl(var(--primary)/0.18)]"
                    : "border-muted-foreground/40 text-muted-foreground hover:border-primary/50"
                }`}
              >
                {tx("lie")}
              </button>
              <Input
                value={d}
                onChange={(e) => setDrafts((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={tx(TWO_TRUTHS_SPARKS[(state.rounds_played * 3 + i) % TWO_TRUTHS_SPARKS.length])}
                className="bg-secondary/60 border-white/10 focus-visible:border-primary/40"
              />
            </div>
          ))}
        </div>
        <p className="text-center text-label text-muted-foreground">
          {tx("Stuck? The hints are sparks — the best lie sits right next to a strange truth.")}
        </p>
        <Button
          onClick={() => {
            if (lie === null) return;
            const trimmed = drafts.map((x) => x.trim());
            emit(
              "submit_statements",
              { statements: trimmed, lie_index: lie },
              { event_type: "submitted", payload: { text: trimmed.join("  ·  ") } },
            );
          }}
          disabled={!canSubmit}
          className={accentBtn}
          style={accentStyle}
        >
          {tx("Seal them")}
        </Button>
      </div>
    );
  }

  const statements = round.statements ?? [];
  const lieIndex = round.lie_index ?? 0;
  const truthOrder = [0, 1, 2].filter((i) => i !== lieIndex);
  const sealedRank = (i: number) => (i === truthOrder[0] ? 1 : 2);
  const lieFlipped = revealing && (unmaskRank >= 3);
  const callPinned = revealing && unmaskRank >= 0;
  const rightCall = revealing && round.guess === lieIndex;

  const title = revealing
    ? settled
      ? rightCall
        ? isStoryteller ? tx("{{partnerName}} read you", { partnerName }) : tx("You called it")
        : isStoryteller ? tx("Your lie walked free") : tx("{{partnerName}} fooled you", { partnerName })
      : unmaskRank >= 3
        ? tx("The lie turns over")
        : tx("The truths seal first")
    : isStoryteller
      ? round.pressed != null
        ? tx("You've been pressed")
        : tx("{{partnerName}} is reading you", { partnerName })
      : round.pressed == null && !skippedPress
        ? tx("Press one")
        : tx("Call the lie");

  const status = revealing
    ? settled
      ? rightCall
        ? tx("{{stake}} points to {{partnerName}}. Ask about the lie — there's usually a story under it.", { count: (round.stake ?? 1), stake: round.stake ?? 1, partnerName: isStoryteller ? partnerName : tx("you") })
        : tx("That one was true. {{stake}} points to {{value}}. Ask about the lie anyway.", { count: (round.stake ?? 1), stake: round.stake ?? 1, value: isStoryteller ? tx("you") : partnerName })
      : tx("One of these was never true.")
    : isStoryteller
      ? round.pressed != null
        ? tx("Say more about it. Out loud. Sell it.")
        : tx("Watch them hover. Give nothing away.")
      : round.pressed == null && !skippedPress
        ? tx("Make them elaborate on one statement, out loud. You only get one press.")
        : tx("Pick your stake, then accuse the one {{partnerName}} made up.", { partnerName });

  const commitAccuse = () => {
    if (suspect == null) return;
    const right = suspect === lieIndex;
    emit(
      "guess",
      { guess: suspect, stake },
      {
        event_type: "called",
        payload: {
          text: `${right ? "caught the lie" : "fooled"} · ${stake} point${stake > 1 ? "s" : ""} ${right ? "won" : `to ${partnerName}`}`,
        },
      },
    );
    setSuspect(null);
  };

  return (
    <GameStage gameId="2_truths" dimmed={revealing && unmask.witnessed && !settled}>
      <div className="relative flex shrink-0 flex-col items-center gap-1 text-center">
        <p key={title} className="lp-serif text-2xl leading-tight text-cream animate-fade-in">{title}</p>
        <p key={status} aria-live="polite" className="min-h-[1rem] max-w-sm text-label text-muted-foreground animate-fade-in">
          {status}
        </p>
      </div>

      {guessing && !isStoryteller && dealtRank >= 4 && round.pressed == null && !skippedPress && (
        <StagePrompt
          id={`tt-press-${state.rounds_played}`}
          lead={tx("Your one press")}
          text={tx("Tap a card to press it: {{partnerName}} has to say more about it, out loud. Then you call the lie.", { partnerName })}
        />
      )}
      {guessing && !isStoryteller && (round.pressed != null || skippedPress) && (
        <StagePrompt
          id={`tt-call-${state.rounds_played}`}
          lead={round.pressed != null ? tx("✓ Press spent") : tx("Press skipped")}
          text={tx("Pick your stake below, then tap the statement you think is the lie.")}
        />
      )}

      <div className="relative flex flex-1 flex-col justify-center gap-3">
        {statements.map((text, i) => {
          const dealtIn = isStoryteller || revealing || DEAL_RANK.one <= 0 || dealtRank >= Math.min(i + 1, 3);
          const isLie = i === lieIndex;
          const sealedTrue = revealing && !isLie && unmaskRank >= sealedRank(i);
          const flipped = lieFlipped && isLie;
          const isCalled = round.guess === i;
          const isPressed = round.pressed === i;
          const isSuspect = suspect === i && !revealing;
          const isPressPick = pressPick === i && !revealing;
          const canTap = !isStoryteller && guessing;
          return (
            <button
              key={i}
              type="button"
              disabled={isStoryteller || !guessing}
              onClick={() => {
                if (!canTap) return;
                if (round.pressed == null && !skippedPress) setPressPick(i);
                else setSuspect(i);
              }}
              className={[
                "dr-ttcard focus-ring relative rounded-2xl border p-4 text-start transition-all duration-300",
                flipped
                  ? "dr-ttcard--flip border-destructive/60 bg-destructive/10"
                  : sealedTrue
                    ? "dr-ttcard--sealed border-emerald-400/60 bg-emerald-400/10"
                    : isSuspect || isPressPick
                      ? "dr-lockin border-primary bg-primary/10"
                      : callPinned && isCalled && !settled
                        ? "border-primary bg-primary/10"
                        : "border-white/[0.10] bg-white/[0.03]",
                !dealtIn ? "opacity-0 translate-y-3" : "opacity-100",
                canTap && guessing ? "hover:-translate-y-0.5 hover:border-primary/50 cursor-pointer" : "",
              ].join(" ")}
            >
              <span className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-body text-cream/80">
                  {i + 1}
                </span>
                <span className="flex-1 text-body leading-relaxed text-cream">{text}</span>
              </span>
              <span className="absolute -bottom-2.5 end-3 flex gap-1.5">
                {isPressed && (
                  <span className="rounded-full border border-rose/60 bg-background px-2 py-0.5 text-label text-rose">{tx("Pressed")}</span>
                )}
                {(isCalled && (revealing || settled)) && (
                  <span className="rounded-full border border-primary/60 bg-background px-2 py-0.5 text-label text-primary">{tx("The call")}</span>
                )}
                {sealedTrue && (
                  <span className="rounded-full border border-emerald-400/60 bg-background px-2 py-0.5 text-label text-emerald-300">{tx("True")}</span>
                )}
                {flipped && (
                  <span className="rounded-full border border-destructive/60 bg-background px-2 py-0.5 text-label text-destructive">{tx("The lie")}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative flex min-h-[5.5rem] flex-col items-center justify-center gap-3">
        {guessing && !isStoryteller && round.pressed == null && !skippedPress && dealtRank >= 4 && (
          <div className="flex flex-col items-center gap-2 animate-fade-in">
            {pressPick != null ? (
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    emit("press", { index: pressPick });
                    setPressPick(null);
                  }}
                  className={accentBtn}
                  style={accentStyle}
                >
                  {tx("Press this one")}
                </Button>
                <Button onClick={() => setPressPick(null)} variant="outline" className={quietBtn}>
                  {tx("Not that one")}
                </Button>
              </div>
            ) : (
              <Button onClick={() => setSkippedPress(true)} variant="outline" className={quietBtn}>
                {tx("Skip the press — straight to the call")}
              </Button>
            )}
          </div>
        )}

        {guessing && !isStoryteller && (round.pressed != null || skippedPress) && (
          <div className="flex flex-col items-center gap-2 animate-fade-in">
            <div className="flex gap-2">
              {[1, 2].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setStake(n as 1 | 2)}
                  className={[
                    "focus-ring rounded-2xl border px-4 py-2 text-start transition",
                    stake === n ? "border-primary bg-primary/10" : "border-white/15",
                  ].join(" ")}
                >
                  <span className="block text-title text-cream">{n === 1 ? tx("1 · Play it safe") : tx("2 · I've got them")}</span>
                  <span className="block text-label text-muted-foreground">
                    {n === 1 ? tx("One point either way.") : tx("Wrong, and {{partnerName}} takes two.", { partnerName })}
                  </span>
                </button>
              ))}
            </div>
            {suspect != null && (
              <Button onClick={commitAccuse} className={accentBtn + " animate-fade-in"} style={accentStyle}>
                {tx("Accuse · {{count}} points", { count: stake })}
              </Button>
            )}
          </div>
        )}

        {guessing && isStoryteller && (
          <p className="text-body text-muted-foreground animate-pulse">
            {round.pressed != null ? tx("elaborate, then hold your nerve…") : tx("waiting on {{partnerName}}'s call…", { partnerName })}
          </p>
        )}

        {settled && (
          <div className="flex flex-col items-center gap-3 animate-fade-in">
            {scoreboard}
            {tryRoom && state.rounds_played + 1 >= TRY_CAPS.two_truths_rounds ? (
              <TryCurtain line={tx("You both got one lie in. The rematch lives in a date room.")} />
            ) : (
              <Button onClick={() => emit("reveal_and_swap")} className={accentBtn} style={accentStyle}>
                {tx("Next round — swap")}
              </Button>
            )}
          </div>
        )}
      </div>
    </GameStage>
  );
}
