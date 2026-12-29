import { tx } from "@/i18n/tx";
import type { TFunction } from "i18next";
import { lifecycleView } from "@/lib/roomLifecycle";
import { lastVisitedAt, shortDuration } from "@/lib/roomList";
import type { InviteCard, Room } from "@/lib/rooms";
import type { UserMe } from "@/lib/users";

export type Face = { name: string; photo: string | null };

/** Best-effort partner extraction from an InviteCard. Returns the
 *  first participant whose user_id isn't us. */
function pickPartner(card: InviteCard | undefined, me: UserMe | undefined): {
  name: string;
  photo: string | null;
} | null {
  if (!card) return null;
  for (const p of card.participants) {
    if (!p.user_id) continue;
    if (me?.id && p.user_id === me.id) continue;
    return { name: p.display_name, photo: p.photo_url };
  }
  return null;
}

/** Build the searchable text for a room tile — code, role, greeting,
 *  host name, every participant display name. */
export function tileSearchHay(r: Room, card: InviteCard | undefined, isHost: boolean): string {
  const parts: string[] = [
    r.code,
    isHost ? "host" : "guest",
    r.greeting_headline ?? "",
    card?.host_display_name ?? "",
    ...(card?.participants ?? []).map((p) => p.display_name),
  ];
  return parts.join(" ").toLowerCase();
}

/** "Ends in 3h 5m" / "Ended". */
function expiryLabel(when: string | null | undefined, now: number, t: TFunction, lang: string): string | null {
  if (!when) return null;
  const ms = new Date(when).getTime() - now;
  if (ms <= 0) return t("common.ended");
  const time = shortDuration(ms, lang);
  return time ? t("common.endsIn", { time }) : t("common.endsInLessThanMinute");
}

/** "3h 5m left" / "Deleted soon", for a room whose recap is on its way out. */
export function graceLabel(until: string | null, now: number, t: TFunction, lang: string): string | null {
  if (!until) return null;
  const time = shortDuration(new Date(until).getTime() - now, lang);
  return time ? t("common.timeLeft", { time }) : t("common.deletedSoon");
}

/**
 * Everything the page knows about one room, derived once.
 *
 * The big card, the list row and the recap row all show the same room, so the
 * derivation lives here rather than inside any of them: a different title or
 * a different "with" line is the obvious way this page would rot.
 */
export function roomView({
  room,
  card,
  me,
  visits,
  now,
  t,
  lang,
}: {
  room: Room;
  card: InviteCard | undefined;
  me: UserMe | undefined;
  visits: Record<string, string>;
  now: number;
  t: TFunction;
  lang: string;
}) {
  const isHost = me?.id ? room.host_id === me.id : false;
  const isPersistent = room.persistence === "persistent";
  const isSquad = room.room_kind === "squad";
  // If we're the guest, the InviteCard host attribution is our partner.
  const partner: Face | null =
    pickPartner(card, me) ??
    (!isHost && card?.host_display_name ? { name: card.host_display_name, photo: card.host_photo_url } : null);

  // The code, until someone names the room. Tried "Our squad" as a friendlier
  // fallback for squads and it was worse: a list of unnamed squads became
  // three rows all called the same thing, with nothing to tell them apart.
  // In a list, unique beats friendly.
  const title = room.greeting_headline?.trim() || room.code;

  const self: Face = { name: me?.display_name || me?.email || "", photo: me?.photo_url ?? null };
  const joined = (card?.participants ?? []).map((p) => ({ name: p.display_name ?? "", photo: p.photo_url ?? null }));
  // Counted from who has actually joined, never from seats.
  const faces = isSquad ? (joined.length > 0 ? joined : [self]) : partner ? [self, partner] : [self];
  const seats = isSquad ? (card?.max_participants ?? room.max_participants ?? 5) : 2;
  // "With <name>" is a date's line; a squad has a size. Never "x of y seats":
  // seats cap one night's call, and a squad can have more people than that.
  const withLine = isSquad
    ? faces.length > 1
      ? tx("{{count}} people", { count: faces.length })
      : null
    : partner?.name
      ? t("app.rooms.with", { name: partner.name })
      : null;

  // Persistent rooms are all "Together": Crew is an account tier, not a room
  // type, and isn't distinguishable on the room itself.
  const typeLabel = isSquad
    ? "Squad"
    : isPersistent
      ? tx("Together")
      : room.package === "date_pack"
        ? tx("Date Pack")
        : room.package === "long_pack"
          ? tx("Long Pack")
          : "Try";

  return {
    isPersistent,
    isSquad,
    lifecycle: lifecycleView(room, { meId: me?.id ?? null }),
    partner,
    title,
    withLine,
    endsLine: isPersistent ? null : expiryLabel(room.expires_at, now, t, lang),
    // Per-browser, like mobile's per-device stamp: a room only opened
    // elsewhere has none and shows nothing rather than a wrong time.
    lastVisit: lastVisitedAt(room.id, visits),
    roleWord: isHost ? t("app.host") : t("app.guest"),
    typeLabel,
    faces,
    seats,
  };
}
