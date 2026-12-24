import { tx, useLang } from "@/i18n/tx";
import { useMemo, useState } from "react";
import { GripVertical, ListMusic, Play, Plus, Search, Trash2, X } from "lucide-react";

/** One entry in a room's list, whatever the activity. */
export type PlaylistEntry = {
  id: string;
  title: string;
  /** Who added it, the channel — whatever the activity has. */
  subtitle?: string | null;
  thumbnailUrl?: string | null;
};

/**
 * The room's list: find, add, arrange, play.
 *
 * George: "it makes the most sense to have a playlist manager... that
 * can have a plus for you to add, a search for you to find, and also
 * let you arrange list in order, and click something to play. When
 * something is already playing, it should prompt to confirm play now?
 * before playing. Let's have a similar behaviour on the web.. just
 * adapted to the web UI and UX."
 *
 * Adapted means a panel beside the video rather than a drawer over it:
 * on mobile the list has to take the screen because there is no room
 * for both, and here there is. The behaviour is the same — same list,
 * same four verbs, same question before interrupting.
 *
 * Two details that match mobile exactly:
 *
 * Search FILTERS, it does not reorder. A list you have arranged by hand
 * that rearranges itself when you type is not the same list — and
 * dragging while a filter is on would move something you cannot see, so
 * the handles come off while searching.
 *
 * The confirm is only for INTERRUPTING. Clicking something while the
 * room is mid-way through another thing changes what everyone is
 * watching, which should not be possible by accident; clicking when
 * nothing is playing just plays it, and clicking what is already on
 * asks nothing.
 */
export function PlaylistPanel({
  title,
  subtitle,
  entries,
  nowPlayingId,
  isPlaying,
  onPlay,
  onRemove,
  onReorder,
  onAdd,
  onClose,
  addLabel = "Add",
  searchHint = tx("Search the list"),
  emptyLine = tx("Nothing in the list yet."),
  confirmNoun = "watching",
}: {
  title: string;
  subtitle?: string;
  entries: PlaylistEntry[];
  nowPlayingId: string | null;
  isPlaying: boolean;
  onPlay: (entry: PlaylistEntry) => void;
  onRemove: (entry: PlaylistEntry) => void;
  onReorder: (next: PlaylistEntry[]) => void;
  onAdd: () => void;
  onClose?: () => void;
  addLabel?: string;
  searchHint?: string;
  emptyLine?: string;
  confirmNoun?: "watching" | "playing";
}) {
  useLang();
  const [query, setQuery] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [asking, setAsking] = useState<PlaylistEntry | null>(null);

  const searching = query.trim().length > 0;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) => e.title.toLowerCase().includes(q) || (e.subtitle ?? "").toLowerCase().includes(q),
    );
  }, [entries, query]);

  function click(entry: PlaylistEntry) {
    const interrupting = isPlaying && nowPlayingId != null && nowPlayingId !== entry.id;
    if (!interrupting) {
      onPlay(entry);
      return;
    }
    setAsking(entry);
  }

  function drop(to: number) {
    if (dragIdx != null && dragIdx !== to) {
      const next = [...entries];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(to, 0, moved);
      onReorder(next);
    }
    setDragIdx(null);
    setOverIdx(null);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start gap-2 px-4 pb-2 pt-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-serif text-title text-cream">
            <ListMusic className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            {title}
          </p>
          {subtitle && <p className="mt-0.5 text-label text-muted-foreground">{subtitle}</p>}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={tx("Close the list")}
            className="focus-ring -me-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-white/5 hover:text-cream"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <label className="relative mx-4 mb-3 flex items-center">
        <Search
          className="pointer-events-none absolute start-3 h-3.5 w-3.5 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchHint}
          aria-label={searchHint}
          className="focus-ring h-9 w-full rounded-full border border-primary/[0.12] bg-primary/[0.04] ps-8 pe-3 text-label text-cream placeholder:text-muted-foreground"
        />
      </label>

      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        {shown.length === 0 ? (
          <p className="px-4 py-8 text-center text-body text-muted-foreground">
            {searching ? tx("Nothing matches that.") : emptyLine}
          </p>
        ) : (
          <ul className="flex flex-col">
            {shown.map((entry, i) => {
              const now = entry.id === nowPlayingId;
              return (
                <li
                  key={entry.id}
                  draggable={!searching}
                  onDragStart={() => !searching && setDragIdx(i)}
                  onDragOver={(e) => {
                    if (searching) return;
                    e.preventDefault();
                    setOverIdx(i);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  onDrop={() => !searching && drop(i)}
                  className={[
                    "group flex items-center gap-2 rounded-xl px-2 py-1.5 transition",
                    now ? "bg-[color-mix(in_srgb,var(--room-accent)_8%,transparent)]" : "hover:bg-white/[0.04]",
                    overIdx === i && dragIdx != null ? "ring-1 ring-primary/40" : "",
                  ].join(" ")}
                >
                  {!searching && (
                    <GripVertical
                      className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground opacity-0 transition group-hover:opacity-100"
                      aria-hidden
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => click(entry)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start"
                  >
                    <span className="relative flex h-9 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black">
                      {entry.thumbnailUrl ? (
                        <img
                          // Decorative: the title is right beside it,
                          // so a screen reader announcing the same
                          // thing twice is noise.
                          alt=""
                          aria-hidden
                          src={entry.thumbnailUrl}
                          className="h-full w-full object-cover"
                          onError={(e) => (e.currentTarget.style.display = "none")}
                        />
                      ) : null}
                      {now && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                          <Play
                            className="h-3.5 w-3.5"
                            style={{ color: "var(--room-accent)" }}
                            aria-hidden
                          />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={[
                          "block truncate text-body text-cream",
                          now ? "font-semibold" : "",
                        ].join(" ")}
                      >
                        {entry.title}
                      </span>
                      {entry.subtitle && (
                        <span className="block truncate text-label text-muted-foreground">
                          {entry.subtitle}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(entry)}
                    aria-label={tx("Remove {{title}}", { title: entry.title })}
                    className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition hover:text-cream group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-white/[0.06] p-3">
        <button
          type="button"
          onClick={onAdd}
          className="focus-ring flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-body font-semibold text-primary-foreground transition hover:opacity-90"
          style={{ backgroundColor: "var(--room-accent)" }}
        >
          <Plus className="h-4 w-4" />
          {addLabel}
        </button>
      </div>

      {asking && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-fade-in"
          onClick={() => setAsking(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-card p-5 shadow-2xl animate-scale-in"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-confirm"
          >
            <p id="playlist-confirm" className="font-serif text-title text-cream">
              {tx("Play now?")}
            </p>
            <p className="mt-1.5 text-body text-muted-foreground">
              {confirmNoun === "watching" ? tx("This stops what the room is watching and starts “{{title}}” for everyone.", { title: asking.title }) : tx("This stops what the room is playing and starts “{{title}}” for everyone.", { title: asking.title })}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  onPlay(asking);
                  setAsking(null);
                }}
                className="focus-ring w-full rounded-full py-2.5 text-body font-semibold text-primary-foreground transition hover:opacity-90"
                style={{ backgroundColor: "var(--room-accent)" }}
              >
                {tx("Play now")}
              </button>
              <button
                type="button"
                onClick={() => setAsking(null)}
                className="focus-ring w-full rounded-full border border-white/20 py-2 text-body text-muted-foreground transition hover:bg-white/5 hover:text-cream"
              >
                {confirmNoun === "watching" ? tx("Keep watching") : tx("Keep playing")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
