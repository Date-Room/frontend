import { tx, txMark, useLang } from "@/i18n/tx";
import { Clock, X } from "lucide-react";
import { useHelpNow } from "@/lib/activityHelpNow";
import { getGameHero } from "@/lib/stagecraft/gameVisuals";

/**
 * Per-activity copy — used for pre-game intros and the in-game ? help panel.
 * Intros teach the whole flow before anyone acts; help tracks the live step.
 */

type HelpStep = { glyph: string; name: string; text: string };
type HelpContent = {
  title: string;
  tagline: string;
  steps: HelpStep[];
  note?: string;
  /** Honest time hint for the intro card */
  minutes?: string;
  /** Primary CTA on the intro */
  startLabel?: string;
};

const ACTIVITY_HELP: Record<string, HelpContent> = {
  pick_a_door: {
    title: txMark("Pick a Door"),
    tagline: txMark("Choose blind. Answer what's behind it."),
    minutes: txMark("≈ 15–20 min"),
    startLabel: txMark("Open the doors"),
    steps: [
      { glyph: "🚪", name: txMark("Pick a door"), text: txMark("Three doors, no clues. Tap one and wait for it to lock.") },
      { glyph: "💬", name: txMark("First door opens"), text: txMark("Whoever picked first reads their question and answers it out loud.") },
      { glyph: "🔁", name: txMark("Second door opens"), text: txMark("Then the other door swings open and it's the other person's turn.") },
      { glyph: "📜", name: txMark("What stayed shut"), text: txMark("A door nobody picked stays closed. Its question keeps for another date.") },
    ],
    note: txMark("Pick the same door and you answer it together."),
  },
  this_or_that: {
    title: txMark("This or That"),
    tagline: txMark("Pick fast. Guess theirs."),
    minutes: txMark("≈ 5–10 min"),
    startLabel: txMark("Start the run"),
    steps: [
      { glyph: "✋", name: txMark("Pick your side"), text: txMark("Two options. Tap the one you want before the 7 seconds run out.") },
      { glyph: "👀", name: txMark("Guess their side"), text: txMark("Before it shows, tap the side you think your date chose.") },
      { glyph: "✨", name: txMark("The reveal"), text: txMark("Their side lights up. Same side or split — both are interesting.") },
      { glyph: "📊", name: txMark("The board"), text: txMark("At the end: how often you matched, and how often you guessed each other right.") },
    ],
  },
  one_has_to_go: {
    title: txMark("One Has To Go"),
    tagline: txMark("Cut one. Guess theirs. Defend it."),
    minutes: txMark("≈ 10–15 min"),
    startLabel: txMark("Deal the table"),
    steps: [
      { glyph: "✂️", name: txMark("Cut one"), text: txMark("Four things. Tap the one you'd get rid of forever — your cut is secret for now.") },
      { glyph: "👀", name: txMark("Guess their cut"), text: txMark("Tap the one you think your date got rid of.") },
      { glyph: "🃏", name: txMark("The reveal"), text: txMark("Both cuts fall off the table. Guessing right earns you a read — a point for knowing them well.") },
      { glyph: "💬", name: txMark("Defend it"), text: txMark("Say out loud why yours had to go. That's the fun part.") },
    ],
  },
  "2_truths": {
    title: txMark("Two Truths & a Lie"),
    tagline: txMark("Spot the lie. Dare to bet on it."),
    minutes: txMark("≈ 10–15 min"),
    startLabel: txMark("Start a round"),
    steps: [
      { glyph: "✍️", name: txMark("Write & mark"), text: txMark("One of you writes two true things and one made-up one, marks the lie, and seals them.") },
      { glyph: "👂", name: txMark("Read theirs"), text: txMark("The other sees the three statements land one at a time.") },
      { glyph: "✋", name: txMark("Press one"), text: txMark("You get ONE press — like a detective pressing for the truth: pick a statement and your date must say more about it, out loud.") },
      { glyph: "🎯", name: txMark("Bet & accuse"), text: txMark("Choose your bet: 1 point plays it safe, 2 points means a wrong guess hands 2 to the liar. Then tap the statement you think is the lie.") },
      { glyph: "✨", name: txMark("The flip"), text: txMark("The true ones seal green, then the lie turns over. Swap roles next round.") },
    ],
  },
  truth_or_dare: {
    title: txMark("Truth or Dare"),
    tagline: txMark("Your date deals. You deliver."),
    minutes: txMark("≈ 15–20 min"),
    startLabel: txMark("Start the night"),
    steps: [
      { glyph: "🃏", name: txMark("They deal"), text: txMark("Your date picks truth or dare FOR you — you never choose your own card.") },
      { glyph: "✋", name: txMark("Take, double or burn"), text: txMark("Take it for 1 token. Double it for 2. Or burn it — throw the card away (you can only burn twice a night).") },
      { glyph: "💬", name: txMark("Say it out loud"), text: txMark("Do the dare or answer the truth, out loud, on camera.") },
      { glyph: "⚖️", name: txMark("The ruling"), text: txMark("Your date decides: delivered, or dodged (a dodge means you wriggled out of really answering).") },
      { glyph: "🔒", name: txMark("The vault"), text: txMark("Burned and dodged cards aren't gone — they come back at the end of the night to talk about.") },
    ],
  },
  guacamole: {
    title: txMark("Guacamole Panic"),
    tagline: txMark("Race the bowl. Watch their face."),
    minutes: txMark("≈ 2 min a batch"),
    startLabel: txMark("Go to the kitchen"),
    steps: [
      { glyph: "🥑", name: txMark("Match the button"), text: txMark("Ingredients fly in. Each wants ONE button: chop, smash, squeeze or stir. Wrong press = splat.") },
      { glyph: "⏱️", name: txMark("Beat the clock"), text: txMark("75 seconds, same ingredients on both screens. Fill your bowl faster.") },
      { glyph: "👀", name: txMark("Peek if you dare"), text: txMark("Their bowl is hidden — their face is the progress bar. Peeking freezes YOUR cooking, and they get told.") },
      { glyph: "😈", name: txMark("The lime steal"), text: txMark("Once a batch you can steal their lime — it freezes them 3 seconds, loudly. They can do it to you too.") },
    ],
  },
  rank_it: {
    title: txMark("Rank It"),
    tagline: txMark("Order five things. Compare."),
    minutes: txMark("≈ 15–20 min"),
    startLabel: txMark("Start ranking"),
    steps: [
      { glyph: "↕️", name: txMark("Put them in order"), text: txMark("Drag five things into YOUR order, best at the top. Your date can't see yours.") },
      { glyph: "🔒", name: txMark("Lock it in"), text: txMark("When you're happy, lock it. The reveal waits until you've both locked.") },
      { glyph: "✨", name: txMark("The reveal"), text: txMark("Both orders show side by side, and the board flips between them.") },
      { glyph: "💬", name: txMark("Talk the gap"), text: txMark("The item you disagree on most gets highlighted. Tell each other why — that's the point.") },
    ],
  },
  questions: {
    title: txMark("Open Book"),
    tagline: txMark("Draft topics. The night deepens."),
    minutes: txMark("≈ 45–60 min"),
    startLabel: txMark("Open the book"),
    steps: [
      { glyph: "🌙", name: txMark("Choose the night"), text: txMark("Pick how long: 15 or 21 questions.") },
      { glyph: "🗂️", name: txMark("Claim topics"), text: txMark("Take turns claiming topics — each one deals three questions, easy to deep.") },
      { glyph: "✍️", name: txMark("Write one & veto"), text: txMark("You each write one question of your own. Writing also lets you veto — throw out — one topic your date chose.") },
      { glyph: "💬", name: txMark("Answer & rule"), text: txMark("You answer the cards your date picked. Say \"That's my answer\", and they rule it: answered, half of it, or dodged (dodged = you slipped around the real question).") },
    ],
    note: txMark("Rulings are noticing, not scoring. Dodged and passed questions come back at the end."),
  },
  the_36: {
    title: txMark("Closer"),
    tagline: txMark("The 36 questions, one stretch at a time."),
    minutes: txMark("≈ 10 min per stretch"),
    startLabel: txMark("Begin closer"),
    steps: [
      { glyph: "🎚️", name: txMark("Pick a stretch"), text: txMark("Commit to 3, 6 or 12 questions — never all 36 at once. Stopping saves your place.") },
      { glyph: "💬", name: txMark("Answer in turns"), text: txMark("You both answer each question out loud. Say \"That's my answer\" when you're done.") },
      { glyph: "⚖️", name: txMark("They rule it"), text: txMark("Your date rules what they heard: answered, half of it, or dodged. It's noticing, not scoring.") },
      { glyph: "📝", name: txMark("Keep one line"), text: txMark("After each stretch, you each save one line you heard from the other.") },
    ],
    note: txMark("The night can end with four minutes of quiet eye contact. It unlocks after six questions."),
  },
  watch: {
    title: txMark("Watch Together"),
    tagline: txMark("Same video, same second."),
    minutes: txMark("A film's worth"),
    startLabel: txMark("Start watching"),
    steps: [
      { glyph: "🔗", name: txMark("Paste a link"), text: txMark("A YouTube link, or a direct video file link (.mp4) for something of your own.") },
      { glyph: "▶️", name: txMark("Play together"), text: txMark("Play, pause and skip from the bottom bar — both screens stay in step.") },
    ],
  },
  dj: {
    title: txMark("Music"),
    tagline: txMark("One playlist, both rooms."),
    minutes: txMark("As long as you like"),
    startLabel: txMark("Open the playlist"),
    steps: [
      { glyph: "🔗", name: txMark("Add songs"), text: txMark("Paste YouTube, SoundCloud or Spotify links — they join a shared list.") },
      { glyph: "▶️", name: txMark("Play together"), text: txMark("Anyone can play, pause, skip or reorder. It keeps playing while you do other things.") },
      { glyph: "💾", name: txMark("Save the list"), text: txMark("The Playlists menu saves this list to your account for any future room.") },
    ],
  },
  chat: {
    title: txMark("Chat"),
    tagline: txMark("A side chat while you play."),
    startLabel: txMark("Open chat"),
    steps: [{ glyph: "💬", name: txMark("Type away"), text: txMark("Just between the two of you.") }],
  },
  room_details: {
    title: txMark("Room"),
    tagline: txMark("Invite people and set the mood."),
    startLabel: txMark("Got it"),
    steps: [
      { glyph: "✉️", name: txMark("Invite"), text: txMark("Copy the Room ID + Passcode, or the invite link.") },
      { glyph: "🎨", name: txMark("Set the mood"), text: txMark("Pick a background — it also sets the room's colour.") },
    ],
  },
  vision_board: {
    title: txMark("Vision Board"),
    tagline: txMark("Collect the life you're dreaming up."),
    startLabel: txMark("Open the board"),
    steps: [
      { glyph: "📌", name: txMark("Add a dream"), text: txMark("Type a caption, add a photo if you like, then Add.") },
      { glyph: "⭐", name: txMark("Pin the big ones"), text: txMark("Pin up to 2 — they float on the room.") },
    ],
  },
  fridge_notes: {
    title: txMark("Sticky Notes"),
    tagline: txMark("Little notes that stay up between calls."),
    startLabel: txMark("Open the notes"),
    steps: [
      { glyph: "📝", name: txMark("Leave a note"), text: txMark("Write it and tap Add — it stays for both of you.") },
      { glyph: "👋", name: txMark("Greet on entry"), text: txMark("Tick it to show a note first when they arrive.") },
    ],
  },
  bookshelf: {
    title: txMark("Bookshelf"),
    tagline: txMark("Things to read, watch and share, kept for later."),
    startLabel: txMark("Browse the shelf"),
    steps: [
      { glyph: "📚", name: txMark("Add something"), text: txMark("A book, a link, or something to watch.") },
      { glyph: "✅", name: txMark("Mark it done"), text: txMark("Tick things off as you get to them.") },
    ],
  },
  // Squad games. No intro gate (the first card is dealt at once and each
  // player gets a card for their own role, see SquadRoleCard); this is the
  // full rulebook behind the ? button.
  most_likely: {
    title: txMark("Most Likely To"),
    tagline: txMark("Point at your friends. Everyone votes at once."),
    minutes: txMark("2 min a card"),
    steps: [
      { glyph: "🃏", name: txMark("Read the card"), text: txMark("Everyone sees the same card: who is most likely to...?") },
      { glyph: "👆", name: txMark("Tap a face"), text: txMark("Tap the friend who fits it best. You can pick yourself. Only you see your pick.") },
      { glyph: "🗳️", name: txMark("The reveal"), text: txMark("The room's choice steps forward. Nobody sees who voted for whom.") },
      { glyph: "🏆", name: txMark("Scoring"), text: txMark("Vote with the room and you get a point.") },
    ],
    note: txMark("Needs 3 players or more."),
  },
  who_said_it: {
    title: txMark("Who Said It"),
    tagline: txMark("Finish the line. Then guess whose answer is whose."),
    minutes: txMark("5 min a card"),
    steps: [
      { glyph: "✍️", name: txMark("Finish the line"), text: txMark("Everyone writes an answer in secret.") },
      { glyph: "🔀", name: txMark("Shuffled"), text: txMark("The answers come back mixed up, with no names.") },
      { glyph: "🕵️", name: txMark("Guess the authors"), text: txMark("Say who wrote each one, then lock in your guesses.") },
      { glyph: "🏆", name: txMark("Scoring"), text: txMark("A point for every right guess, and a point every time your answer fools someone.") },
    ],
    note: txMark("Needs 3 players or more."),
  },
  imposter: {
    title: txMark("Imposter"),
    tagline: txMark("Everyone knows the word but one."),
    minutes: txMark("5 min a round"),
    steps: [
      { glyph: "🔑", name: txMark("The word"), text: txMark("Everyone gets the secret word except one person: the imposter.") },
      { glyph: "🗣️", name: txMark("One word each"), text: txMark("Go round in the order shown. Each of you says one word about it, out loud.") },
      { glyph: "🕵️", name: txMark("Vote"), text: txMark("Tap the face you think is faking.") },
      { glyph: "🏆", name: txMark("Scoring"), text: txMark("Catch the imposter and everyone else gets a point. If the imposter survives, they get 2.") },
    ],
    note: txMark("Needs 3 players or more. With three, everyone gives two clues."),
  },
  spill_tea: {
    title: txMark("Spill the Tea"),
    tagline: txMark("Fill the blank. The judge picks the best."),
    minutes: txMark("4 min a card"),
    steps: [
      { glyph: "👑", name: txMark("One judge"), text: txMark("Each round one of you judges. It moves round the room.") },
      { glyph: "✍️", name: txMark("Fill the blank"), text: txMark("Everyone else writes an answer in secret.") },
      { glyph: "🫖", name: txMark("The pick"), text: txMark("The judge reads them all and picks a favourite, without knowing who wrote what.") },
      { glyph: "🏆", name: txMark("Scoring"), text: txMark("The answer the judge picks gets a point.") },
    ],
    note: txMark("Needs 3 players or more."),
  },
  heads_up: {
    title: txMark("Clue Me In"),
    tagline: txMark("One of you guesses, the squad gives clues."),
    minutes: txMark("1 min a round"),
    steps: [
      { glyph: "🎯", name: txMark("One guesser"), text: txMark("Each round one of you guesses and can't see the words. It moves round the room.") },
      { glyph: "🗣️", name: txMark("Give clues"), text: txMark("Everyone else sees the word. Describe it without saying it.") },
      { glyph: "✅", name: txMark("Got it or Pass"), text: txMark("Tap Got it when they say it, or Pass to skip the word. 60 seconds.") },
      { glyph: "🏆", name: txMark("Scoring"), text: txMark("The guesser gets a point for every word.") },
    ],
    note: txMark("Needs 2 players or more."),
  },
};

/** Only games get the pre-game intro gate. Utilities (Watch, Music, Chat)
 *  and the walls open straight onto what they do — a "Start" screen every
 *  time you flip back to Chat is a tap tax, not an explainer. Their help
 *  stays one tap away on the ? button. */
const INTRO_SKIP = new Set([
  "lobby",
  "room_details",
  "watch",
  "dj",
  "chat",
  "vision_board",
  "fridge_notes",
  "bookshelf",
  // Squad games deal the first card straight away; each player's role card
  // does the teaching inside the game (SquadRoleCard).
  "most_likely",
  "who_said_it",
  "imposter",
  "spill_tea",
  "heads_up",
]);

export function hasActivityHelp(id: string): boolean {
  return id in ACTIVITY_HELP;
}

export function shouldShowGameIntro(id: string): boolean {
  return hasActivityHelp(id) && !INTRO_SKIP.has(id);
}

/** Activities whose intro this browser has already shown and dismissed.
 *
 *  Kept per browser rather than per room on purpose: session rooms are new
 *  for every date, so a per-room memory would show the card again on every
 *  date — which is the thing it is meant to stop. Once you have read how a
 *  game works, the ? in the stage header is where it lives. */
const INTRO_SEEN_KEY = "dr:intro-seen:v1";

function readIntroSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(INTRO_SEEN_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    // Private mode / disabled storage — nothing remembered, so the intro
    // shows. Better a repeated card than a swallowed explanation.
    return new Set();
  }
}

export function hasSeenGameIntro(id: string): boolean {
  return readIntroSeen().has(id);
}

export function markGameIntroSeen(id: string): void {
  try {
    const seen = readIntroSeen();
    if (seen.has(id)) return;
    seen.add(id);
    localStorage.setItem(INTRO_SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    /* storage unavailable — the card just shows again next time */
  }
}

function HelpShell({
  id,
  onDismiss,
  dismissLabel,
  secondaryAction,
  mode,
}: {
  id: string;
  onDismiss: () => void;
  dismissLabel: string;
  secondaryAction?: { label: string; onClick: () => void };
  mode: "intro" | "help";
}) {
  useLang();
  const help = ACTIVITY_HELP[id];
  const now = useHelpNow(mode === "help" ? id : null);
  const hero = getGameHero(id);
  if (!help) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-fade-in"
      onClick={mode === "intro" ? undefined : onDismiss}
    >
      <div
        className="dr-help-modal dr-game-intro flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby={`game-intro-title-${id}`}
        aria-modal="true"
      >
        {hero && (
          <div className="dr-help-modal__hero relative h-32 shrink-0 overflow-hidden sm:h-36">
            <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${hero})` }} aria-hidden />
            <div className="absolute inset-0 bg-gradient-to-t from-card via-card/75 to-card/20" aria-hidden />
          </div>
        )}
        <div className="flex items-start justify-between gap-4 px-7 pb-1 pt-6">
          <div className="min-w-0">
            <h2 id={`game-intro-title-${id}`} className="font-serif text-display text-cream">
              {tx(help.title)}
            </h2>
            <p className="mt-1.5 text-body text-muted-foreground">{tx(help.tagline)}</p>
            {mode === "intro" && help.minutes && (
              <p
                className="dr-eyebrow mt-2 flex items-center gap-1.5"
                style={{ color: "var(--room-accent)" }}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden />
                {tx(help.minutes)}
              </p>
            )}
          </div>
          {mode === "help" && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={tx("Close")}
              className="-me-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-white/5 hover:text-cream"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-7 py-5">
          {mode === "intro" ? (
            <p className="dr-eyebrow mb-3 text-muted-foreground">
              {tx("How it works")}
            </p>
          ) : now ? (
            <p
              className="dr-help-now dr-eyebrow mb-4 rounded-xl px-3 py-2"
              style={{
                color: "var(--room-accent)",
                backgroundColor: "color-mix(in srgb, var(--room-accent) 14%, transparent)",
                border: "1px solid color-mix(in srgb, var(--room-accent) 45%, transparent)",
              }}
              aria-live="polite"
            >
              {tx("Right now: {{now}}", { now: now.now })}
            </p>
          ) : null}

          <ol className="space-y-3">
            {help.steps.map((s, i) => {
              const current = mode === "help" && now != null && now.step === i;
              const firstUp = mode === "intro" && i === 0;
              return (
                <li
                  key={tx(s.name)}
                  className={[
                    "dr-help-step rounded-xl border p-4 transition",
                    current
                      ? "dr-help-step--current border-[color-mix(in_srgb,var(--room-accent)_70%,transparent)] bg-[color-mix(in_srgb,var(--room-accent)_8%,transparent)]"
                      : firstUp
                        ? "border-white/[0.08] bg-white/[0.03]"
                        : "border-transparent bg-white/[0.02]",
                  ].join(" ")}
                  style={{ animationDelay: `${80 + i * 60}ms` }}
                >
                  {/* Glyph in its own column so the body aligns under the
                      name by construction — the old fixed `pl-` indent had to
                      be re-guessed every time the glyph changed size. */}
                  <div className="flex gap-3.5">
                    <span
                      className="dr-help-step__glyph flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-body"
                      aria-hidden
                    >
                      {mode === "intro" ? i + 1 : s.glyph}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {/* The step name is a lead-in, not a section heading —
                            at `title` it shouted over the sentence beneath it.
                            Same size as the body, carried by weight instead. */}
                        <p className="min-w-0 flex-1 text-body font-semibold text-cream">{tx(s.name)}</p>
                        {current && (
                          <span
                            className="dr-eyebrow shrink-0 rounded-full px-2 py-0.5"
                            style={{
                              color: "var(--room-accent)",
                              border: "1px solid color-mix(in srgb, var(--room-accent) 50%, transparent)",
                            }}
                          >
                            {tx("you are here")}
                          </span>
                        )}
                        {firstUp && (
                          <span className="dr-eyebrow shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-muted-foreground">
                            {tx("First up")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-body text-cream/75">{tx(s.text)}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {help.note && (
            <p className="mt-5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-body leading-relaxed text-muted-foreground">
              {tx(help.note)}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2.5 border-t border-white/[0.06] px-7 pb-6 pt-5">
          <button
            type="button"
            onClick={onDismiss}
            className="focus-ring w-full rounded-full py-3 text-body font-semibold text-primary-foreground transition hover:opacity-90"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            {tx(dismissLabel)}
          </button>
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="focus-ring w-full rounded-full border border-white/20 py-2.5 text-body text-muted-foreground transition hover:bg-white/5 hover:text-cream"
            >
              {tx(secondaryAction.label)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Pre-game intro — read the rules, then choose to start or go back. */
export function GameIntro({
  id,
  onStart,
  onBack,
  backLabel = tx("Not now"),
}: {
  id: string;
  onStart: () => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  useLang();
  const help = ACTIVITY_HELP[id];
  if (!help) return null;
  return (
    <HelpShell
      id={id}
      mode="intro"
      onDismiss={onStart}
      dismissLabel={help.startLabel ?? "Start"}
      secondaryAction={onBack ? { label: backLabel, onClick: onBack } : undefined}
    />
  );
}

/** In-game help — live “right now” line + step pin; opened from ? in the stage header. */
export function ActivityHelp({ id, onClose }: { id: string; onClose: () => void }) {
  if (!ACTIVITY_HELP[id]) return null;
  return <HelpShell id={id} mode="help" onDismiss={onClose} dismissLabel={tx("Okay")} />;
}
