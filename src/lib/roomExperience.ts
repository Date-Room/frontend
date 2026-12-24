/**
 * Date experience curation — which activities the host wants available
 * during the date. Tiers gate *what can be chosen*:
 *
 *  • Try (free, 20 min / `single_pass`): Watch party, Music (DJ) and
 *    21 Questions only.
 *  • Date Pack / Long Pack: the full activity library.
 *  • Together / Crew (subscription): wall features — vision board,
 *    fridge/bookshelf — plus watch party capacity.
 *
 * The host's selection is stored on the room row (`curated_activity_ids`)
 * so guests on any device see the same menu as the host.
 */
import { txMark } from "@/i18n/tx";
import type { RoomPackage } from "@/lib/rooms";

export type CuratableActivityId =
  | "questions"
  | "this_or_that"
  | "the_36"
  | "2_truths"
  | "truth_or_dare"
  | "one_has_to_go"
  | "pick_a_door"
  | "rank_it"
  | "guacamole"
  | "watch"
  | "dj"
  | "vision_board"
  | "fridge";

export type ActivityCategory = "games" | "watch" | "music" | "walls";

export type CuratableActivityMeta = {
  id: CuratableActivityId;
  label: string;
  tagline: string;
  emoji: string;
  category: ActivityCategory;
};

export type RoomPlanSnapshot = {
  package: RoomPackage;
  curatedActivityIds: CuratableActivityId[];
  maxParticipants?: number;
};

/** The curatable date activities. `chat` and room management are always
 *  available and intentionally excluded here. */
export const CURATABLE_ACTIVITIES: CuratableActivityMeta[] = [
  { id: "vision_board", label: txMark("Vision Board"), tagline: txMark("Pin the life you're building together."), emoji: "✨", category: "walls" },
  { id: "fridge", label: txMark("Bookshelf"), tagline: txMark("Books, links, and a shared watch list."), emoji: "📚", category: "walls" },
  { id: "watch", label: txMark("Watch party"), tagline: txMark("Sync up a video and watch together."), emoji: "🎬", category: "watch" },
  { id: "dj", label: txMark("Music / DJ"), tagline: txMark("Take turns picking the soundtrack."), emoji: "🎧", category: "music" },
  { id: "questions", label: txMark("Open Book"), tagline: txMark("Draft topics. The night escalates."), emoji: "📖", category: "games" },
  { id: "this_or_that", label: txMark("This or That"), tagline: txMark("Pick fast. Call theirs."), emoji: "⚖️", category: "games" },
  { id: "the_36", label: txMark("Closer"), tagline: txMark("The 36 questions, without the homework."), emoji: "🫶", category: "games" },
  { id: "2_truths", label: txMark("2 Truths and a Lie"), tagline: txMark("Press one. Stake your call."), emoji: "🎭", category: "games" },
  { id: "truth_or_dare", label: txMark("Truth or Dare"), tagline: txMark("They deal. You deliver. Warm to Bare."), emoji: "🔥", category: "games" },
  { id: "one_has_to_go", label: txMark("One Has To Go"), tagline: txMark("Cut one. Guess theirs. Defend it."), emoji: "🗑️", category: "games" },
  { id: "pick_a_door", label: txMark("Pick a Door"), tagline: txMark("Choose blind. Answer what's behind it."), emoji: "🚪", category: "games" },
  { id: "rank_it", label: txMark("Rank It"), tagline: txMark("Order five things. Compare priorities."), emoji: "📊", category: "games" },
  { id: "guacamole", label: txMark("Guacamole Panic"), tagline: txMark("Fast fingers, hidden bowls, loud sabotage."), emoji: "🥑", category: "games" },
];

/** Free Try tier — the tasting menu. Utilities always ride along; hosts
 *  choose any TRY_GAME_LIMIT games from the full library, and each chosen
 *  game plays only its first chunk in-room (see lib/tryDemo). */
export const TRY_UTILITY_IDS: CuratableActivityId[] = ["watch", "dj"];
export const TRY_GAME_LIMIT = 2;
export const TRY_DEFAULT_GAME_IDS: CuratableActivityId[] = ["this_or_that", "the_36"];

/** Together / Crew persistent rooms only. */
export const SUBSCRIPTION_WALL_ACTIVITY_IDS: CuratableActivityId[] = ["vision_board", "fridge"];

const ALL_ACTIVITY_IDS = CURATABLE_ACTIVITIES.map((a) => a.id);

export function isSubscriptionPackage(pkg: RoomPackage | null | undefined): boolean {
  return pkg === "subscription";
}

/** Activity ids the host is *allowed* to pick for a given package. */
export function availableActivityIdsForPackage(pkg: RoomPackage): CuratableActivityId[] {
  if (isTryPackage(pkg)) {
    return CURATABLE_ACTIVITIES.filter((a) => a.category !== "walls").map((a) => a.id);
  }
  if (isSubscriptionPackage(pkg)) {
    return CURATABLE_ACTIVITIES.map((a) => a.id);
  }
  return CURATABLE_ACTIVITIES.filter((a) => a.category !== "walls").map((a) => a.id);
}

export function isTryPackage(pkg: RoomPackage): boolean {
  return pkg === "single_pass";
}

/** Default curation when a host first lands on the package — everything
 *  they're entitled to is pre-selected. */
export function defaultCuratedForPackage(pkg: RoomPackage): CuratableActivityId[] {
  // Try preselects the default taste (utilities + 2 games), not the whole
  // menu — the host swaps games in and out from there.
  if (isTryPackage(pkg)) return normalizeTryCuration(null);
  return availableActivityIdsForPackage(pkg);
}

export function activityMeta(id: CuratableActivityId): CuratableActivityMeta {
  return CURATABLE_ACTIVITIES.find((a) => a.id === id) ?? CURATABLE_ACTIVITIES[0];
}

/** Resolve the effective activity menu for a room — package caps what
 *  can appear; host curation picks within that cap. */
/** Mirror of the backend's Try normalization: utilities + first 2 games. */
export function normalizeTryCuration(
  curated: CuratableActivityId[] | null | undefined,
): CuratableActivityId[] {
  const allowed = new Set(availableActivityIdsForPackage("single_pass"));
  const utilities = new Set<string>(TRY_UTILITY_IDS);
  const games = (curated ?? []).filter((id) => allowed.has(id) && !utilities.has(id));
  const kept = games.length ? games.slice(0, TRY_GAME_LIMIT) : [...TRY_DEFAULT_GAME_IDS];
  return [...TRY_UTILITY_IDS, ...kept];
}

export function resolveCuratedActivities(
  pkg: RoomPackage,
  curated: CuratableActivityId[] | null | undefined,
): CuratableActivityId[] {
  if (isTryPackage(pkg)) return normalizeTryCuration(curated);
  // Subscription (Together / Crew) rooms are permanent: the tier IS the
  // entitlement, and a curated list stored at creation would freeze the menu
  // forever — rooms made before a game shipped would never see it
  // (live-tested: a Together room showed only the old games).
  if (isSubscriptionPackage(pkg)) {
    return availableActivityIdsForPackage(pkg);
  }
  const allowed = new Set(availableActivityIdsForPackage(pkg));
  if (!curated?.length) {
    return availableActivityIdsForPackage(pkg);
  }
  const filtered = curated.filter((id) => allowed.has(id));
  return filtered.length ? filtered : availableActivityIdsForPackage(pkg);
}

/* ───────────────────────── Persistence ───────────────────────── */

const PREFIX = "dr_room_experience:";
const PLAN_PREFIX = "dr_room_plan:";

/** Legacy host-only localStorage curation — superseded by server sync. */
export function saveRoomExperience(roomId: string, ids: CuratableActivityId[]): void {
  try {
    localStorage.setItem(PREFIX + roomId, JSON.stringify(ids));
  } catch {
    /* private mode / storage disabled — curation is best-effort */
  }
}

export function getRoomExperience(roomId: string): CuratableActivityId[] | null {
  try {
    const raw = localStorage.getItem(PREFIX + roomId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const valid = parsed.filter(
      (x): x is CuratableActivityId =>
        typeof x === "string" && ALL_ACTIVITY_IDS.includes(x as CuratableActivityId),
    );
    return valid.length ? valid : null;
  } catch {
    return null;
  }
}

/** Server-authoritative plan snapshot — shared by host + guest. */
export function saveRoomPlan(roomId: string, plan: RoomPlanSnapshot): void {
  try {
    sessionStorage.setItem(PLAN_PREFIX + roomId, JSON.stringify(plan));
  } catch {
    /* ignore */
  }
}

export function getRoomPlan(roomId: string): RoomPlanSnapshot | null {
  try {
    const raw = sessionStorage.getItem(PLAN_PREFIX + roomId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RoomPlanSnapshot;
    if (!parsed?.package || !Array.isArray(parsed.curatedActivityIds)) return null;
    return {
      package: parsed.package,
      curatedActivityIds: resolveCuratedActivities(
        parsed.package,
        parsed.curatedActivityIds,
      ),
      maxParticipants: parsed.maxParticipants,
    };
  } catch {
    return null;
  }
}

export function saveRoomPlanFromServer(
  roomId: string,
  payload: { package: RoomPackage; curated_activity_ids: string[]; max_participants?: number },
): RoomPlanSnapshot {
  const plan: RoomPlanSnapshot = {
    package: payload.package,
    curatedActivityIds: resolveCuratedActivities(
      payload.package,
      payload.curated_activity_ids as CuratableActivityId[],
    ),
    maxParticipants: payload.max_participants,
  };
  saveRoomPlan(roomId, plan);
  saveRoomExperience(roomId, plan.curatedActivityIds);
  return plan;
}

/** Activity ids that are never curated away (base comms + host tools). */
export const ALWAYS_ON_ACTIVITY_IDS = new Set<string>(["chat", "room_details"]);

/**
 * Whether a tray/quick-launch activity should be shown for this room.
 * Requires the room's package so guests without host localStorage still
 * get the correct Try-tier menu.
 */
export function isActivityEnabled(
  activityId: string,
  curated: CuratableActivityId[] | null,
  roomPackage?: RoomPackage | null,
): boolean {
  if (ALWAYS_ON_ACTIVITY_IDS.has(activityId)) return true;
  if (roomPackage) {
    const effective = resolveCuratedActivities(roomPackage, curated);
    return effective.includes(activityId as CuratableActivityId);
  }
  if (curated?.length) {
    return curated.includes(activityId as CuratableActivityId);
  }
  return false;
}

export function enabledActivitiesForRoom(
  roomId: string,
  roomPackage?: RoomPackage | null,
): CuratableActivityId[] {
  const plan = getRoomPlan(roomId);
  const pkg = roomPackage ?? plan?.package ?? null;
  if (!pkg) {
    return getRoomExperience(roomId) ?? [];
  }
  const curated = plan?.curatedActivityIds ?? getRoomExperience(roomId);
  return resolveCuratedActivities(pkg, curated);
}
