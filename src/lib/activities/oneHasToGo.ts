/**
 * One Has To Go — four options, each player secretly eliminates one, then
 * guesses which one their date eliminated before the reveal. No compatibility
 * scoring: the running tally counts "reads" (correct guesses about the other
 * person), which measures how well you're figuring each other out.
 *
 * Round flow: cutting → guessing → revealing → next_round. Content is a fixed
 * ten-round arc that escalates from food to the dangerous one.
 */
import { tx, txMark } from "@/i18n/tx";


export type OhtgOption = { emoji: string; label: string };

export type OhtgRound = {
  title: string;
  /** Shown under the title while cutting. */
  lead: string;
  options: OhtgOption[];
  /** Reveal line when the two cuts differ. */
  clashLine: string;
  /** Reveal line when both cut the same option. */
  matchLine: string;
};

export const OHTG_ROUNDS: OhtgRound[] = [
  {
    title: txMark("Food"),
    lead: txMark("One of these is gone forever."),
    options: [
      { emoji: "🍕", label: txMark("Pizza") },
      { emoji: "🍔", label: txMark("Burgers") },
      { emoji: "🌮", label: txMark("Tacos") },
      { emoji: "🍣", label: txMark("Sushi") },
    ],
    clashLine: txMark("Defend your decision."),
    matchLine: txMark("Same instinct. Suspiciously aligned."),
  },
  {
    title: txMark("Drinks"),
    lead: txMark("One of these never touches your lips again."),
    options: [
      { emoji: "☕", label: txMark("Coffee") },
      { emoji: "🍵", label: txMark("Tea") },
      { emoji: "🍷", label: txMark("Wine") },
      { emoji: "🥤", label: txMark("Soft drinks") },
    ],
    clashLine: txMark("Defend your beverage."),
    matchLine: txMark("Same sacrifice. The bar just got simpler."),
  },
  {
    title: txMark("Weekend"),
    lead: txMark("Your weekends lose one of these."),
    options: [
      { emoji: "🎬", label: txMark("Movies") },
      { emoji: "🍽️", label: txMark("Restaurants") },
      { emoji: "🎮", label: txMark("Gaming") },
      { emoji: "✈️", label: txMark("Travelling") },
    ],
    clashLine: txMark("Now you know what a weekend together looks like."),
    matchLine: txMark("Two people, one weekend. This could work."),
  },
  {
    title: txMark("Entertainment"),
    lead: txMark("One art form leaves your life entirely."),
    options: [
      { emoji: "🎵", label: txMark("Music") },
      { emoji: "📚", label: txMark("Books") },
      { emoji: "🎬", label: txMark("Films") },
      { emoji: "📺", label: txMark("Series") },
    ],
    clashLine: txMark("Now you know what their evenings look like."),
    matchLine: txMark("Culturally compatible. Or culturally ruthless."),
  },
  {
    title: txMark("Technology"),
    lead: txMark("One device vanishes tomorrow."),
    options: [
      { emoji: "📱", label: txMark("Smartphone") },
      { emoji: "📺", label: txMark("Netflix") },
      { emoji: "🎮", label: txMark("Video games") },
      { emoji: "💻", label: txMark("Laptop") },
    ],
    clashLine: txMark("Someone here has priorities."),
    matchLine: txMark("Same sacrifice. Interesting."),
  },
  {
    title: txMark("Getaways"),
    lead: txMark("One kind of trip you can never take again."),
    options: [
      { emoji: "🏖️", label: txMark("Beach week") },
      { emoji: "🏔️", label: txMark("Mountain cabin") },
      { emoji: "🏙️", label: txMark("City break") },
      { emoji: "🛣️", label: txMark("Road trip") },
    ],
    clashLine: txMark("Someone just lost their dream holiday."),
    matchLine: txMark("Same map, fewer arguments."),
  },
  {
    title: txMark("Little Joys"),
    lead: txMark("A small pleasure disappears forever."),
    options: [
      { emoji: "🛏️", label: txMark("Sleeping in") },
      { emoji: "🚿", label: txMark("Long hot showers") },
      { emoji: "🍫", label: txMark("Midnight snacks") },
      { emoji: "🌅", label: txMark("Golden hour walks") },
    ],
    clashLine: txMark("This says more than it should."),
    matchLine: txMark("You'd both suffer the same way. Sweet."),
  },
  {
    title: txMark("Life"),
    lead: txMark("The big four. One has to go."),
    options: [
      { emoji: "💰", label: txMark("Wealth") },
      { emoji: "❤️", label: txMark("Love") },
      { emoji: "🌍", label: txMark("Travel") },
      { emoji: "🎯", label: txMark("Career success") },
    ],
    clashLine: txMark("Interesting… why?"),
    matchLine: txMark("You'd give up the same thing. Worth talking about."),
  },
  {
    title: txMark("Date Night"),
    lead: txMark("One of these date nights is off the table for good."),
    options: [
      { emoji: "🍳", label: txMark("Cooking together") },
      { emoji: "🕯️", label: txMark("Fancy dinner out") },
      { emoji: "🛋️", label: txMark("Movie night in") },
      { emoji: "🎢", label: txMark("A spontaneous adventure") },
    ],
    clashLine: txMark("Useful intel for date number two."),
    matchLine: txMark("Planning the next one just got easy."),
  },
  {
    title: txMark("The Dangerous One"),
    lead: txMark("There is no right answer. Choose anyway."),
    options: [
      { emoji: "😂", label: txMark("Someone who makes you laugh") },
      { emoji: "❤️", label: txMark("Someone who understands you") },
      { emoji: "🔥", label: txMark("Someone you're incredibly attracted to") },
      { emoji: "🛡️", label: txMark("Someone you completely trust") },
    ],
    clashLine: txMark("You two need to talk about this one."),
    matchLine: txMark("Rare agreement on the impossible question."),
  },
];

/**
 * The reveal's beat timeline: the room dims → your cut falls off the table
 * (ritual — you knew) → theirs falls (the reveal) → the verdict surface
 * settles. Pacing tightens as the arc deepens — full theatre while the
 * rhythm is new, quicker falls by the time the stakes are high (ten rounds
 * of slow reveals would drag).
 */
export function ohtgRevealSteps(round: number): { id: string; at: number }[] {
  const factor = round <= 2 ? 1 : round <= 5 ? 0.72 : 0.5;
  const base: [string, number][] = [
    ["dim", 0],
    ["yours", 700],
    ["theirs", 2300],
    ["verdict", 3900],
  ];
  return base.map(([id, at]) => ({ id, at: Math.round(at * factor) }));
}

/** "A, B and C" — survivor grammar for the verdict plaque. */
export function listOf(names: string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return tx("{{join}} and {{names}}", { join: names.slice(0, -1).join(", "), names: names[names.length - 1] });
}

export type OhtgPhase = "cutting" | "guessing" | "revealing";

export type OhtgState = {
  /** 0-based round index; >= OHTG_ROUNDS.length means the arc is finished. */
  round: number;
  phase: OhtgPhase;
  /** userId -> option index that player eliminated this round. */
  cuts: Record<string, number>;
  /** userId -> that player's guess at what their date eliminated. */
  guesses: Record<string, number>;
  /** userId -> running count of correct guesses across the whole game. */
  reads: Record<string, number>;
  rounds_played: number;
};

export type OhtgEvent = { type: string; payload: Record<string, unknown>; userId: string };

export function initialOhtgState(): OhtgState {
  return { round: 0, phase: "cutting", cuts: {}, guesses: {}, reads: {}, rounds_played: 0 };
}

function asIndexMap(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object") return {};
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "number" && Number.isInteger(val) && val >= 0) out[k] = val;
  }
  return out;
}

export function ohtgFromJson(s: Record<string, unknown> | null): OhtgState {
  if (!s) return initialOhtgState();
  return {
    round: typeof s.round === "number" && s.round >= 0 ? s.round : 0,
    phase: s.phase === "guessing" || s.phase === "revealing" ? s.phase : "cutting",
    cuts: asIndexMap(s.cuts),
    guesses: asIndexMap(s.guesses),
    reads: asIndexMap(s.reads),
    rounds_played: typeof s.rounds_played === "number" ? s.rounds_played : 0,
  };
}

export function ohtgIsFinished(state: OhtgState): boolean {
  return state.round >= OHTG_ROUNDS.length;
}

function optionCount(round: number): number {
  return OHTG_ROUNDS[round]?.options.length ?? 0;
}

export function reduceOhtg(current: OhtgState, event: OhtgEvent): OhtgState {
  const me = event.userId;
  const evRound = typeof event.payload.round === "number" ? event.payload.round : null;
  const option = typeof event.payload.option === "number" ? event.payload.option : null;

  switch (event.type) {
    case "cut": {
      if (ohtgIsFinished(current) || current.phase !== "cutting") return current;
      if (evRound !== current.round) return current;
      if (option == null || option < 0 || option >= optionCount(current.round)) return current;
      if (me in current.cuts) return current;
      // Date rooms hold two players; a late third voice can't join a round
      // that already has both cuts.
      if (Object.keys(current.cuts).length >= 2) return current;
      const cuts = { ...current.cuts, [me]: option };
      const bothCut = Object.keys(cuts).length >= 2;
      return { ...current, cuts, phase: bothCut ? "guessing" : "cutting" };
    }
    case "guess": {
      if (current.phase !== "guessing") return current;
      if (evRound !== current.round) return current;
      if (option == null || option < 0 || option >= optionCount(current.round)) return current;
      if (!(me in current.cuts) || me in current.guesses) return current;
      const guesses = { ...current.guesses, [me]: option };
      const players = Object.keys(current.cuts);
      const bothGuessed = players.every((p) => p in guesses);
      if (!bothGuessed) return { ...current, guesses };
      const reads = { ...current.reads };
      for (const p of players) {
        const partner = players.find((q) => q !== p);
        if (partner != null && guesses[p] === current.cuts[partner]) {
          reads[p] = (reads[p] ?? 0) + 1;
        }
      }
      return { ...current, guesses, reads, phase: "revealing" };
    }
    case "next_round": {
      if (current.phase !== "revealing") return current;
      if (evRound !== current.round) return current;
      return {
        ...current,
        round: current.round + 1,
        phase: "cutting",
        cuts: {},
        guesses: {},
        rounds_played: current.rounds_played + 1,
      };
    }
    case "restart": {
      if (!ohtgIsFinished(current)) return current;
      return initialOhtgState();
    }
    default:
      return current;
  }
}
