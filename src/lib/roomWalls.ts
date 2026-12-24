/**
 * Persistent-room wall features — vision board, fridge/bookshelf, pinned notes.
 * Durable state lives in activity rows: vision_board, fridge, pinned_note.
 */


export type VisionMediaType = "image" | "pdf" | "none";

/**
 * A pointer that moves less than this between down and up is a tap (open the
 * item), not a drag (arrange it).
 */
export const DRAG_THRESHOLD_PX = 8;

/** True when a press-and-release travelled too little to count as a drag. */
export function isTapNotDrag(dxPx: number, dyPx: number): boolean {
  return Math.hypot(dxPx, dyPx) < DRAG_THRESHOLD_PX;
}

/** A downward swipe at least this long (px), and mostly vertical, closes the lightbox. */
export const SWIPE_CLOSE_PX = 80;

/** True when a pointer travelled far enough, mostly downwards, to dismiss. */
export function isSwipeDown(dxPx: number, dyPx: number): boolean {
  return dyPx >= SWIPE_CLOSE_PX && Math.abs(dxPx) < dyPx * 0.6;
}

export type VisionBoardItem = {
  id: string;
  image_url: string;
  caption: string;
  x: number;
  y: number;
  width: number;
  /** Canvas height % — defaults from shape when omitted. */
  height?: number;
  shape: "rect" | "circle";
  z: number;
  /** Tailwind gradient classes when no image is set. */
  gradient?: string;
  /** Attached media kind — inferred from URL when omitted. */
  media_type?: VisionMediaType;
  /** Original filename for uploads (PDFs, etc.). */
  filename?: string;
  added_by?: string;
  added_by_name?: string;
  /** Pinned onto the room stage — pops out as a draggable card (max 2). */
  pinned?: boolean;
  /** Viewers who've acknowledged this item (via the welcome-back gate). */
  seen_by?: string[];
};

export type VisionBoardState = {
  items: VisionBoardItem[];
};

export type FridgeItemKind = "book" | "link" | "watch";

/** Where one person is with a shelf item. */
export type ShelfProgress = "not_started" | "in_progress" | "done";

export type FridgeItem = {
  id: string;
  kind: FridgeItemKind;
  title: string;
  author?: string;
  url?: string;
  note?: string;
  /** Cover / artwork URL (https), from /v1/link-preview. */
  image?: string;
  /**
   * Shared, legacy status. Still written on every change because older
   * mobile builds read only this: "done" once everyone on the shelf is done.
   */
  status: "todo" | "done";
  /** Per-person progress, keyed by user id. Missing entries fall back to `status`. */
  progress?: Record<string, ShelfProgress>;
  added_by: string;
  added_by_name?: string;
  read_by?: string[];
  hearts?: number;
};

export type FridgeState = {
  items: FridgeItem[];
};

/** A sticky note on the couples fridge. */
export type FridgeNote = {
  id: string;
  text: string;
  pinned_by: string;
  pinned_by_name: string;
  pinned_at: string;
  emergency?: boolean;
  seen_by: string[];
  /** Stuck onto the room stage — pops out as a draggable note (max 2). */
  stage_pinned?: boolean;
  /**
   * When the note leaves the fridge (ISO timestamp). Optional — a note
   * without it stays until someone removes it. Evaluated at render time:
   * an expired note is archived, not deleted — the row keeps it, every
   * surface just stops showing it.
   */
  expires_at?: string;
};

export type FridgeNotesState = {
  notes: FridgeNote[];
};

/** @deprecated Use FridgeNote — kept for welcome-gate compatibility. */
export type PinnedNoteState = FridgeNote;

export function emptyVisionBoard(): VisionBoardState {
  return { items: [] };
}

export function emptyFridge(): FridgeState {
  return { items: [] };
}

export function emptyFridgeNotes(): FridgeNotesState {
  return { notes: [] };
}

export function emptyPinnedNote(): PinnedNoteState {
  return {
    id: "",
    text: "",
    pinned_by: "",
    pinned_by_name: "",
    pinned_at: "",
    seen_by: [],
  };
}

export const VISION_GRADIENTS = [
  "from-rose-900/90 via-amber-800/50 to-indigo-900/80",
  "from-fuchsia-900/80 via-rose-700/50 to-violet-900/70",
  "from-amber-900/80 via-lime-800/40 to-emerald-900/60",
  "from-sky-900/80 via-indigo-800/50 to-purple-900/70",
  "from-orange-900/80 via-rose-800/45 to-pink-900/65",
] as const;

export function pickVisionGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash + seed.charCodeAt(i) * (i + 1)) % VISION_GRADIENTS.length;
  return VISION_GRADIENTS[hash] ?? VISION_GRADIENTS[0];
}

/** Resolve how a board item should render (image, PDF, or caption-only). */
export function visionMediaType(item: Pick<VisionBoardItem, "image_url" | "media_type">): VisionMediaType {
  if (item.media_type === "image" || item.media_type === "pdf" || item.media_type === "none") {
    return item.media_type;
  }
  const url = item.image_url.trim();
  if (!url) return "none";
  if (url.startsWith("data:application/pdf") || /\.pdf(\?|#|$)/i.test(url)) return "pdf";
  return "image";
}

export function parseVisionBoard(raw: Record<string, unknown> | null): VisionBoardState {
  if (!raw || !Array.isArray(raw.items)) return emptyVisionBoard();
  const items = raw.items
    .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    .map((x): VisionBoardItem => ({
      id: String(x.id ?? crypto.randomUUID()),
      image_url: String(x.image_url ?? ""),
      caption: String(x.caption ?? ""),
      x: typeof x.x === "number" ? x.x : 8,
      y: typeof x.y === "number" ? x.y : 8,
      width: typeof x.width === "number" ? x.width : 28,
      height: typeof x.height === "number" ? x.height : undefined,
      shape: x.shape === "circle" ? "circle" : "rect",
      z: typeof x.z === "number" ? x.z : 1,
      gradient: typeof x.gradient === "string" ? x.gradient : undefined,
      media_type:
        x.media_type === "image" ? "image" : x.media_type === "pdf" ? "pdf" : x.media_type === "none" ? "none" : undefined,
      filename: typeof x.filename === "string" ? x.filename : undefined,
      added_by: typeof x.added_by === "string" ? x.added_by : undefined,
      added_by_name: typeof x.added_by_name === "string" ? x.added_by_name : undefined,
      pinned: x.pinned === true,
      seen_by: Array.isArray(x.seen_by) ? x.seen_by.map(String) : [],
    }))
    .filter((x) => x.image_url.trim() || x.caption.trim());
  return { items };
}

const SHELF_PROGRESS = new Set<ShelfProgress>(["not_started", "in_progress", "done"]);

function parseShelfProgress(raw: unknown): Record<string, ShelfProgress> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, ShelfProgress> = {};
  for (const [userId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (userId && SHELF_PROGRESS.has(value as ShelfProgress)) out[userId] = value as ShelfProgress;
  }
  return Object.keys(out).length ? out : undefined;
}

export function parseFridge(raw: Record<string, unknown> | null): FridgeState {
  if (!raw || !Array.isArray(raw.items)) return emptyFridge();
  const items = raw.items
    .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    .map((x): FridgeItem => ({
      id: String(x.id ?? crypto.randomUUID()),
      kind: x.kind === "link" ? "link" : x.kind === "watch" ? "watch" : "book",
      title: String(x.title ?? ""),
      author: typeof x.author === "string" ? x.author : undefined,
      url: typeof x.url === "string" ? x.url : undefined,
      note: typeof x.note === "string" ? x.note : undefined,
      image: typeof x.image === "string" && /^https:\/\//i.test(x.image) ? x.image : undefined,
      status: x.status === "done" ? "done" : "todo",
      progress: parseShelfProgress(x.progress),
      added_by: String(x.added_by ?? ""),
      added_by_name: typeof x.added_by_name === "string" ? x.added_by_name : undefined,
      read_by: Array.isArray(x.read_by) ? x.read_by.map(String) : [],
      hearts: typeof x.hearts === "number" ? x.hearts : 0,
    }))
    .filter((x) => x.title);
  return { items };
}

function parseFridgeNoteEntry(x: Record<string, unknown>): FridgeNote | null {
  const text = typeof x.text === "string" ? x.text.trim() : "";
  if (!text) return null;
  return {
    id: String(x.id ?? x.pinned_at ?? crypto.randomUUID()),
    text,
    pinned_by: String(x.pinned_by ?? ""),
    pinned_by_name: String(x.pinned_by_name ?? "Someone"),
    pinned_at: String(x.pinned_at ?? new Date().toISOString()),
    emergency: x.emergency === true,
    seen_by: Array.isArray(x.seen_by) ? x.seen_by.map(String) : [],
    stage_pinned: x.stage_pinned === true,
    expires_at: typeof x.expires_at === "string" && x.expires_at ? x.expires_at : undefined,
  };
}

/**
 * True once the note's `expires_at` has passed. A missing or unparseable
 * date never expires — a bad value must not make a note vanish.
 */
export function isFridgeNoteExpired(
  note: Pick<FridgeNote, "expires_at">,
  now: number = Date.now(),
): boolean {
  if (!note.expires_at) return false;
  const at = Date.parse(note.expires_at);
  return Number.isFinite(at) && now >= at;
}

/** Notes still on the fridge — expired ones are archived out of view. */
export function liveFridgeNotes(notes: FridgeNote[], now: number = Date.now()): FridgeNote[] {
  return notes.filter((n) => !isFridgeNoteExpired(n, now));
}

/** The soonest expiry still in the future, so a view can re-render then. */
export function nextFridgeNoteExpiry(notes: FridgeNote[], now: number = Date.now()): number | null {
  let soonest: number | null = null;
  for (const n of notes) {
    if (!n.expires_at) continue;
    const at = Date.parse(n.expires_at);
    if (Number.isFinite(at) && at > now && (soonest === null || at < soonest)) soonest = at;
  }
  return soonest;
}

/**
 * "Gone after Friday": the note shows through the whole chosen day (local
 * time) and expires at the following midnight. `value` is an
 * `<input type="date">` value (YYYY-MM-DD).
 */
export function expiryFromDateInput(value: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return undefined;
  const nextMidnight = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1);
  return Number.isNaN(nextMidnight.getTime()) ? undefined : nextMidnight.toISOString();
}

/** The last local day a note shows — the inverse of expiryFromDateInput. */
export function lastDayOfFridgeNote(expiresAt: string): Date | null {
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) ? new Date(at - 1) : null;
}

export type FridgeNoteExpiryWhen = "today" | "tomorrow" | "this_week" | "later";

/**
 * How far off a note's last day is, in local calendar days, so the label can
 * read "Gone after today / tomorrow / Friday / 12 March".
 */
export function describeFridgeNoteExpiry(
  expiresAt: string | undefined,
  now: number = Date.now(),
): { when: FridgeNoteExpiryWhen; lastDay: Date } | null {
  if (!expiresAt) return null;
  const lastDay = lastDayOfFridgeNote(expiresAt);
  if (!lastDay) return null;
  const today = new Date(now);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(lastDay) - startOf(today)) / 86_400_000);
  const when: FridgeNoteExpiryWhen =
    days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? "this_week" : "later";
  return { when, lastDay };
}

/** `expires_at` back to an `<input type="date">` value, for editing. */
export function dateInputFromExpiry(expiresAt: string | undefined): string {
  if (!expiresAt) return "";
  const day = lastDayOfFridgeNote(expiresAt);
  if (!day) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

function sortNotesNewest(notes: FridgeNote[]): FridgeNote[] {
  return [...notes].sort((a, b) => b.pinned_at.localeCompare(a.pinned_at));
}

/** Parse fridge notes — supports legacy single-note blobs and `{ notes: [] }`. */
export function parseFridgeNotes(raw: Record<string, unknown> | null): FridgeNotesState {
  if (!raw) return emptyFridgeNotes();

  if (Array.isArray(raw.notes)) {
    const notes = raw.notes
      .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
      .map(parseFridgeNoteEntry)
      .filter((n): n is FridgeNote => n !== null);
    return { notes: sortNotesNewest(notes) };
  }

  // Legacy: one note stored at the root of the activity state.
  const legacy = parseFridgeNoteEntry(raw);
  return legacy ? { notes: [legacy] } : emptyFridgeNotes();
}

/** Unread, unexpired notes left by the partner for this viewer. */
export function unreadPartnerNotes(
  notes: FridgeNote[],
  viewerId: string,
  now: number = Date.now(),
): FridgeNote[] {
  return sortNotesNewest(
    liveFridgeNotes(notes, now).filter(
      (n) => n.pinned_by && n.pinned_by !== viewerId && !n.seen_by.includes(viewerId),
    ),
  );
}

/** Best note to greet the viewer with on room entry (never an expired one). */
export function greetingFridgeNote(
  notes: FridgeNote[],
  viewerId: string,
  now: number = Date.now(),
): FridgeNote | null {
  const unread = unreadPartnerNotes(notes, viewerId, now);
  if (!unread.length) return null;
  const urgent = unread.filter((n) => n.emergency);
  return urgent[0] ?? unread[0];
}

export function markPartnerNotesSeen(notes: FridgeNote[], viewerId: string): FridgeNote[] {
  return notes.map((n) =>
    n.pinned_by !== viewerId && !n.seen_by.includes(viewerId)
      ? { ...n, seen_by: [...new Set([...n.seen_by, viewerId])] }
      : n,
  );
}

/** @deprecated Prefer parseFridgeNotes + greetingFridgeNote. */
export function parsePinnedNote(raw: Record<string, unknown> | null): PinnedNoteState | null {
  const { notes } = parseFridgeNotes(raw);
  return notes[0] ?? null;
}

/** @deprecated Prefer unreadPartnerNotes().length > 0. */
export function shouldShowPinnedNote(note: PinnedNoteState | null, viewerId: string): boolean {
  if (!note?.text) return false;
  return !note.seen_by.includes(viewerId);
}

/* ── Last-visited tracking (localStorage) ───────────────────────── */

const LAST_VISIT_KEY_PREFIX = "dr.room_last_visit.";

export function getLastVisitedAt(roomId: string): string | null {
  try {
    return localStorage.getItem(`${LAST_VISIT_KEY_PREFIX}${roomId}`);
  } catch {
    return null;
  }
}

export function markRoomVisited(roomId: string): void {
  try {
    localStorage.setItem(`${LAST_VISIT_KEY_PREFIX}${roomId}`, new Date().toISOString());
  } catch { /* quota */ }
}

/** Vision-board items added by the partner that this viewer hasn't seen yet. */
export function newVisionItems(board: VisionBoardState, viewerId: string): VisionBoardItem[] {
  return board.items.filter(
    (i) => i.added_by && i.added_by !== viewerId && !(i.seen_by ?? []).includes(viewerId),
  );
}

/** Mark every partner vision item as seen by the viewer (welcome-back ack). */
export function markVisionItemsSeen(board: VisionBoardState, viewerId: string): VisionBoardItem[] {
  return board.items.map((i) =>
    i.added_by && i.added_by !== viewerId && !(i.seen_by ?? []).includes(viewerId)
      ? { ...i, seen_by: [...new Set([...(i.seen_by ?? []), viewerId])] }
      : i,
  );
}

/** Fridge items added by someone other than the viewer that they haven't read. */
export function newFridgeItems(
  fridge: FridgeState,
  viewerId: string,
): FridgeItem[] {
  return fridge.items.filter(
    (i) => i.added_by && i.added_by !== viewerId && !(i.read_by ?? []).includes(viewerId),
  );
}

/** Mark every partner fridge item as read by the viewer (welcome-back ack). */
export function markFridgeItemsRead(fridge: FridgeState, viewerId: string): FridgeItem[] {
  return fridge.items.map((i) =>
    i.added_by && i.added_by !== viewerId && !(i.read_by ?? []).includes(viewerId)
      ? { ...i, read_by: [...new Set([...(i.read_by ?? []), viewerId])] }
      : i,
  );
}
