import { tx, txMark, useLang } from "@/i18n/tx";
import { useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, Search } from "lucide-react";
import { ACTIVITY_TILES } from "@/lib/activityTiles";
import { SQUAD_GAMES, SQUAD_GAME_IDS, isSquadGame } from "@/lib/squadGames";
import { useTryRoom } from "@/lib/tryDemo";
import { cn } from "@/lib/utils";

/**
 * The lobby — the room's neutral state, and the first thing two people see.
 *
 * Three groups, in the order they matter:
 *   Room   things that persist between dates. Yours, not tonight's.
 *   Games  things you play together, turn by turn. Five up front and a
 *          door to the rest, so the grid is always full.
 *   More   things that run alongside the date rather than instead of it.
 *
 * Open Book and Closer sit in Games rather than a separate "Just Talk":
 * they are structured, turn-based activities, and the old split put two
 * question decks on the same footing as the entire games library.
 *
 * Photo Booth and Chaperon are deliberately absent. Photo Booth is a moment
 * you take during something else (it lives on the call), and Chaperon is a
 * setting, not an activity — it is in the tray and the room bar.
 */

/** `icon` is still on the wire from the room's tab list; the lobby uses
 *  the tile artwork instead — an emoji beside a title reads as filler. */
type LobbyTab = { id: string; label: string; icon?: string };

type GamePick = { id: string; line: string; minutes?: string };

/** Ordered lightest-first: the ones shown up front are the ones that ask
 *  least of two people who have only just sat down. */
const GAMES: GamePick[] = [
  // Squad games (only squad rooms carry these tabs, and none of the ones below).
  // The smallest group that can play goes up front, so nobody opens a game
  // only to hear it needs more people.
  // Read when shown, so the line follows the language.
  ...SQUAD_GAME_IDS.map((id) => ({
    id,
    line: SQUAD_GAMES[id].line,
    get minutes() {
      return tx("{{min}}+ players · {{minutes}}", { min: SQUAD_GAMES[id].min, minutes: tx(SQUAD_GAMES[id].minutes) });
    },
  })),
  { id: "this_or_that", line: txMark("Five snap choices, seven seconds each."), minutes: txMark("5–10 min") },
  { id: "2_truths", line: txMark("Three stories. One never happened."), minutes: txMark("10–15 min") },
  { id: "guacamole", line: txMark("Fast fingers, hidden bowls, loud sabotage."), minutes: txMark("2 min a batch") },
  { id: "rank_it", line: txMark("Order five things, then find the clash."), minutes: txMark("15–20 min") },
  { id: "one_has_to_go", line: txMark("Cut one. Guess theirs. Defend it."), minutes: txMark("10–15 min") },
  { id: "pick_a_door", line: txMark("The room dims before the question lands."), minutes: txMark("15–20 min") },
  { id: "truth_or_dare", line: txMark("They deal. You deliver. Warm to Bare."), minutes: txMark("15–20 min") },
  { id: "questions", line: txMark("Pick topics, not lists. Fifteen or twenty-one questions."), minutes: txMark("45–60 min") },
  { id: "the_36", line: txMark("The 36 questions, in stretches you can stop."), minutes: txMark("10 min per stretch") },
];

const WALL_IDS = ["vision_board", "fridge_notes", "bookshelf"];
/** Shared media. Chat used to live here; it is a drawer over the room
 *  now, because it runs alongside a date rather than instead of one. */
const MEDIA_IDS = ["watch", "dj"];
const FEATURED = 5;

/** One row in the lobby. Every item is the same card — a room fixture, a
 *  game and Chat all read as equally reachable, because they are. */
function LobbyCard({
  id,
  label,
  sub,
  onClick,
}: {
  id: string;
  label: string;
  /** A second, quieter line (a squad game's name under its mood). */
  sub?: string;
  onClick: () => void;
}) {
  const image = ACTIVITY_TILES[id];
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring group relative flex h-full min-h-[6.5rem] w-full items-end sm:min-h-[5.5rem] overflow-hidden rounded-2xl border border-primary/20 text-start transition hover:border-primary/45"
    >
      {image && (
        <img
          src={image}
          alt=""
          loading="lazy"
          aria-hidden
          className="absolute inset-0 h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-[1.06] group-hover:opacity-100"
        />
      )}
      {/* A scrim rather than a flat tint: the label sits at the bottom, so the
          darkness needs to be there and the picture can stay legible above. */}
      <span
        // The room's own dark, clearing early: the scrim
        // only has to carry the label at the bottom, not flatten the picture.
        className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/30 to-transparent"
        aria-hidden
      />
      <span className="relative flex w-full items-center gap-2.5 px-3.5 pb-3 pt-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body text-cream">{label}</span>
          {sub && <span className="block truncate text-label text-cream/65">{sub}</span>}
        </span>
        <ChevronRight
          className="hidden h-4 w-4 shrink-0 text-primary/80 sm:block transition group-hover:translate-x-0.5"
          aria-hidden
        />
      </span>
    </button>
  );
}

/** The door to the rest: no picture, so it reads as a door and not as one
 *  more game. */
function AllGamesCard({ line, onClick }: { line: string; onClick: () => void }) {
  useLang();
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring group flex h-full min-h-[6.5rem] w-full flex-col justify-between gap-2 rounded-2xl border border-primary/35 bg-primary/[0.07] px-3.5 pb-3 pt-3 text-start transition-colors hover:border-primary/60 hover:bg-primary/[0.12] sm:min-h-[5.5rem]"
    >
      <LayoutGrid className="h-[18px] w-[18px] text-primary" aria-hidden />
      <span className="flex w-full items-end gap-2.5">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body text-cream">{tx("All games")}</span>
          <span className="block truncate text-label text-cream/65">{line}</span>
        </span>
        <ChevronRight
          className="mb-0.5 hidden h-4 w-4 shrink-0 text-primary/80 sm:block transition group-hover:translate-x-0.5"
          aria-hidden
        />
      </span>
    </button>
  );
}

function Section({ title, across, children }: { title: string; across: number; children: React.ReactNode }) {
  return (
    // Groups share the height going spare, but never shrink under their own
    // cards: with `min-h-0` a phone squeezed each group to 130px and the
    // cards of one spilled over the next.
    <section className="flex shrink-0 grow flex-col gap-2.5">
      <h3 className="dr-eyebrow shrink-0 text-muted-foreground">{title}</h3>
      {/* Two across on a phone, up to three from `sm`. A row is always full:
          an odd last card takes the whole width on a phone, and a pair
          shares it on a desktop. */}
      <div
        className={cn(
          "grid grow auto-rows-fr grid-cols-2 gap-2.5 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2",
          across >= 3 ? "sm:grid-cols-3" : across === 2 ? "sm:grid-cols-2" : "sm:grid-cols-1",
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function ActivityLobby({
  tabs,
  onPick,
}: {
  tabs: LobbyTab[];
  onPick: (id: string) => void;
  /** Accepted for the caller's convenience but not read: which walls a room
   *  actually has is already decided upstream, and gating on it here hid the
   *  vision board in session rooms that do have one. */
  wallRoom?: boolean;
}) {
  useLang();
  const [allGames, setAllGames] = useState(false);
  const [query, setQuery] = useState("");
  const tryRoom = useTryRoom();

  const byId = new Map(tabs.map((t) => [t.id, t]));
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((t): t is LobbyTab => !!t);

  const walls = pick(WALL_IDS);
  const games = GAMES.filter((g) => byId.has(g.id));
  // A squad room's menu is moods ("Roast each other"), not game names.
  const squadRoom = games.some((g) => isSquadGame(g.id));
  const media = pick(MEDIA_IDS);
  // Even when every game fits up front, the full list is where each one says
  // what it is and how long it takes.
  const hasDoor = games.length > 2;

  // Match on the name AND the line: someone hunting "questions" should find
  // Open Book, whose name never says it.
  const q = query.trim().toLowerCase();
  const shown = q
    ? games.filter((g) => {
        const t = byId.get(g.id);
        return `${t?.label ?? ""} ${g.line}`.toLowerCase().includes(q);
      })
    : games;

  const start = (id: string) => {
    onPick(id);
    setAllGames(false);
    setQuery("");
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-y-auto px-4 pb-5 pt-7 sm:px-7 sm:pb-6 sm:pt-8">
      {/* A question, not a headline: the app font at title size, and not
          the one Playfair display moment. Serif italic at display size read
          as a pull-quote over what is really a prompt. */}
      <h2 className="mb-5 shrink-0 text-center text-title font-normal text-cream/85">
        {tx("What would you like to do today?")}
      </h2>

      <div className="flex shrink-0 grow flex-col gap-5">
        {walls.length > 0 && (
          <Section title={tx("Room")} across={walls.length}>
            {walls.map((t) => (
              <LobbyCard key={t.id} id={t.id} label={tx(t.label)} onClick={() => start(t.id)} />
            ))}
          </Section>
        )}

        {games.length > 0 && (
          <Section
            title={squadRoom ? tx("What are we feeling?") : tx("Games")}
            across={games.length + (hasDoor ? 1 : 0)}
          >
            {games.slice(0, FEATURED).map((g) => {
              const t = byId.get(g.id)!;
              return (
                <LobbyCard
                  key={g.id}
                  id={g.id}
                  label={isSquadGame(g.id) ? tx(SQUAD_GAMES[g.id].mood) : tx(t.label)}
                  sub={isSquadGame(g.id) ? tx(t.label) : undefined}
                  onClick={() => start(g.id)}
                />
              );
            })}
            {hasDoor && (
              <AllGamesCard
                line={
                  tryRoom
                    ? tx("All {{games}} to try", { games: games.length })
                    : games.length > FEATURED
                      ? tx("{{games}} to choose from", { games: games.length })
                      : tx("What each one is")
                }
                onClick={() => setAllGames(true)}
              />
            )}
          </Section>
        )}

        {media.length > 0 && (
          <Section title={tx("Media")} across={media.length}>
            {media.map((t) => (
              <LobbyCard key={t.id} id={t.id} label={tx(t.label)} onClick={() => start(t.id)} />
            ))}
          </Section>
        )}
      </div>

      {/* The full games list. Here — and only here — each one carries what it
          is and how long it takes, because this is where you actually choose
          between them. */}
      {allGames && (
        <div className="absolute inset-0 z-20 flex flex-col bg-background/90 p-5 backdrop-blur-md animate-fade-in sm:p-6">
          {/* Same shape as an activity's own header: back, then the name —
              with search on the true centre of the row. Three tracks rather
              than one flex run, so the field stays centred however wide the
              back-and-title group gets. */}
          <div className="mb-4 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex animate-in items-center gap-2 fade-in slide-in-from-left-3 duration-300">
              <button
                type="button"
                onClick={() => {
                  setAllGames(false);
                  setQuery("");
                }}
                aria-label={tx("Back to the lobby")}
                title={tx("Back")}
                className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-black/35 text-ondark/80 backdrop-blur-md transition hover:bg-black/55 hover:text-ondark"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="truncate text-label font-medium text-cream/85">{tx("Games")}</span>
            </div>

            <label className="relative flex w-[min(18rem,60vw)] items-center">
              <Search
                className="pointer-events-none absolute start-3 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tx("Search games")}
                aria-label={tx("Search games")}
                className="focus-ring h-8 w-full rounded-full border border-primary/[0.12] bg-primary/[0.04] ps-8 pe-3 text-label text-cream placeholder:text-muted-foreground"
              />
            </label>

            <span aria-hidden />
          </div>
          {/* Square, three across: nine of them need the room, and a square
              is what the tile artwork was drawn for. */}
          {shown.length === 0 ? (
            <p className="flex flex-1 items-center justify-center text-body text-muted-foreground">
              {tx("Nothing matches “{{query}}”.", { query })}
            </p>
          ) : (
          <ul
            aria-label={tx("All games")}
            className="grid min-h-0 flex-1 list-none auto-rows-min grid-cols-2 gap-2.5 overflow-y-auto p-0 sm:grid-cols-3"
          >
            {shown.map((g) => {
              const t = byId.get(g.id)!;
              const image = ACTIVITY_TILES[g.id];
              return (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => start(g.id)}
                    className="focus-ring group relative flex aspect-square w-full items-end overflow-hidden rounded-2xl border border-primary/20 text-start transition hover:border-primary/45"
                  >
                    {image && (
                      <img
                        src={image}
                        alt=""
                        loading="lazy"
                        aria-hidden
                        className="absolute inset-0 h-full w-full object-cover opacity-80 transition duration-500 group-hover:scale-[1.06] group-hover:opacity-100"
                      />
                    )}
                    <span
                      className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/30 to-transparent"
                      aria-hidden
                    />
                    <span className="relative flex w-full flex-col gap-0.5 p-3">
                      <span className="truncate text-body text-cream">{tx(t.label)}</span>
                      <span className="line-clamp-2 text-label leading-snug text-muted-foreground">
                        {tx(g.line)}
                      </span>
                      {g.minutes && (
                        <span className="mt-0.5 text-label" style={{ color: "var(--room-accent)" }}>
                          {tx(g.minutes)}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          )}
        </div>
      )}
    </div>
  );
}
