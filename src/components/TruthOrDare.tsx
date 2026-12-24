import { tx, useLang } from "@/i18n/tx";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReducedActivity } from "@/lib/activities/useReducedActivity";
import {
  TOD_BURNS_PER_NIGHT,
  TOD_HEATS,
  TOD_NIGHT_TURNS,
  initialTodState,
  lookupTodCard,
  heatOfCard,
  nextTodCard,
  reduceTod,
  todFromJson,
  todHeatForTurn,
  type TodKind,
} from "@/lib/activities/truthOrDare";
import { prefersReducedMotion } from "@/lib/stagecraft/cinematic";
import { Scoreboard } from "@/lib/stagecraft/Scoreboard";
import { useTypewriter } from "@/lib/stagecraft/typewriter";
import { setHelpNow } from "@/lib/activityHelpNow";
import { GameStage } from "@/lib/stagecraft/GameStage";
import { usePartnerName } from "@/lib/stagecraft/usePartnerName";
import { TRY_CAPS, useTryRoom } from "@/lib/tryDemo";
import { TryCurtain } from "@/components/TryCurtain";

/**
 * Truth or Dare — the night. Your date deals and decides truth or dare for
 * you (the coin spins until they really choose); the card rises and types
 * itself; you take it, double it, or burn it; your date rules delivered or
 * dodged. Three heats, Warm → Bold → Bare. Everything avoided lands in the
 * Vault, which reopens at the end of the night.
 */

const PERFORM_SECONDS = 40;

export function TruthOrDare() {
  useLang();
  const { state, emit, senderId } = useReducedActivity(
    "truth_or_dare",
    initialTodState,
    todFromJson,
    reduceTod,
  );
  const partnerName = usePartnerName();
  const tryRoom = useTryRoom();

  const heat = todHeatForTurn(state.turn);
  const iPerform = state.performer_id === senderId;
  const card = state.card_id != null ? lookupTodCard(state.card_id) : null;
  const myTokens = state.tokens[senderId] ?? 0;
  const theirTokens = Object.entries(state.tokens).reduce((n, [k, v]) => (k === senderId ? n : n + v), 0);
  const myBurnsLeft = TOD_BURNS_PER_NIGHT - (state.burns_used[senderId] ?? 0);

  // "Right now" help snapshot (see lib/activityHelpNow).
  useEffect(() => {
    const snap =
      state.phase === "done"
        ? state.vault.length > 0
          ? { now: tx("The vault opens — talk through what got burned or dodged."), step: 4 }
          : { now: tx("That's the night. Shuffle a new one when you like."), step: 4 }
        : state.phase === "deck"
          ? { now: tx("Tap the deck to start the turn."), step: 0 }
          : state.phase === "decide"
            ? iPerform
              ? { now: tx("{{partnerName}} is choosing truth or dare FOR you. Wait for the coin.", { partnerName }), step: 0 }
              : { now: tx("Choose for {{partnerName}}: truth or dare.", { partnerName }), step: 0 }
            : state.phase === "stakes"
              ? iPerform
                ? { now: tx("Your card. Take it (1 token), Double it (2), or Burn it away."), step: 1 }
                : { now: tx("{{partnerName}} decides: take, double, or burn.", { partnerName }), step: 1 }
              : state.phase === "perform"
                ? iPerform
                  ? { now: tx("Do it or answer it — out loud, on camera."), step: 2 }
                  : { now: tx("Watch closely. You rule this next: delivered or dodged."), step: 3 }
                : { now: tx("The ruling is in. Next turn."), step: 3 };
    setHelpNow("truth_or_dare", snap);
  }, [state.phase, state.vault.length, iPerform, partnerName]);

  const accentBtn = "rounded-full text-primary-foreground transition hover:opacity-90 disabled:opacity-50";
  const accentStyle = { backgroundColor: "var(--room-accent)" } as const;
  const quietBtn = "rounded-full border-white/20 text-cream hover:bg-white/5";

  const tokensBar = (
    <div className="flex flex-col items-center gap-1.5">
      <Scoreboard
        label={tx("Tokens")}
        entries={[
          { name: tx("You"), value: myTokens, accent: true },
          { name: partnerName, value: theirTokens },
        ]}
      />
      {state.vault.length > 0 && (
        <span className="text-label text-muted-foreground">
          {tx("Vault · {{vault}}", { vault: state.vault.length })}
        </span>
      )}
    </div>
  );

  // The performer's coin settles for a beat when the judge's choice lands.
  const [coinSettled, setCoinSettled] = useState(true);
  const prevPhase = useRef(state.phase);
  useEffect(() => {
    const was = prevPhase.current;
    prevPhase.current = state.phase;
    if (was === "decide" && state.phase === "stakes" && iPerform && !prefersReducedMotion()) {
      setCoinSettled(false);
      const t = window.setTimeout(() => setCoinSettled(true), 1300);
      return () => window.clearTimeout(t);
    }
    setCoinSettled(true);
  }, [state.phase, iPerform]);

  // The spoken-beat ring: local presentation only, the judge always rules.
  const [left, setLeft] = useState(PERFORM_SECONDS);
  useEffect(() => {
    if (state.phase !== "perform") {
      setLeft(PERFORM_SECONDS);
      return;
    }
    const id = window.setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => window.clearInterval(id);
  }, [state.phase, state.turn]);

  const cardVisible = (state.phase === "stakes" || state.phase === "perform" || state.phase === "judged") && card != null && coinSettled;
  const typed = useTypewriter(tx(card?.text) ?? "", cardVisible);
  const dimmed = state.phase !== "deck" && state.phase !== "done";

  const chooseKind = (kind: TodKind) => {
    const cardId = nextTodCard(state.used, heat, kind);
    if (cardId == null) return;
    emit("choose_kind", { kind, card_id: cardId });
  };

  const rule = (delivered: boolean) => {
    const heatName = TOD_HEATS[card ? heatOfCard(card.id) : heat].name;
    emit(
      "rule",
      { delivered },
      {
        event_type: "card",
        payload: {
          text: `${heatName} ${state.kind ?? "card"} · ${delivered ? "delivered" : "dodged"}${state.doubled ? " · double" : ""}`,
        },
      },
    );
  };

  const burn = () =>
    emit("burn", {}, {
      event_type: "card",
      payload: { text: `${TOD_HEATS[heat].name} ${state.kind ?? "card"} · burned to the vault` },
    });

  const title =
    state.phase === "deck"
      ? tx("Truth or Dare")
      : state.phase === "decide"
        ? iPerform
          ? tx("{{partnerName}} is deciding", { partnerName })
          : tx("You deal this one")
        : state.phase === "stakes"
          ? !coinSettled
            ? state.kind === "truth" ? "Truth" : "Dare"
            : iPerform
              ? state.kind === "truth" ? tx("Your truth") : tx("Your dare")
              : `${partnerName}'s ${state.kind}`
          : state.phase === "perform"
            ? tx("The room is listening")
            : state.phase === "judged"
              ? state.delivered
                ? "Delivered"
                : tx("Into the vault")
              : tx("How the night went");

  const status =
    state.phase === "deck"
      ? tx("They deal, they decide, they rule. You just face the card.")
      : state.phase === "decide"
        ? iPerform
          ? tx("You don't choose your own. They do.")
          : tx("Truth or dare for {{partnerName}}? {{note}}", { partnerName, note: tx(TOD_HEATS[heat].note) })
        : state.phase === "stakes"
          ? !coinSettled
            ? state.kind === "truth" ? tx("{{partnerName}} wants the answer.", { partnerName }) : tx("{{partnerName}} wants to watch.", { partnerName })
            : iPerform
              ? tx("Take it as it stands, double it, or burn it.")
              : tx("Waiting for {{partnerName}} to set the stakes…", { partnerName })
          : state.phase === "perform"
            ? iPerform
              ? left > 0
                ? state.doubled ? tx("Double stakes. Say it out loud.") : tx("Say it out loud.")
                : tx("Time's up · {{partnerName}}'s call.", { partnerName })
              : tx("Your call: did {{partnerName}} deliver?", { partnerName })
            : state.phase === "judged"
              ? state.delivered
                ? state.doubled ? tx("Ruled good. Two tokens.") : tx("Ruled good. One token.")
                : tx("It comes back at the end of the night.")
              : "";

  if (state.phase === "done") {
    const verdict =
      myTokens === theirTokens
        ? tx("Even night. Nobody blinked more.")
        : myTokens > theirTokens
          ? tx("You out-delivered {{partnerName}} tonight.", { partnerName })
          : tx("{{partnerName}} out-delivered you tonight.", { partnerName });
    return (
      <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex shrink-0 flex-col items-center gap-1 text-center">
          <p className="text-label font-semibold text-muted-foreground">{tx("Truth or Dare")}</p>
          <p className="lp-serif text-3xl leading-tight text-cream">{tx("How the night went")}</p>
        </div>
        <div className="flex flex-col items-center gap-3">
          <p className="max-w-sm text-center font-serif text-body leading-relaxed text-cream/90">{verdict}</p>
          {tokensBar}
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <p className="text-label font-semibold" style={{ color: "var(--room-accent)" }}>
            {state.vault.length === 0 ? tx("The vault · empty") : tx("The vault · pick one and answer it now")}
          </p>
          {state.vault.length === 0 ? (
            <p className="text-body text-muted-foreground">{tx("Nothing got away from either of you.")}</p>
          ) : (
            state.vault.map((id) => {
              const c = lookupTodCard(id);
              if (!c) return null;
              return (
                <div key={id} className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <span className="w-5 text-center text-title" style={{ color: "var(--room-accent)" }}>
                    {c.kind === "truth" ? "T" : "D"}
                  </span>
                  <span className="flex-1 text-body text-cream/90">{tx(c.text)}</span>
                  <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-label text-muted-foreground">
                    {tx(TOD_HEATS[heatOfCard(id)].name)}
                  </span>
                </div>
              );
            })
          )}
        </div>
        <div className="flex justify-center">
          <Button onClick={() => emit("restart")} className={accentBtn} style={accentStyle}>
            {tx("Shuffle a new night")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <GameStage gameId="truth_or_dare" dimmed={dimmed}>
      <div className="relative flex shrink-0 flex-col items-center gap-1 text-center">
        <p className="text-label font-semibold text-muted-foreground">
          {tx("Card {{min}} of {{TOD_NIGHT_TURNS}} · {{name}}", { min: Math.min(state.turn + 1, TOD_NIGHT_TURNS), TOD_NIGHT_TURNS, name: tx(TOD_HEATS[heat].name) })}
        </p>
        <p key={title} className="lp-serif text-2xl leading-tight text-cream animate-fade-in">{title}</p>
        <p key={status} aria-live="polite" className="min-h-[1rem] text-label text-muted-foreground animate-fade-in">{status}</p>
      </div>

      {/* Heat dial */}
      <div className="relative flex justify-center gap-2" aria-label={tx("Heat")}>
        {([1, 2, 3] as const).map((h) => (
          <span
            key={h}
            className={[
              "rounded-full border px-3 py-1 text-label",
              h === heat
                ? "border-transparent text-primary-foreground"
                : h < heat
                  ? "border-white/10 text-muted-foreground"
                  : "border-white/15 text-muted-foreground",
            ].join(" ")}
            style={h === heat ? { backgroundColor: "var(--room-accent)" } : undefined}
          >
            {tx(TOD_HEATS[h].name)}
          </span>
        ))}
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center gap-4">
        {state.phase === "deck" && (
          <>
            <div className="dr-tod-deck" aria-hidden>
              <span className="dr-tod-back dr-tod-back--3" />
              <span className="dr-tod-back dr-tod-back--2" />
              <span className="dr-tod-back dr-tod-back--1" />
            </div>
            <Button onClick={() => emit("start_night")} className={accentBtn} style={accentStyle}>
              {tx("I'll face the first card")}
            </Button>
            {tokensBar}
          </>
        )}

        {state.phase === "decide" && iPerform && (
          <>
            <div className="dr-coin dr-coin--spin" aria-hidden>
              <span className="dr-coin-face">{tx("Truth")}</span>
              <span className="dr-coin-face dr-coin-face--dare">{tx("Dare")}</span>
            </div>
            <p className="text-body text-muted-foreground animate-pulse">{tx("the coin is in {{partnerName}}'s hand…", { partnerName })}</p>
          </>
        )}

        {state.phase === "decide" && !iPerform && (
          <div className="flex flex-col items-center gap-3">
            <div className="flex gap-3">
              <Button onClick={() => chooseKind("truth")} variant="outline" className={quietBtn + " px-8 py-6 text-title"}>
                {tx("Truth")}
              </Button>
              <Button onClick={() => chooseKind("dare")} className={accentBtn + " px-8 py-6 text-title"} style={accentStyle}>
                {tx("Dare")}
              </Button>
            </div>
            <p className="text-label text-muted-foreground">{tx("{{partnerName}} doesn't get a vote.", { partnerName })}</p>
          </div>
        )}

        {state.phase === "stakes" && !coinSettled && (
          <div className={["dr-coin", state.kind === "dare" ? "dr-coin--dare" : "dr-coin--truth"].join(" ")} aria-hidden>
            <span className="dr-coin-face">{tx("Truth")}</span>
            <span className="dr-coin-face dr-coin-face--dare">{tx("Dare")}</span>
          </div>
        )}

        {cardVisible && card && (
          <div className="flex w-full flex-col items-center gap-4">
            <div className="dr-beam" aria-hidden />
            <blockquote
              className={[
                "dr-plaque w-full max-w-md text-start",
                state.phase === "judged" && state.delivered === false ? "opacity-70 grayscale-[0.4]" : "",
                typed.complete ? "dr-plaque--settled" : "",
              ].join(" ")}
            >
              <span className="dr-plaque-glyph" aria-hidden>{card.kind === "truth" ? "T" : "D"}</span>
              <p className="flex items-center gap-2 text-label font-semibold" style={{ color: "var(--room-accent)" }}>
                {card.kind === "truth" ? tx("Truth") : tx("Dare")} · {tx(TOD_HEATS[heatOfCard(card.id)].name)}
                {state.doubled && (
                  <span className="rounded-full border px-2 py-0.5" style={{ borderColor: "var(--room-accent)" }}>{tx("double")}</span>
                )}
              </p>
              <p className="mt-2 lp-serif text-2xl leading-snug text-cream">
                {typed.shown}
                {!typed.complete && <span className="dr-caret" aria-hidden />}
              </p>
            </blockquote>

            {state.phase === "stakes" && typed.complete && iPerform && (
              <div className="flex flex-wrap items-center justify-center gap-2 animate-fade-in">
                <Button onClick={() => emit("take", { doubled: false })} className={accentBtn} style={accentStyle}>
                  {tx("I'll take it")}
                </Button>
                <Button onClick={() => emit("take", { doubled: true })} variant="outline" className={quietBtn} style={{ borderColor: "var(--room-accent)", color: "var(--room-accent)" }}>
                  {tx("Double it")}
                </Button>
                <Button onClick={burn} disabled={myBurnsLeft <= 0} variant="outline" className={quietBtn}>
                  {tx("Burn it ({{myBurnsLeft}})", { myBurnsLeft })}
                </Button>
                <p className="w-full text-center text-label text-muted-foreground">
                  {tx("Doubling pays two tokens. Burning locks it in the vault for the end of the night.")}
                </p>
              </div>
            )}

            {state.phase === "perform" && (
              <div className="flex flex-col items-center gap-3 animate-fade-in">
                <div className="dr-ring" style={{ ["--p" as string]: left / PERFORM_SECONDS }}>
                  <span className="">{left}</span>
                </div>
                {!iPerform && (
                  <div className="flex gap-2">
                    <Button onClick={() => rule(true)} className={accentBtn} style={accentStyle}>
                      {tx("Delivered")}
                    </Button>
                    <Button onClick={() => rule(false)} variant="outline" className={quietBtn}>
                      {tx("Dodged")}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {state.phase === "judged" && (
              <div className="flex flex-col items-center gap-3 animate-fade-in">
                {tokensBar}
                <div className="flex gap-2">
                  {tryRoom && state.turn + 1 >= TRY_CAPS.truth_or_dare_turns ? (
                    <TryCurtain line={tx("One card each was the taste. Six a night, Warm to Bare, in a date room.")} />
                  ) : (
                  <Button onClick={() => emit("next_turn")} className={accentBtn} style={accentStyle}>
                    {state.turn + 1 >= TOD_NIGHT_TURNS ? tx("See the night") : tx("Next card")}
                  </Button>
                  )}
                  {state.turn + 1 < TOD_NIGHT_TURNS && (
                    <Button onClick={() => emit("end_night")} variant="outline" className={quietBtn}>
                      {tx("End the night")}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </GameStage>
  );
}
