/**
 * The five squad games, the client side of backend services/games/engine.
 * Each round is prompt -> private moves -> reveal (Clue Me In runs on a
 * 60-second clock). The server keeps the secrets and hands each person
 * only their own card and move; after every change the room channel gets
 * a `durable.update` on activity "game_<game>" and everyone refetches.
 */
import { tx, txMark, uiLocale } from "@/i18n/tx";
import { ApiError, api } from "@/lib/api";

export type SquadGameId = "most_likely" | "who_said_it" | "imposter" | "spill_tea" | "heads_up";
export type Deck = "mild" | "spicy";

export const SQUAD_GAME_IDS: SquadGameId[] = ["most_likely", "who_said_it", "imposter", "spill_tea", "heads_up"];

export type SquadGameInfo = {
  id: SquadGameId;
  label: string;
  /** What the menu calls it: the mood, not the mechanics. */
  mood: string;
  line: string;
  how: string;
  min: number;
  minutes: string;
};

export const SQUAD_GAMES: Record<SquadGameId, SquadGameInfo> = {
  most_likely: {
    id: "most_likely",
    mood: txMark("Roast each other"),
    label: txMark("Most Likely To"),
    line: txMark("Point at your friends. Everyone votes at once."),
    how: txMark("Vote for who fits the card. Vote with the room and you score."),
    min: 3,
    minutes: txMark("2 min a card"),
  },
  who_said_it: {
    id: "who_said_it",
    mood: txMark("Expose each other"),
    label: txMark("Who Said It"),
    line: txMark("Finish the line. Then guess whose answer is whose."),
    how: txMark("Everyone finishes the line in secret. Guess who wrote each answer: a right guess scores, and so does fooling people."),
    min: 3,
    minutes: txMark("5 min a card"),
  },
  imposter: {
    id: "imposter",
    mood: txMark("Lie to each other"),
    label: txMark("Imposter"),
    line: txMark("Everyone knows the word but one."),
    how: txMark("Take turns saying one word about the secret word. The imposter doesn't know it and has to blend in. Then vote them out."),
    // Three play two clues each (the server repeats the order).
    min: 3,
    minutes: txMark("5 min a round"),
  },
  spill_tea: {
    id: "spill_tea",
    mood: txMark("Get messy"),
    label: txMark("Spill the Tea"),
    line: txMark("Fill the blank. The judge picks the best."),
    how: txMark("Everyone but the judge fills the blank. The judge picks a favourite without knowing who wrote it. The judge changes every round."),
    min: 3,
    minutes: txMark("4 min a card"),
  },
  heads_up: {
    id: "heads_up",
    mood: txMark("Get loud"),
    // Shown as "Clue Me In"; the id stays heads_up (the server, decks and
    // league all key on it).
    label: txMark("Clue Me In"),
    line: txMark("One of you guesses, the squad gives clues. 60 seconds."),
    how: txMark("The guesser can't see the words. Everyone else describes them; tap Got it or Pass. The guesser changes every round."),
    min: 2,
    minutes: txMark("1 min a round"),
  },
};

export function isSquadGame(id: string): id is SquadGameId {
  return (SQUAD_GAME_IDS as string[]).includes(id);
}

export type Round = {
  id: string;
  game: SquadGameId;
  number: number;
  deck: Deck;
  stage: "vote" | "answer" | "guess" | "pick" | "playing" | "revealed";
  prompt: {
    id: string;
    text?: string;
    category?: string;
    /** Imposter: the order to take turns in (participant ids). */
    order?: string[];
  } | null;
  players: string[];
  /** Spill the tea: the judge. Clue Me In: the guesser. */
  lead_id: string | null;
  deadline_at: string | null;
  /** Who has moved this stage (never what they moved). */
  submitted: string[];
  public: {
    answers?: { key: string; text: string }[];
    results?: Record<string, unknown>;
  };
  heads_up?: { index: number; total: number };
};

export type MyView = {
  playing: boolean;
  card?: { imposter?: boolean; word?: string | null; index?: number };
  my_answer_key?: string | null;
  my_move?: unknown;
};

export type RoundState = { round: Round | null; me: MyView | null };

const base = (roomId: string, game: SquadGameId) => `/v1/rooms/${roomId}/games/${game}`;

export function getRound(roomId: string, game: SquadGameId) {
  return api.get<RoundState>(`${base(roomId, game)}/current`);
}

export function startRound(roomId: string, game: SquadGameId, deck: Deck, players: string[]) {
  return api.post<RoundState>(`${base(roomId, game)}/rounds`, { deck, players });
}

export function makeMove(roomId: string, game: SquadGameId, value: unknown) {
  return api.post<RoundState>(`${base(roomId, game)}/current/moves`, { value });
}

/** Skip the card before anyone plays it: a fresh one is dealt, no points,
 *  and the skip counts against the card (what the beta skips gets cut). */
export function skipCard(roomId: string, game: SquadGameId) {
  return api.post<RoundState>(`${base(roomId, game)}/current/skip`, {});
}

/** Pure: can this card still be skipped (nobody has played it yet)? */
export function canSkip(round: Round, me: string | null): boolean {
  if (!me || !round.players.includes(me) || round.stage === "revealed") return false;
  if (round.game === "heads_up") return (round.heads_up?.index ?? 0) === 0;
  const first = round.game === "most_likely" || round.game === "imposter" ? "vote" : "answer";
  return round.stage === first && round.submitted.length === 0;
}

export function closeStage(roomId: string, game: SquadGameId) {
  return api.post<RoundState>(`${base(roomId, game)}/current/close`, {});
}

/** Pure: who this stage is still waiting on (participant ids). */
export function waitingOn(round: Round): string[] {
  if (round.stage === "revealed" || round.game === "heads_up") return [];
  let expected = round.players;
  if (round.game === "spill_tea") {
    expected =
      round.stage === "answer"
        ? round.players.filter((p) => p !== round.lead_id)
        : round.lead_id
          ? [round.lead_id]
          : [];
  }
  return expected.filter((p) => !round.submitted.includes(p));
}

/** Pure: may I move this stage? */
export function myTurn(round: Round, me: string | null): boolean {
  if (!me || !round.players.includes(me) || round.stage === "revealed") return false;
  if (round.game === "spill_tea") {
    return round.stage === "answer" ? me !== round.lead_id : me === round.lead_id;
  }
  if (round.game === "heads_up") return me !== round.lead_id;
  return true;
}

/** Pure: seconds left on a Clue Me In clock (never below 0). */
export function secondsLeft(deadline: string | null, now: number): number {
  if (!deadline) return 0;
  return Math.max(0, Math.ceil((new Date(deadline).getTime() - now) / 1000));
}

/** Pure: a vote tally as rows, most votes first (ties by name). */
export function tallyRows(
  tally: Record<string, number>,
  nameOf: (pid: string) => string,
): { pid: string; name: string; votes: number }[] {
  return Object.entries(tally)
    .map(([pid, votes]) => ({ pid, name: nameOf(pid), votes }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}

/** Pure: "Amaka", "Amaka and Kofi", "Amaka, Kofi and Tobi". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return tx("{{join}} and {{names}}", { join: names.slice(0, -1).join(", "), names: names[names.length - 1] });
}

/** Pure: why Start is off, or null when a round can start. */
export function startBlocker(game: SquadGameId, players: number): string | null {
  const min = SQUAD_GAMES[game].min;
  return players >= min ? null : tx("{{label}} needs at least {{min}} players.", { label: SQUAD_GAMES[game].label, min });
}

/** What the call should do for this round, keyed by participant id (the
 *  game maps ids to call identities). See SquadStageContext. */
export type CuePlan = {
  mode: "reading" | "deciding" | "waiting" | "spotlight" | "hero";
  focus: string | null;
  faces: Record<string, { badge?: "in" | "thinking" | "reading"; picked?: boolean; dim?: boolean; ring?: boolean; tappable?: boolean }>;
  hint: string | null;
  /** Tapping a face casts (or changes) my vote. */
  vote: boolean;
  /** Tapping a face guesses who wrote the answer on screen (Who Said It). */
  guess?: boolean;
};

/** What this device knows that the round doesn't. */
export type CueLocal = {
  /** Imposter: I've tapped "Ready to vote". */
  ready?: boolean;
  /** Who Said It: my guess for the answer on screen. */
  guessPick?: string | null;
  /** Who Said It: I've guessed every answer and am reviewing them. */
  reviewing?: boolean;
  /** People with their first-round card open (participant ids). */
  reading?: string[];
};

const QUIET: CuePlan = { mode: "reading", focus: null, faces: {}, hint: null, vote: false };

/** Pure: how long the soft clock gives the stragglers, in seconds. */
export function softClockFor(round: Round): number {
  if (round.stage === "vote") return 20;
  if (round.stage === "guess") return 30;
  return 45;
}

/** Pure: the stage cue for a round. Faces are the ballot in the voting
 *  games; everyone shrinks to a strip while reading or writing; once you've
 *  moved the faces take over, marked in or still thinking; the reveal puts
 *  one face forward; the Clue Me In guesser stays big all round. */
export function stageCueFor(
  round: Round | null,
  mine: MyView | null,
  me: string | null,
  settingUp: boolean,
  local: CueLocal = {},
): CuePlan {
  if (!round || settingUp) return QUIET;
  if (round.stage === "revealed") {
    const r = (round.public.results ?? {}) as Record<string, unknown>;
    let focus: string | null = null;
    if (round.game === "most_likely") {
      const top = r.top as string[] | undefined;
      focus = top && top.length === 1 ? top[0] : null;
    } else if (round.game === "imposter") focus = (r.imposter as string) ?? null;
    else if (round.game === "spill_tea") focus = (r.winner as string) ?? null;
    else if (round.game === "heads_up") focus = (r.guesser as string) ?? null;
    return focus ? { ...QUIET, mode: "spotlight", focus } : QUIET;
  }
  if (round.game === "heads_up") {
    // Everyone watches the guesser; the guesser watches the room giving clues.
    return round.lead_id === me
      ? { ...QUIET, mode: "deciding", hint: tx("You're guessing. Listen to the squad.") }
      : { ...QUIET, mode: "hero", focus: round.lead_id };
  }

  const still = new Set(waitingOn(round));
  const expected = new Set([...still, ...round.submitted]);
  const reading = new Set(local.reading ?? []);
  const faces: CuePlan["faces"] = {};
  for (const p of round.players) {
    if (!expected.has(p)) faces[p] = {};
    else if (!still.has(p)) faces[p] = { badge: "in" };
    else faces[p] = { badge: reading.has(p) ? "reading" : "thinking" };
  }
  const turn = myTurn(round, me);
  const moved = me ? round.submitted.includes(me) : false;
  // Moved, or nothing for me to do this stage: the room takes over.
  const waiting = (hint: string): CuePlan => ({ mode: "waiting", focus: null, faces, hint, vote: false });

  if (round.stage === "vote") {
    if (round.game === "imposter" && turn && !moved && !local.ready) {
      // Talking first: the word fills the screen, voting waits for "Ready to vote".
      return { ...QUIET, faces };
    }
    for (const p of round.players) {
      const self = round.game === "imposter" && p === me;
      faces[p] = { ...faces[p], tappable: turn && !self, picked: mine?.my_move === p, dim: self };
    }
    const hint = moved
      ? tx("{{waitingLine}} Tap another face to change.", { waitingLine: waitingLine(round) })
      : round.game === "imposter"
        ? tx("Tap who you think it is.")
        : tx("Tap a face to vote. Only you see your pick.");
    return { mode: moved ? "waiting" : "deciding", focus: null, faces, hint, vote: turn };
  }

  if (round.game === "spill_tea" && round.lead_id) faces[round.lead_id] = { ...faces[round.lead_id], ring: true };

  if (round.stage === "guess" && turn && !moved && !local.reviewing) {
    for (const p of round.players) {
      faces[p] = { ...faces[p], tappable: p !== me, picked: p === local.guessPick, dim: p === me };
    }
    return { mode: "deciding", focus: null, faces, hint: tx("Tap who you think wrote it."), vote: false, guess: true };
  }

  if (round.stage === "answer" && round.game === "spill_tea" && me === round.lead_id) {
    return waiting(waitingLine(round, { judging: true }));
  }
  if (moved) return waiting(waitingLine(round));
  // Writing, reviewing or judging: the card needs the room; faces are a strip.
  return { ...QUIET, faces };
}

/** The verb each stage is waiting on, for `waitingLine`. */
const WAIT_VERB: Record<string, string> = {
  vote: "vote",
  answer: "answer",
  guess: "guess",
  pick: "pick",
};

/**
 * Pure: what the room is still waiting for — "Waiting for the others to
 * vote · 1 of 3."
 *
 * A bare count ("You're in · 1 of 3") says how many without ever saying
 * what for, which matters now that people arrive at a round at different
 * times: the first one in may be waiting on friends who are still
 * reading the last reveal. Said in the stage's own verb, because
 * answering a card and voting on one are different things to be waiting
 * for.
 */
export function waitingLine(round: Round, opts: { judging?: boolean } = {}): string {
  const still = waitingOn(round);
  const expected = still.length + round.submitted.length;
  const count = tx("{{submitted}} of {{expected}}", { submitted: round.submitted.length, expected });
  if (!still.length) return tx("That's everyone · {{countValue}}.", { countValue: count });
  // Whole sentences, one per verb, so each language can say it its own way.
  const wait = (
    {
      vote: tx("Waiting for the others to vote · {{countValue}}.", { countValue: count }),
      guess: tx("Waiting for the others to guess · {{countValue}}.", { countValue: count }),
      pick: tx("Waiting for the others to pick · {{countValue}}.", { countValue: count }),
    } as Record<string, string>
  )[WAIT_VERB[round.stage] ?? "answer"] ?? tx("Waiting for the others to answer · {{countValue}}.", { countValue: count });
  if (!opts.judging) return wait;
  return uiLocale() ? `${tx("👑 You're judging")} · ${wait}` : `👑 You're judging · ${wait[0].toLowerCase()}${wait.slice(1)}`;
}

/* ── Everyone moves at their own pace ───────────────────────────────── */

/**
 * The round you are on is yours to leave.
 *
 * George: "the next button should not force others to change... when
 * someone wants to take their time to click next because they've seen
 * the selections and are probably still thinking about them, don't sync
 * that next. They click next at their own pace."
 *
 * The server holding one round at a time is right — the card, the
 * answers and the reveal are shared, and a round cannot close until
 * everyone expected has answered it. What was wrong was this side
 * reading "the room's round" as "my screen": the first person to tap
 * Next dealt a new round, and everyone else's reveal was swept off the
 * table mid-sentence.
 *
 * So a device pins the round it is on, and reads the room's current
 * round against that pin:
 *
 *  - the same round: follow it through every stage, the reveal
 *    included. Answers stay in sync, which is the point of playing
 *    together;
 *  - the room is on a LATER round and I am reading a reveal: stay.
 *    "Next" lights up and takes me there when I am ready;
 *  - the room is on a later round and mine was never revealed: follow
 *    it. My card was skipped, or the stage was settled without me, so
 *    there is nothing left on this screen to read.
 *
 * One rule, all five games, because one engine deals all five. The twin
 * of mobile's `features/squad/squad_pacing.dart`.
 */
export type Pinned = {
  number: number;
  state: RoundState;
  /**
   * I have pressed Next on this round: take me onward the moment there
   * IS an onward.
   *
   * George: "had to click next twice on mobile. It said the next card is
   * dealt and waiting for you.. It should just go next.. That extra step
   * is unnecessary."
   *
   * Without this, "Next" had to mean one of two different things —
   * deal a card, or step onto one somebody else dealt — and the client
   * had to know which, from state that is a refetch behind. Press it
   * while the response is in flight and it pinned you back to the round
   * you had just left, so the second press did what the first appeared
   * to. One flag instead: a press says "done with this one", and
   * whatever arrives next is what you get.
   */
  done?: boolean;
};

export function nextPin(pin: Pinned | null, current: RoundState | null): Pinned | null {
  const here = current?.round;
  if (!current || !here) return null;
  const at = (s: RoundState): Pinned => ({ number: here.number, state: s });
  if (!pin) return at(current);
  // Asked to move on: anything newer will do, and nothing older counts.
  if (pin.done) return here.number > pin.number ? at(current) : pin;
  if (here.number === pin.number) return at(current);
  if (here.number < pin.number) return pin; // a stale read; the room can't go back
  return pin.state.round?.stage === "revealed" ? pin : at(current);
}

/** Pure: I'm done with this round. The next one the room has — or the
 *  next one dealt — is where I go. */
export function leaveRound(pin: Pinned | null): Pinned | null {
  return pin ? { ...pin, done: true } : pin;
}

/** Pure: is there already a round past the one I'm on, so pressing Next
 *  needs no card dealt? */
export function roomAhead(pin: Pinned | null, current: RoundState | null): boolean {
  const here = current?.round;
  return Boolean(pin && here && here.number > pin.number);
}

/* ── Question, options, button ───────────────────────────────────────── */

/**
 * Pure: the card's question, for the top of the stage.
 *
 * George: "for the games, try a distribution like Question (top area),
 * Options or main piece (middle area), Button (bottom area)." Imposter
 * and Clue Me In have no question to put there — what they hand you is
 * a secret word, which is the middle — so they say so rather than
 * leaving an empty band at the top.
 */
export function questionFor(round: Round): string | null {
  if (round.game === "imposter" || round.game === "heads_up") return null;
  return round.prompt?.text ?? null;
}

/** The one button at the bottom: what it says, what it sends, and
 *  whether it can be pressed yet. */
export type Submission = { label: string; value: unknown; ready: boolean };

/**
 * Pure: choose, then submit.
 *
 * George: "For the Most Likely game for instance, the selection process
 * should be choose and submit, to avoid accidental selections. Same for
 * web and mobile. See if this can be applied to other games that match
 * this."
 *
 * A tap used to BE the vote — one stray touch on a phone held sideways
 * and your answer was in, with the round possibly closing on it before
 * you knew. So a tap now picks, and the button at the bottom sends. The
 * server has always allowed a move to be changed until the stage
 * closes, so "Change my vote" is not a new power, just the honest name
 * for the one that was already there.
 *
 * Applies wherever a stage is "choose one of these": the votes, the
 * judge's pick, and the answer you type. Clue Me In is the exception
 * and keeps its instant taps — a 60-second clock is no place to ask for
 * confirmation, and "Got it" is a word you have already said out loud.
 */
export function submitFor(args: {
  round: Round;
  mine: MyView | null;
  me: string | null;
  /** The ballot pick this device is holding, not yet sent. */
  pick: string | null;
  /** Who Said It: the guesses in progress, and whether they're all in. */
  draft: Record<string, string>;
  guessable: { key: string }[];
  reviewing: boolean;
  /** Who Said It / the answer stage: what's in the box. */
  text: string;
  /** Imposter: "Ready to vote" has been tapped. */
  imposterReady: boolean;
}): Submission | null {
  const { round, mine, me, pick, draft, guessable, reviewing, text } = args;
  if (!myTurn(round, me)) return null;
  const sent = typeof mine?.my_move === "string" ? mine.my_move : null;

  if (round.stage === "vote") {
    // Imposter talks first; the ballot isn't up yet, so neither is this.
    if (round.game === "imposter" && !args.imposterReady && !sent) return null;
    const chosen = pick ?? sent;
    if (!chosen) return { label: tx("Submit"), value: null, ready: false };
    if (!sent) return { label: tx("Submit my vote"), value: chosen, ready: true };
    return chosen === sent
      ? { label: tx("Vote locked in"), value: chosen, ready: false }
      : { label: tx("Change my vote"), value: chosen, ready: true };
  }

  if (round.stage === "pick") {
    const chosen = pick ?? sent;
    if (!chosen) return { label: tx("Submit"), value: null, ready: false };
    if (!sent) return { label: tx("Lock in my pick"), value: chosen, ready: true };
    return chosen === sent
      ? { label: tx("Pick locked in"), value: chosen, ready: false }
      : { label: tx("Change my pick"), value: chosen, ready: true };
  }

  if (round.stage === "answer") {
    const body = text.trim();
    if (!sent) {
      return { label: tx("Send in secret"), value: body, ready: body.length > 0 };
    }
    return body && body !== sent
      ? { label: tx("Change my answer"), value: body, ready: true }
      : { label: tx("Answer sent"), value: body, ready: false };
  }

  if (round.stage === "guess") {
    // One answer at a time until they're all attributed; the button is
    // for the review pass over the lot.
    if (!reviewing) return null;
    const all = guessable.every((a) => draft[a.key]);
    return { label: tx("Lock in my guesses"), value: draft, ready: all };
  }

  return null;
}

/** Pure: who to poke (still thinking, not me), and the line for it. */
export function pokeLine(round: Round, me: string | null, nameOf: (pid: string) => string): { pids: string[]; label: string } | null {
  const pids = waitingOn(round).filter((p) => p !== me);
  return pids.length ? { pids, label: tx("Poke {{listNames}}", { listNames: listNames(pids.map(nameOf)) }) } : null;
}

/** Tonight's energy, remembered per room on this device. */
const ENERGY_KEY = (roomId: string) => `dr_squad_energy:${roomId}`;

export function readEnergy(roomId: string): Deck | null {
  try {
    const v = localStorage.getItem(ENERGY_KEY(roomId));
    return v === "mild" || v === "spicy" ? v : null;
  } catch {
    return null;
  }
}

export function saveEnergy(roomId: string, deck: Deck): void {
  try {
    localStorage.setItem(ENERGY_KEY(roomId), deck);
  } catch {
    /* private mode: it'll ask again next time */
  }
}

/* ───────────────── Learning a game ───────────────── */

/** The part you play this round. It decides your first-time card and the
 *  one line under the round header. */
export type SquadRole = "player" | "imposter" | "word" | "judge" | "writer" | "guesser" | "clue";

/** Pure: my role this round, or null when I'm not in it. */
export function roleFor(round: Round | null, mine: MyView | null, me: string | null): SquadRole | null {
  if (!round || !me || !round.players.includes(me) || !mine?.playing) return null;
  switch (round.game) {
    case "imposter":
      return mine.card?.imposter ? "imposter" : "word";
    case "spill_tea":
      return round.lead_id === me ? "judge" : "writer";
    case "heads_up":
      return round.lead_id === me ? "guesser" : "clue";
    default:
      return "player";
  }
}

export type RoleCard = { title: string; steps: { glyph: string; text: string }[]; score: string };

/** What each role needs to know the first time, in three lines. The full
 *  rules sit behind the ? (ActivityHelp). */
export const ROLE_CARDS: Record<string, RoleCard> = {
  "most_likely:player": {
    title: txMark("Most Likely To"),
    steps: [
      { glyph: "🃏", text: txMark("Read the card together.") },
      { glyph: "👆", text: txMark("Tap the friend who fits it best. Only you see your pick.") },
      { glyph: "🗳️", text: txMark("The reveal shows who the room chose, never who voted for whom.") },
    ],
    score: txMark("Vote with the room: 1 point"),
  },
  "who_said_it:player": {
    title: txMark("Who Said It"),
    steps: [
      { glyph: "✍️", text: txMark("Finish the line in secret.") },
      { glyph: "🔀", text: txMark("The answers come back shuffled, with no names.") },
      { glyph: "🕵️", text: txMark("Guess who wrote each one.") },
    ],
    score: txMark("Right guess: 1 point. Fool someone: 1 point"),
  },
  "imposter:imposter": {
    title: txMark("You're the imposter"),
    steps: [
      { glyph: "🤫", text: txMark("Everyone else knows a secret word. You don't.") },
      { glyph: "👂", text: txMark("Listen to the words before your turn.") },
      { glyph: "🎭", text: txMark("When it's your turn, say one word that blends in.") },
    ],
    score: txMark("Survive the vote: 2 points"),
  },
  "imposter:word": {
    title: txMark("You know the word"),
    steps: [
      { glyph: "🔑", text: txMark("Everyone knows the word except one imposter.") },
      { glyph: "🗣️", text: txMark("In the order shown, say one word about it, out loud.") },
      { glyph: "🕵️", text: txMark("Then tap the face you think is faking.") },
    ],
    score: txMark("Catch the imposter: 1 point each"),
  },
  "spill_tea:writer": {
    title: txMark("Spill the Tea"),
    steps: [
      { glyph: "✍️", text: txMark("Fill the blank in secret.") },
      { glyph: "👑", text: txMark("The judge reads every answer without names.") },
      { glyph: "🫖", text: txMark("They pick a favourite. The judge changes every round.") },
    ],
    score: txMark("Get picked: 1 point"),
  },
  "spill_tea:judge": {
    title: txMark("You're the judge"),
    steps: [
      { glyph: "⏳", text: txMark("Everyone else fills the blank. You wait.") },
      { glyph: "📜", text: txMark("Read their answers. Nobody's name is on them.") },
      { glyph: "👑", text: txMark("Tap your favourite.") },
    ],
    score: txMark("Whoever you pick gets 1 point"),
  },
  "heads_up:guesser": {
    title: txMark("You're guessing"),
    steps: [
      { glyph: "🙈", text: txMark("You can't see the words. The squad can.") },
      { glyph: "👂", text: txMark("They describe each word without saying it.") },
      { glyph: "📣", text: txMark("Shout your guesses. 60 seconds.") },
    ],
    score: txMark("1 point for every word you get"),
  },
  "heads_up:clue": {
    title: txMark("You're giving clues"),
    steps: [
      { glyph: "🗣️", text: txMark("Describe the word without saying it.") },
      { glyph: "✅", text: txMark("Tap Got it when they say it.") },
      { glyph: "⏭️", text: txMark("Tap Pass to skip a hard one. 60 seconds.") },
    ],
    score: txMark("The guesser gets 1 point a word"),
  },
};

export function roleCard(game: SquadGameId, role: SquadRole): RoleCard | null {
  return ROLE_CARDS[`${game}:${role}`] ?? null;
}

/** Pure: the reminder under the header, every round. Short enough to read
 *  while someone is talking. */
export function roleLine(round: Round, role: SquadRole | null, nameOf: (pid: string) => string): string | null {
  const lead = round.lead_id ? nameOf(round.lead_id) : "Someone";
  if (!role) {
    if (round.game === "spill_tea") return tx("👑 {{lead}} is judging this round.", { lead });
    if (round.game === "heads_up") return tx("🎯 {{lead}} is guessing this round.", { lead });
    return null;
  }
  switch (role) {
    case "player":
      if (round.game === "most_likely") return tx("👆 Tap who fits the card. Match the room to score.");
      return round.stage === "answer"
        ? tx("✍️ Finish the line. Nobody sees who wrote it.")
        : tx("🕵️ Guess who wrote each answer.");
    case "imposter":
      return tx("🤫 You don't know the word. Blend in.");
    case "word":
      return tx("🔑 One word each about it, then find the faker.");
    case "judge":
      return tx("👑 You're judging. Wait for their answers, then pick your favourite. Nobody knows who wrote what.");
    case "writer":
      return tx("✍️ Fill the blank. {{lead}} picks the best one without names.", { lead });
    case "guesser":
      return tx("🎯 You're guessing. Listen and shout.");
    case "clue":
      return tx("🗣️ Describe the word to {{lead}}. Don't say it.", { lead });
  }
}

/** Role cards this device has seen ("imposter:word"). Per browser, like the
 *  game intros: squads meet in the same room, but people switch rooms. */
const ROLE_SEEN_KEY = "dr:squad-role-seen:v1";

function readRoleSeen(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ROLE_SEEN_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

export function hasSeenRole(game: SquadGameId, role: SquadRole): boolean {
  return readRoleSeen().has(`${game}:${role}`);
}

export function markRoleSeen(game: SquadGameId, role: SquadRole): void {
  try {
    const seen = readRoleSeen();
    seen.add(`${game}:${role}`);
    localStorage.setItem(ROLE_SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    /* storage off: the card shows again next time */
  }
}

/* ───────────────── Reveals as moments ───────────────── */

/** One beat of a reveal: what the call shows, what it says, how long it
 *  holds before the next beat (0 on the last). */
export type Beat = {
  mode: CuePlan["mode"];
  focus: string | null;
  /** Faces with a gold ring (the drumroll, a tie). */
  ring?: string[];
  /** Gold words over the face in the spotlight, and big in the game panel. */
  caption: string | null;
  /** Who Said It: the answer this beat is about. */
  answer?: string;
  ms: number;
};

/** Pure: the reveal, beat by beat. The round already holds every result;
 *  this only decides the order people find out in. Votes stay anonymous:
 *  counts, never who picked whom. */
export function revealBeats(round: Round, me: string | null, nameOf: (pid: string) => string): Beat[] {
  const r = (round.public.results ?? {}) as Record<string, unknown>;
  const name = (pid: string) => (pid === me ? tx("You") : nameOf(pid));
  const tally = (r.tally ?? {}) as Record<string, number>;
  const cast = Object.values(tally).reduce((a, b) => a + b, 0);
  const lead: Beat = { mode: "waiting", focus: null, caption: tx("The votes are in…"), ms: 1100 };

  if (round.game === "most_likely") {
    const top = (r.top ?? []) as string[];
    if (!top.length) return [{ mode: "reading", focus: null, caption: tx("Nobody voted."), ms: 0 }];
    if (top.length > 1) return [lead, { mode: "waiting", focus: null, ring: top, caption: tx("A tie: {{listNames}}", { listNames: listNames(top.map(name)) }), ms: 0 }];
    const votes = tally[top[0]] ?? 0;
    const caption = cast > 1 && votes === cast ? tx("The room has spoken") : top[0] === me ? tx("{{votes}} of {{cast}} chose you", { votes, cast }) : tx("{{votes}} of {{cast}} chose {{who}}", { votes, cast, who: nameOf(top[0]) });
    return [lead, { mode: "spotlight", focus: top[0], caption, ms: 0 }];
  }

  if (round.game === "imposter") {
    const imp = String(r.imposter ?? "");
    const top = Object.entries(tally).filter(([, n]) => n === Math.max(0, ...Object.values(tally)) && n > 0);
    const accused = top.length === 1 ? top[0][0] : null;
    // The drumroll: a ring runs across the faces, twice round.
    const roll: Beat[] = [...round.players, ...round.players].map((p) => ({
      mode: "waiting",
      focus: null,
      ring: [p],
      caption: tx("The votes are in…"),
      ms: 260,
    }));
    const accuse: Beat = accused
      ? { mode: "spotlight", focus: accused, caption: accused === me ? tx("The squad accused you") : tx("The squad accused {{who}}", { who: nameOf(accused) }), ms: 1800 }
      : { mode: "waiting", focus: null, caption: tx("The squad couldn't agree"), ms: 1500 };
    const end: Beat = r.caught
      ? { mode: "spotlight", focus: imp, caption: tx("Caught 🥂"), ms: 0 }
      : { mode: "spotlight", focus: imp, caption: imp === me ? tx("You got away with it 😈") : tx("You got played. It was {{nameOf}}.", { nameOf: nameOf(imp) }), ms: 0 };
    return [...roll, accuse, end];
  }

  if (round.game === "who_said_it") {
    const per = (r.answers ?? {}) as Record<string, { author: string }>;
    const beats: Beat[] = (round.public.answers ?? [])
      .filter((a) => per[a.key])
      .map((a) => ({ mode: "spotlight", focus: per[a.key].author, caption: tx("{{name}} wrote it", { name: name(per[a.key].author) }), answer: a.key, ms: 3200 }));
    return [...beats, { mode: "reading", focus: null, caption: null, ms: 0 }];
  }

  if (round.game === "spill_tea") {
    const winner = r.winner ? String(r.winner) : null;
    if (!winner) return [{ mode: "reading", focus: null, caption: tx("No pick this time."), ms: 0 }];
    return [
      { mode: "waiting", focus: null, caption: tx("The judge has picked…"), ms: 1100 },
      { mode: "spotlight", focus: winner, caption: winner === me ? tx("You win the round") : tx("{{name}} wins the round", { name: name(winner) }), ms: 0 },
    ];
  }

  // heads_up
  const guesser = r.guesser ? String(r.guesser) : null;
  const got = Number(r.got ?? 0);
  if (!guesser) return [{ mode: "reading", focus: null, caption: null, ms: 0 }];
  return [{ mode: "spotlight", focus: guesser, caption: tx("{{name}} got {{count}} words", { count: got, name: name(guesser) }), ms: 0 }];
}

/** Pure: a reveal beat as a stage cue. */
export function beatCue(beat: Beat, round: Round): CuePlan {
  const faces: CuePlan["faces"] = {};
  for (const p of round.players) faces[p] = beat.ring?.includes(p) ? { ring: true } : {};
  return { mode: beat.mode, focus: beat.focus, faces, hint: beat.mode === "waiting" ? beat.caption : null, vote: false };
}

/**
 * Pure: did this failure mean somebody else got there first?
 *
 * A squad plays together, so two people reaching for the same thing at once
 * is ordinary rather than a fault — you tap on a screen that was a second
 * out of date and the server says the round already moved. The caller
 * refetches either way; this decides whether to call it a failure or just
 * say what happened. Dealing has read it as "join theirs" all along, by the
 * `round_in_progress` code; the actions taken once a round is open only ever
 * get the bare 409, which is why both shapes count.
 */
export function isRoundConflict(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  if (e.status === 409) return true;
  const detail = (e.body as { detail?: { error?: string } } | undefined)?.detail;
  return detail?.error === "round_in_progress";
}
