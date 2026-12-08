/**
 * Bookshelf rules: who has read what, and what a pasted link probably is.
 *
 * Progress is per person (`progress[userId]`), so "she finished it, I'm
 * halfway through" can be said. Rows written before that existed carry
 * only the shared `status`; they are read as-is with no data migration:
 * a missing entry is `todo` → not started, `done` → finished.
 *
 * Older mobile builds read only `status`, so every write keeps it in step:
 * "done" once everyone on the shelf has finished, "todo" otherwise.
 */
import type { PresenceState } from "@/lib/realtime/roomChannel";
import type { LinkPreview, PreviewKind } from "@/lib/linkPreview";
import { fallbackLinkTitle, isBookUrl } from "@/lib/linkPreview";
import { presenceSenderId } from "@/lib/partnerPresence";
import type { FridgeItem, FridgeItemKind, ShelfProgress } from "@/lib/roomWalls";

export const PROGRESS_ORDER: ShelfProgress[] = ["not_started", "in_progress", "done"];

/** Where `userId` is with `item`, reading old rows through their shared status. */
export function progressFor(item: FridgeItem, userId: string): ShelfProgress {
  return item.progress?.[userId] ?? (item.status === "done" ? "done" : "not_started");
}

/** Tapping your own face: not started → in progress → finished → not started. */
export function nextProgress(current: ShelfProgress): ShelfProgress {
  const i = PROGRESS_ORDER.indexOf(current);
  return PROGRESS_ORDER[(i + 1) % PROGRESS_ORDER.length] ?? "not_started";
}

/** The people an item's progress is about: you, and your partner once known. */
export function shelfPeople(viewerId: string, partnerId: string | null): string[] {
  return partnerId && partnerId !== viewerId ? [viewerId, partnerId] : [viewerId];
}

/**
 * The legacy shared status for a progress map. Finished only when at least
 * two people have entries and all of them are done: with one entry we can't
 * tell whether the other person has finished, and calling it done would move
 * it to their finished shelf on mobile.
 */
export function legacyStatus(progress: Record<string, ShelfProgress>): "todo" | "done" {
  const values = Object.values(progress);
  return values.length >= 2 && values.every((v) => v === "done") ? "done" : "todo";
}

/**
 * Set the viewer's progress on an item. The partner's current reading is
 * written down too, so it doesn't shift when `status` changes underneath it.
 */
export function withProgress(
  item: FridgeItem,
  viewerId: string,
  partnerId: string | null,
  next: ShelfProgress,
): FridgeItem {
  const progress: Record<string, ShelfProgress> = { ...(item.progress ?? {}) };
  for (const id of shelfPeople(viewerId, partnerId)) {
    if (!progress[id]) progress[id] = progressFor(item, id);
  }
  progress[viewerId] = next;
  return { ...item, progress, status: legacyStatus(progress) };
}

/** On the finished shelf: everyone done, or — before the partner is known — the shared status. */
export function isFinished(item: FridgeItem, viewerId: string, partnerId: string | null): boolean {
  if (!partnerId) return item.status === "done";
  return shelfPeople(viewerId, partnerId).every((id) => progressFor(item, id) === "done");
}

/**
 * The other person on the shelf. People who have already added or marked
 * things are durable members, so they win over whoever is in presence now.
 */
export function findPartnerId(
  viewerId: string,
  items: FridgeItem[],
  presence: PresenceState[],
): string | null {
  for (const item of items) {
    if (item.added_by && item.added_by !== viewerId) return item.added_by;
    for (const id of Object.keys(item.progress ?? {})) {
      if (id !== viewerId) return id;
    }
  }
  for (const p of presence) {
    const id = presenceSenderId(p);
    if (id && id !== viewerId && !id.startsWith("guest-")) return id;
  }
  return null;
}

/** Name and photo for a person on the shelf, from presence or what they added. */
export function shelfPerson(
  userId: string,
  items: FridgeItem[],
  presence: PresenceState[],
): { name: string | null; photoUrl: string | null } {
  const entry = presence.find((p) => presenceSenderId(p) === userId);
  const presenceName = entry ? (entry.display_name ?? entry.name) : null;
  const photo = entry && typeof entry.photo_url === "string" ? entry.photo_url : null;
  const fromItems = items.find((i) => i.added_by === userId && i.added_by_name)?.added_by_name;
  const name =
    (typeof presenceName === "string" && presenceName.trim()) || fromItems?.trim() || null;
  return { name, photoUrl: photo || null };
}

const WATCH_HOSTS = [
  "youtube.com",
  "youtu.be",
  "imdb.com",
  "netflix.com",
  "letterboxd.com",
  "primevideo.com",
  "disneyplus.com",
  "tv.apple.com",
  "vimeo.com",
];

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function sentenceCase(words: string): string {
  const s = words.trim().replace(/\s+/g, " ");
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * What to put on the shelf the instant a link is pasted, before the preview
 * lands: a title from the URL itself (Amazon's slug, a blog post's slug) and
 * a guess at the kind. Never just "amazon" when the URL says more.
 */
export function heuristicFromUrl(url: string): { title: string; kind: FridgeItemKind } {
  const host = hostOf(url);
  const kind: FridgeItemKind = isBookUrl(url)
    ? "book"
    : WATCH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
      ? "watch"
      : "link";
  let title = "";
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    const dp = segments.findIndex((s) => s === "dp" || s === "gp");
    const candidate =
      dp > 0 ? segments[dp - 1] : [...segments].reverse().find((s) => /[a-z].*-.*[a-z]/i.test(s));
    if (candidate && /-/.test(candidate)) {
      title = sentenceCase(
        decodeURIComponent(candidate)
          .replace(/\.(html?|php|aspx?)$/i, "")
          .replace(/[-_]+/g, " "),
      );
    }
  } catch {
    // Not a URL we can read — fall through to the host.
  }
  return { title: title || fallbackLinkTitle(url), kind };
}

/** The shelf's three kinds from the API's five. */
export function shelfKind(kind: PreviewKind | undefined, isBook = false): FridgeItemKind {
  if (isBook || kind === "book") return "book";
  if (kind === "film" || kind === "tv") return "watch";
  return "link";
}

/** Fold a preview that just landed into an item added a moment ago. */
export function enrichItem(item: FridgeItem, preview: LinkPreview): FridgeItem {
  // A bare "link" verdict never downgrades a book or watch guess from the URL.
  const kind = shelfKind(preview.kind, preview.is_book);
  return {
    ...item,
    title: preview.title?.trim() || item.title,
    author: item.author || preview.author || undefined,
    image: item.image || preview.image || undefined,
    kind: kind === "link" ? item.kind : kind,
  };
}
