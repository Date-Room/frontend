import { tx, useLang } from "@/i18n/tx";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReducedActivity } from "@/lib/activities/useReducedActivity";
import {
  DOOR_ROUNDS,
  type DoorRound,
  initialPickADoorState,
  pickADoorFromJson,
  pickADoorIsFinished,
  pickADoorSameDoor,
  pickADoorStageOwner,
  reducePickADoor,
} from "@/lib/activities/pickADoor";
import { setHelpNow } from "@/lib/activityHelpNow";
import { prefersReducedMotion, useCinematic, type CinematicStep } from "@/lib/stagecraft/cinematic";
import { useTypewriter } from "@/lib/stagecraft/typewriter";
import { GameStage } from "@/lib/stagecraft/GameStage";
import { usePartnerName } from "@/lib/stagecraft/usePartnerName";
import { TRY_CAPS, useTryRoom } from "@/lib/tryDemo";
import { TryCurtain } from "@/components/TryCurtain";

/**
 * Pick a Door — game-show reveal, now strictly turn-based: the reveal stages
 * live in shared state, only the door's owner can say "I'm ready" or pass it
 * over, and one tap moves both screens (live-tested fix: local beats let both
 * players start their countdowns at once and never see each other's card).
 */

const REVEAL_STEPS: CinematicStep[] = [
  { id: "dimming", at: 0 },
  { id: "opening", at: 1100 },
  { id: "question", at: 2700 },
];

const ANSWER_SECONDS = 45;

export function PickADoor() {
  useLang();
  const { state, emit, senderId } = useReducedActivity(
    "pick_a_door",
    initialPickADoorState,
    pickADoorFromJson,
    reducePickADoor,
  );
  const partnerName = usePartnerName();
  const tryRoom = useTryRoom();
  const padCapped = tryRoom && state.round + 1 >= TRY_CAPS.pick_a_door_rounds;

  const accentBtn = "rounded-full text-primary-foreground transition hover:opacity-90 disabled:opacity-50";
  const accentStyle = { backgroundColor: "var(--room-accent)" } as const;

  const revealing = !pickADoorIsFinished(state) && state.phase === "revealing";
  const { stage: cin, witnessed } = useCinematic(revealing, REVEAL_STEPS);

  // The shared answer ring, restarted whenever an answering stage begins.
  const answering = revealing && (state.stage === 1 || state.stage === 3);
  const [seconds, setSeconds] = useState(ANSWER_SECONDS);
  useEffect(() => {
    if (!answering) {
      setSeconds(ANSWER_SECONDS);
      return;
    }
    const id = window.setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => window.clearInterval(id);
  }, [answering, state.stage, state.round]);

  // Publish the "right now" help line + you-are-here step (self-contained so
  // it can run before the finished early-return; hooks must not be skipped).
  useEffect(() => {
    const finished = state.round >= DOOR_ROUNDS.length;
    const iPickedNow = senderId in state.picks;
    const same = pickADoorSameDoor(state);
    const owner = pickADoorStageOwner(state);
    const mine = owner === senderId;
    const snap = finished
      ? { now: tx("That's all the rounds. Tap Play again for another run."), step: 3 }
      : state.phase === "picking"
        ? iPickedNow
          ? { now: tx("Locked. Waiting for {{partnerName}} to pick.", { partnerName }), step: 0 }
          : { now: tx("Tap one of the three doors. No clues."), step: 0 }
        : same
          ? state.stage === 0
            ? { now: tx("Same door! Tap We're ready, then answer it together."), step: 1 }
            : { now: tx("Answer together, out loud. Then either of you taps Next round."), step: 1 }
          : state.stage === 0
            ? mine
              ? { now: tx("Your door is open. Read it, then tap I'm ready to answer."), step: 1 }
              : { now: tx("{{partnerName}} reads their door first.", { partnerName }), step: 1 }
            : state.stage === 1
              ? mine
                ? { now: tx("Answer out loud. Done? Tap Pass it over."), step: 1 }
                : { now: tx("Listen — {{partnerName}} is answering.", { partnerName }), step: 1 }
              : state.stage === 2
                ? mine
                  ? { now: tx("Your door now. Read it, then tap I'm ready to answer."), step: 2 }
                  : { now: tx("{{partnerName}}'s second door. Listen.", { partnerName }), step: 2 }
                : mine
                  ? { now: tx("Answer out loud. Then either of you taps Next round."), step: 2 }
                  : { now: tx("Listen — then either of you taps Next round."), step: 2 };
    setHelpNow("pick_a_door", snap);
  }, [state, senderId, partnerName]);

  // The second door earns its own swing when the shared stage reaches it.
  const [secondOpened, setSecondOpened] = useState(false);
  useEffect(() => {
    if (state.stage < 2) {
      setSecondOpened(false);
      return;
    }
    if (secondOpened) return;
    if (prefersReducedMotion()) {
      setSecondOpened(true);
      return;
    }
    const t = window.setTimeout(() => setSecondOpened(true), 1500);
    return () => window.clearTimeout(t);
  }, [state.stage, secondOpened]);

  // Everything the typewriter needs is worked out before the finished
  // early-return: a hook skipped on the last round crashed the game.
  // `round` is undefined once finished; `revealing` is false then too.
  const round: DoorRound | undefined = DOOR_ROUNDS[state.round];
  const myPick = state.picks[senderId];
  const sameDoor = revealing && pickADoorSameDoor(state);
  const stageOwner = revealing ? pickADoorStageOwner(state) : null;
  const stageDoorIdx = sameDoor
    ? myPick
    : stageOwner != null
      ? state.picks[stageOwner]
      : undefined;
  const stageDoor = stageDoorIdx != null ? round?.doors[stageDoorIdx] ?? null : null;
  const onPlaque = revealing && (witnessed ? cin === "question" : true);
  const secondIntro = onPlaque && state.stage >= 2 && !secondOpened;
  const typed = useTypewriter(tx(stageDoor?.question) ?? "", onPlaque && !secondIntro);

  if (pickADoorIsFinished(state)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 p-6 text-center animate-fade-in">
        <p className="lp-serif text-3xl leading-tight text-cream">{tx("All {{DOOR_ROUNDS}} rounds, done", { DOOR_ROUNDS: DOOR_ROUNDS.length })}</p>
        <p className="max-w-xs text-body leading-relaxed text-muted-foreground">
          {tx("A lot of doors opened between you. The ones still closed keep their secrets for next time.")}
        </p>
        <Button onClick={() => emit("restart")} className={accentBtn} style={accentStyle}>
          {tx("Play again")}
        </Button>
      </div>
    );
  }

  if (!round) return null;
  const otherEntry = Object.entries(state.picks).find(([uid]) => uid !== senderId);
  const theirPick = otherEntry?.[1];
  const iPicked = myPick != null;
  const iOwnStage = stageOwner === senderId;

  const dimmed = revealing && witnessed && cin != null;
  const showDoors = !revealing || (witnessed && (cin === "dimming" || cin === "opening"));

  const lastStage = sameDoor ? 1 : 3;
  const finishLabel = state.round + 1 >= DOOR_ROUNDS.length ? "Finish" : tx("Next round");

  const ownerWord = sameDoor ? tx("Together") : iOwnStage ? tx("Your door") : tx("{{partnerName}}'s door", { partnerName });

  const status = !revealing
    ? iPicked
      ? tx("Locked in · waiting for them…")
      : tx("You don't know what's behind them. Choose anyway.")
    : !onPlaque
      ? witnessed && cin === "opening"
        ? tx("The doors are opening…")
        : tx("Both doors are locked.")
      : sameDoor
        ? state.stage === 0
          ? tx("You landed on the same door. Answer it together.")
          : tx("Both of you. Out loud.")
        : state.stage === 0 || state.stage === 2
          ? iOwnStage
            ? tx("Behind your door. Take a breath.")
            : tx("{{partnerName}} reads their question first.", { partnerName })
          : iOwnStage
            ? tx("Say it out loud. No typing, no take-backs.")
            : tx("Listen. {{partnerName}} is answering.", { partnerName });

  const title = !revealing || !onPlaque
    ? revealing
      ? tx("The doors open")
      : tx("Pick a door")
    : sameDoor
      ? tx("One door, two answers")
      : state.stage <= 1
        ? tx("The first door")
        : tx("The second door");

  return (
    <GameStage gameId="pick_a_door" dimmed={dimmed}>
      <div className="relative flex shrink-0 flex-col items-center gap-1 text-center">
        <p className="text-label font-semibold text-muted-foreground">
          {tx("Round {{round}} of {{DOOR_ROUNDS}} · {{title}}", { round: state.round + 1, DOOR_ROUNDS: DOOR_ROUNDS.length, title: tx(round.title) })}
        </p>
        <p key={title} className="lp-serif text-2xl leading-tight text-cream animate-fade-in">{title}</p>
        <p key={status} aria-live="polite" className="min-h-[1rem] text-label text-muted-foreground animate-fade-in">{status}</p>
      </div>

      {showDoors && (
        <div className="relative flex flex-1 flex-col justify-center gap-3">
          {round.doors.map((door, i) => {
            const isMine = myPick === i;
            const isTheirs = revealing && theirPick === i;
            const chosen = isMine || isTheirs;
            const shut = revealing && !chosen;
            const opening = witnessed && cin === "opening" && chosen;
            const clickable = !iPicked && !revealing;
            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (!clickable) return;
                  emit(
                    "pick",
                    { round: state.round, door: i },
                    { event_type: "opened_door", payload: { text: `${round.title} · ${door.name}` } },
                  );
                }}
                disabled={!clickable}
                className={[
                  "dr-door focus-ring rounded-2xl border p-4 text-start",
                  chosen ? "dr-door--lit border-primary bg-primary/10" : "border-white/[0.08] bg-white/[0.02]",
                  shut ? "dr-door--shut" : "",
                  clickable ? "hover:-translate-y-0.5 hover:border-primary/50 hover:bg-white/[0.05]" : "",
                ].join(" ")}
              >
                <div className="flex items-center gap-3">
                  <span className={["dr-door-panel", opening ? "dr-door-panel--opening" : ""].join(" ")} aria-hidden>
                    <span className="dr-door-leaf dr-door-leaf--l" />
                    <span className="dr-door-leaf dr-door-leaf--r" />
                    <span className="dr-door-spill" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-medium text-cream flex items-center gap-2 flex-wrap">
                      {tx(door.name)}
                      {isMine && !revealing && (
                        <span className="px-2 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/40 text-label tracking-[0.2em]">{tx("your door")}</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-label text-muted-foreground">
                      {shut ? tx("Still closed. Its secret keeps.") : tx("Something's behind it.")}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {revealing && witnessed && cin === "opening" && stageDoor && (
        <div className="relative flex flex-col items-center gap-2">
          <div className="dr-beam" aria-hidden />
        </div>
      )}

      {onPlaque && stageDoor && (
        <div className="dr-stage relative flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <div className="dr-beam" aria-hidden />

          {secondIntro ? (
            <BigDoor label={ownerWord} name={tx(stageDoor.name)} />
          ) : (
            <>
              <p className="text-label font-semibold" style={{ color: "var(--room-accent)" }}>
                {ownerWord} · {tx(stageDoor.name)}
              </p>
              <blockquote key={`${state.round}-${state.stage <= 1 ? "a" : "b"}`} className={["dr-plaque w-full max-w-md text-start", typed.complete ? "dr-plaque--settled" : ""].join(" ")}>
                <span className="dr-plaque-glyph" aria-hidden>{stageDoor.emoji}</span>
                <p className="font-serif text-title leading-snug text-cream">
                  {typed.shown}
                  {!typed.complete && <span className="dr-caret" aria-hidden />}
                </p>
              </blockquote>

              {(state.stage === 0 || state.stage === 2) && typed.complete && (
                iOwnStage || sameDoor ? (
                  <Button
                    onClick={() => emit("advance_stage", { round: state.round, stage: state.stage + 1 })}
                    className={accentBtn + " animate-fade-in"}
                    style={accentStyle}
                  >
                    {sameDoor ? tx("We're ready") : tx("I'm ready to answer")}
                  </Button>
                ) : (
                  <p className="text-body text-muted-foreground animate-pulse">
                    {tx("waiting for {{partnerName}} to be ready…", { partnerName })}
                  </p>
                )
              )}

              {answering && (
                <div className="flex flex-col items-center gap-3 animate-fade-in">
                  <div className="dr-ring" style={{ ["--p" as string]: seconds / ANSWER_SECONDS }}>
                    <span className="">{seconds}</span>
                  </div>
                  {state.stage === lastStage ? (
                    padCapped ? (
                      <TryCurtain line={tx("Six more doors wait in a date room, up to The Big One.")} />
                    ) : (
                      <Button onClick={() => emit("next_round", { round: state.round })} className={accentBtn} style={accentStyle}>
                        {finishLabel}
                      </Button>
                    )
                  ) : iOwnStage ? (
                    <Button
                      onClick={() => emit("advance_stage", { round: state.round, stage: state.stage + 1 })}
                      variant="outline"
                      className="rounded-full border-white/20 text-cream hover:bg-white/5"
                    >
                      {tx("Pass it over")}
                    </Button>
                  ) : (
                    <p className="text-label text-muted-foreground">{tx("your door comes next")}</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </GameStage>
  );
}

/** The hero swing before a plaque. Plays on mount (CSS animations). */
function BigDoor({ label, name }: { label: string; name: string }) {
  useLang();
  return (
    <div className="flex flex-col items-center gap-4 animate-fade-in">
      <p className="text-label font-semibold" style={{ color: "var(--room-accent)" }}>
        {label} · {name}
      </p>
      <div className="dr-bigdoor" aria-hidden>
        <span className="dr-bigdoor-spill" />
        <span className="dr-bigdoor-leaf dr-bigdoor-leaf--l" />
        <span className="dr-bigdoor-leaf dr-bigdoor-leaf--r" />
      </div>
      <p className="text-label text-muted-foreground animate-pulse">{tx("opening…")}</p>
    </div>
  );
}
