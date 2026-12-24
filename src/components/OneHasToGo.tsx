import { tx, useLang } from "@/i18n/tx";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useReducedActivity } from "@/lib/activities/useReducedActivity";
import {
  OHTG_ROUNDS,
  initialOhtgState,
  listOf,
  ohtgFromJson,
  ohtgIsFinished,
  ohtgRevealSteps,
  reduceOhtg,
} from "@/lib/activities/oneHasToGo";
import { useCinematic } from "@/lib/stagecraft/cinematic";
import { GameChoiceCard, type ChoiceBadge } from "@/lib/stagecraft/GameChoiceCard";
import { GameStage } from "@/lib/stagecraft/GameStage";
import { GameStageHeader } from "@/lib/stagecraft/GameStageHeader";
import { Scoreboard } from "@/lib/stagecraft/Scoreboard";
import { setHelpNow } from "@/lib/activityHelpNow";
import { StagePrompt } from "@/lib/stagecraft/StagePrompt";
import { usePartnerName } from "@/lib/stagecraft/usePartnerName";
import { TRY_CAPS, useTryRoom } from "@/lib/tryDemo";
import { TryCurtain } from "@/components/TryCurtain";

/**
 * One Has To Go — table-cards reveal. Four big cards on the table; you cut
 * one (sealed, no take-backs), then read your date's cut on the same cards
 * re-skinned as a different question. The reveal is physical: the room dims,
 * your cut falls off the table first (ritual — you knew), then theirs (the
 * reveal), landing on a verdict surface that stays put: the cuts, the read,
 * what survives, the running tally. Pacing tightens over the ten-round arc.
 *
 * Deliberate departures from the handoff spec: your own cut stays guessable
 * (same-cut rounds are real, and calling one is the game's best moment), and
 * there is no enforced defend timer — the verdict surface is the prompt.
 */

const STAGE_RANK: Record<string, number> = { dim: 0, yours: 1, theirs: 2, verdict: 3 };

export function OneHasToGo() {
  useLang();
  const { state, emit, senderId } = useReducedActivity(
    "one_has_to_go",
    initialOhtgState,
    ohtgFromJson,
    reduceOhtg,
  );
  const partnerName = usePartnerName();
  const tryRoom = useTryRoom();

  const myReads = state.reads[senderId] ?? 0;
  const theirReads = Object.entries(state.reads).reduce(
    (n, [k, v]) => (k === senderId ? n : n + v),
    0,
  );

  const readsBar = (
    <Scoreboard
      label={tx("Reads")}
      entries={[
        { name: tx("You"), value: myReads, accent: true },
        { name: partnerName, value: theirReads },
      ]}
    />
  );

  const accentBtn = "rounded-full text-primary-foreground transition hover:opacity-90 disabled:opacity-50";
  const accentStyle = { backgroundColor: "var(--room-accent)" } as const;

  const finished = ohtgIsFinished(state);
  const revealing = !finished && state.phase === "revealing";
  const { stage, witnessed } = useCinematic(
    revealing,
    ohtgRevealSteps(Math.min(state.round, OHTG_ROUNDS.length - 1)),
  );
  // -1 before the reveal; hydrating mid-reveal jumps straight to the verdict.
  const rank = revealing ? (witnessed ? STAGE_RANK[stage ?? "dim"] ?? 0 : 3) : -1;

  const iCut = state.cuts[senderId] != null;
  const iGuessed = state.guesses[senderId] != null;
  const guessing = state.phase === "guessing";

  // "Right now" help snapshot (see lib/activityHelpNow). Runs before the
  // finished early-return: a hook skipped on the last round crashed the game.
  useEffect(() => {
    const snap = finished
      ? { now: tx("That's all the rounds. Tap Play again for another run."), step: 3 }
      : revealing
        ? { now: tx("The cuts fall. Say why yours had to go, then tap Next round."), step: 2 }
        : guessing
          ? iGuessed
            ? { now: tx("Locked. Waiting for {{partnerName}}…", { partnerName }), step: 1 }
            : { now: tx("Now tap the one you think {{partnerName}} cut.", { partnerName }), step: 1 }
          : iCut
            ? { now: tx("Sealed. Waiting for {{partnerName}} to cut.", { partnerName }), step: 0 }
            : { now: tx("Tap the one you'd get rid of forever."), step: 0 };
    setHelpNow("one_has_to_go", snap);
  }, [finished, revealing, guessing, iGuessed, iCut, partnerName]);

  if (finished) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 p-6 text-center animate-fade-in">
        <p className="font-serif text-display text-cream">{tx("That's all {{OHTG_ROUNDS}} rounds", { OHTG_ROUNDS: OHTG_ROUNDS.length })}</p>
        <p className="max-w-xs text-body leading-relaxed text-muted-foreground">
          {myReads === theirReads
            ? tx("You read each other equally well. Or equally badly.")
            : myReads > theirReads
              ? tx("You read {{partnerName}} better than they read you. For now.", { partnerName })
              : tx("{{partnerName}} read you better than you read them. Worth fixing.", { partnerName })}
        </p>
        {readsBar}
        <Button onClick={() => emit("restart")} className={accentBtn} style={accentStyle}>
          {tx("Play again")}
        </Button>
      </div>
    );
  }

  const round = OHTG_ROUNDS[state.round];
  const myCut = state.cuts[senderId];
  const otherCutEntry = Object.entries(state.cuts).find(([uid]) => uid !== senderId);
  const theirCut = otherCutEntry?.[1];
  const myGuess = state.guesses[senderId];
  const sameCut = revealing && myCut === theirCut;
  const iReadThem = revealing && myGuess === theirCut;
  const theyReadMe = revealing && otherCutEntry != null && state.guesses[otherCutEntry[0]] === myCut;

  const yoursFallen = rank >= 1;
  const theirsFallen = rank >= 2;
  const onVerdict = rank >= 3;

  const survivorNames = onVerdict
    ? round.options.filter((_, i) => i !== myCut && i !== theirCut).map((o) => o.label)
    : [];

  const title = !revealing
    ? guessing
      ? tx("Now read your date")
      : iCut
        ? tx("The cut is sealed")
        : tx("One of these has to go")
    : onVerdict
      ? sameCut
        ? round.matchLine
        : round.clashLine
      : rank === 2
        ? tx("{{partnerName}}'s cut", { partnerName })
        : rank === 1
          ? tx("Your cut")
          : tx("Both cuts are in");

  const status = !revealing
    ? guessing
      ? iGuessed
        ? tx("Read locked · waiting for the room…")
        : tx("Which one do you think {{partnerName}} cut? Calling a same-cut is allowed.", { partnerName })
      : iCut
        ? tx("Sealed · no take-backs.")
        : round.lead
    : onVerdict
      ? iReadThem
        ? tx("You called it.")
        : tx("You read {{partnerName}} wrong.", { partnerName })
      : rank === 2
        ? tx("And {{partnerName}}'s.", { partnerName })
        : rank === 1
          ? tx("It falls off the table.")
          : tx("Lights down. Nobody can change their mind now.");

  const onOption = (i: number) => {
    if (state.phase === "cutting" && !iCut) {
      emit(
        "cut",
        { round: state.round, option: i },
        { event_type: "eliminated", payload: { text: `${round.title} · cut ${round.options[i].label}` } },
      );
    } else if (guessing && !iGuessed) {
      emit("guess", { round: state.round, option: i });
    }
  };

  const nextRound = () => {
    const readsLine = sameCut
      ? iReadThem
        ? tx("same cut and you called it")
        : tx("same cut")
      : [
          iReadThem ? tx("you read {{partnerName}} right", { partnerName }) : tx("{{partnerName}} surprised you", { partnerName }),
          theyReadMe ? tx("{{partnerName}} read you", { partnerName }) : tx("your pick surprised {{partnerName}}", { partnerName }),
        ].join(" · ");
    emit(
      "next_round",
      { round: state.round },
      { event_type: "reads", payload: { text: `${round.title} · ${readsLine}` } },
    );
  };

  return (
    <GameStage gameId="one_has_to_go" dimmed={revealing && witnessed && !onVerdict}>
      <GameStageHeader
        kicker={tx("Round {{round}} of {{OHTG_ROUNDS}} · {{title}}", { round: state.round + 1, OHTG_ROUNDS: OHTG_ROUNDS.length, title: tx(round.title) })}
        title={title}
        status={status}
        titleKey={`${state.round}-${title}`}
        statusKey={`${state.round}-${status}`}
      />

      {guessing && !iGuessed && (
        <StagePrompt
          id={`ohtg-guess-${state.round}`}
          lead={tx("✓ Your cut is sealed")}
          text={tx("Now tap the one you think {{partnerName}} cut.", { partnerName })}
        />
      )}

      <div className={["dr-table relative grid grid-cols-2 gap-3", guessing && !iGuessed ? "dr-table--reading" : ""].join(" ")}>
        {round.options.map((opt, i) => {
          const isMine = myCut === i;
          const isTheirs = revealing && theirCut === i;
          const fell = (isMine && yoursFallen) || (isTheirs && theirsFallen);
          const survivor = onVerdict && !isMine && !isTheirs;
          const sealed = isMine && !fell && (iCut || revealing);
          const isRead = myGuess === i && (guessing || revealing) && iGuessed;
          const waiting = revealing && !onVerdict && !fell && !sealed;
          const clickable = (state.phase === "cutting" && !iCut) || (guessing && !iGuessed);

          let cardState: Parameters<typeof GameChoiceCard>[0]["state"] = "default";
          if (sealed) cardState = "sealed";
          else if (survivor) cardState = "survivor";
          else if (waiting) cardState = "faded";

          const badges: ChoiceBadge[] = [];
          if (isRead && !fell) badges.push({ text: tx("your read"), tone: "read" });
          if (sealed) badges.push({ text: tx("you cut"), tone: "cut" });
          if (fell && isMine) {
            badges.push({
              text: sameCut && theirsFallen ? tx("you both cut") : tx("you cut"),
              tone: "neutral",
            });
          }
          if (fell && isTheirs && !sameCut) badges.push({ text: tx("{{partnerName}} cut", { partnerName }), tone: "partner" });
          if (survivor) badges.push({ text: "survives", tone: "survives" });

          return (
            <GameChoiceCard
              key={i}
              size="md"
              label={tx(opt.label)}
              emoji={opt.emoji}
              tone={i}
              disabled={!clickable}
              onClick={() => onOption(i)}
              state={cardState}
              badges={badges}
              className={[
                "dr-tile",
                fell ? (witnessed ? "dr-tile--fallen" : "dr-tile--gone") : "",
                sealed ? "dr-tile--sealed" : "",
              ].join(" ")}
              overlay={fell ? <span className="dr-tile-x" aria-hidden>✕</span> : undefined}
            />
          );
        })}
      </div>

      {guessing && !iGuessed && (
        <p className="relative text-center text-label text-muted-foreground">
          {tx("Guessing right is worth a read. Reading yourself only counts if {{partnerName}} cut it too.", { partnerName })}
        </p>
      )}

      <div className="relative flex flex-col items-center justify-center gap-3">
        {onVerdict && myCut != null && theirCut != null && myGuess != null ? (
          <div className="flex w-full flex-col gap-3 animate-fade-in">
            <div className="dr-beam" aria-hidden />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.10] bg-white/[0.03] p-4 text-start">
                <p className="text-label font-semibold text-muted-foreground">{tx("The cuts")}</p>
                <p className="mt-2 flex items-center gap-2 text-cream">
                  <span aria-hidden>{round.options[myCut].emoji}</span> {tx(round.options[myCut].label)}
                  <span className="ms-auto text-label font-sans text-primary">{tx("You")}</span>
                </p>
                {!sameCut && (
                  <p className="mt-1 flex items-center gap-2 text-cream">
                    <span aria-hidden>{round.options[theirCut].emoji}</span> {tx(round.options[theirCut].label)}
                    <span className="ms-auto text-label font-sans text-rose">{partnerName}</span>
                  </p>
                )}
                <p className="mt-2 text-label text-muted-foreground">
                  {sameCut
                    ? tx("Same cut · one thing gone, and you both killed it")
                    : tx("Two things gone · the table just got smaller")}
                </p>
              </div>
              <div
                className="rounded-2xl border p-4 text-start"
                style={{
                  borderColor: "color-mix(in srgb, var(--room-accent) 45%, transparent)",
                  background: "color-mix(in srgb, var(--room-accent) 6%, transparent)",
                }}
              >
                <p className="text-label font-semibold" style={{ color: "var(--room-accent)" }}>
                  {tx("The read")}
                </p>
                <p className="mt-2 flex items-center gap-2 text-cream">
                  <span aria-hidden>{round.options[myGuess].emoji}</span> {tx(round.options[myGuess].label)}
                  <span className="ms-auto text-label font-sans text-muted-foreground">{tx("Your guess")}</span>
                </p>
                <p className={["mt-2 text-label", iReadThem ? "text-emerald-300" : "text-cream/80"].join(" ")}>
                  {iReadThem
                    ? tx("🎯 Right · you knew what {{partnerName}} would let go", { partnerName })
                    : tx("Wrong · {{partnerName}} actually cut {{label}}", { partnerName, label: tx(round.options[theirCut].label) })}
                </p>
                <p className={["mt-1 text-label", theyReadMe ? "text-rose" : "text-muted-foreground"].join(" ")}>
                  {theyReadMe ? tx("👀 {{partnerName}} read you too", { partnerName }) : tx("{{partnerName}} missed yours", { partnerName })}
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-label font-semibold" style={{ color: "var(--room-accent)" }}>
                {tx("What survives · {{join}}", { join: survivorNames.join(" + ") })}
              </p>
              <p className="max-w-sm text-body leading-relaxed text-cream/90">
                {survivorNames.length === 1
                  ? tx("Everything from here is {{survivorNames}}. Defend it.", { survivorNames: survivorNames[0] })
                  : tx("{{listOf}} live on. Tell {{partnerName}} why {{label}} had to go.", { listOf: listOf(survivorNames), partnerName, label: tx(round.options[myCut].label) })}
              </p>
              {readsBar}
              {tryRoom && state.round + 1 >= TRY_CAPS.one_has_to_go_rounds ? (
                <TryCurtain line={tx("Seven more rounds wait in a date room, ending with The Dangerous One.")} />
              ) : (
                <Button onClick={nextRound} className={accentBtn} style={accentStyle}>
                  {state.round + 1 >= OHTG_ROUNDS.length ? tx("Finish") : tx("Next round")}
                </Button>
              )}
            </div>
          </div>
        ) : revealing ? null : guessing ? (
          iGuessed ? (
            <p className="text-body text-muted-foreground animate-pulse">{tx("waiting for {{partnerName}}'s read…", { partnerName })}</p>
          ) : null
        ) : iCut ? (
          <p className="text-body text-muted-foreground animate-pulse">{tx("waiting for {{partnerName}} to choose…", { partnerName })}</p>
        ) : (
          readsBar
        )}
      </div>
    </GameStage>
  );
}
