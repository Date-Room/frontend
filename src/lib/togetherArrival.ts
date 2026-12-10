/**
 * Arrival in a Together room, and the private room that pauses it.
 *
 * Issue #4: "a place where your partner just finds you". In a two-person
 * Together (permanent) room, when your partner walks in, or you walk in
 * and they are already there, the video starts on its own: cameras on,
 * mics published but muted, one tap on "Say hi" to talk. Nobody starts a
 * call.
 *
 * A private room ("home alone") is a per-person switch. While EITHER of
 * you has it on, no video flows in either direction: neither side
 * publishes a camera and neither side joins on its own. The one
 * arriving is told the other is here in a private room; the private
 * person is told their partner arrived. Turning it off starts video for
 * both straight away, exactly as an arrival would.
 *
 * Date rooms and squads are untouched. Squads in particular never start
 * a call by themselves (see `shouldAutoStartCall` in callMemory), and
 * nothing here changes that: a group room is never eligible.
 *
 * Everything in this file is pure so the rules can be tested without a
 * room, a socket or a camera.
 */

/** What the room can see right now. */
export type ArrivalInputs = {
  /** A Together (permanent) room, not a time-limited date room. */
  permanentRoom: boolean;
  /** A squad / group room. Never eligible. */
  groupRoom: boolean;
  /** How many people the room seats (`max_participants`). */
  participantCount: number;
  /** The room allows calls at all (a resting Together room may not; see
   *  roomLifecycle). Defaults to true. */
  callsAllowed?: boolean;
  /** This person's own private-room switch. */
  myPrivate: boolean;
  /** The partner's switch, as carried on their presence. */
  partnerPrivate: boolean;
  /** The partner is in the room (realtime presence). */
  partnerPresent: boolean;
  /** `document.visibilityState === "visible"`. */
  tabVisible: boolean;
};

/**
 * The calm line shown under the room's header.
 *
 * - `partner_private`: they are here, and their private room is on.
 * - `you_private_partner_here`: they are here, and YOUR private room is on
 *   (also used when both are private: it is the one you can act on).
 */
export type ArrivalNotice = "partner_private" | "you_private_partner_here" | null;

export type ArrivalDecision = {
  /** Arrival rules apply to this room at all. */
  eligible: boolean;
  /** Someone's private room is on, so no video flows either way. */
  privateHold: boolean;
  /** Both of you should be on video (ignoring whether the tab is visible). */
  shouldBeLive: boolean;
  /** Join on our own right now: `shouldBeLive` and the tab is visible, so
   *  the camera is never grabbed by a tab in the background. */
  autoJoinNow: boolean;
  /** Whether this side may publish a camera. False while anyone is private. */
  publishCamera: boolean;
  notice: ArrivalNotice;
};

/** Two-person Together rooms only. */
export function arrivalEligible(
  i: Pick<ArrivalInputs, "permanentRoom" | "groupRoom" | "participantCount" | "callsAllowed">,
): boolean {
  return i.permanentRoom && !i.groupRoom && i.participantCount <= 2 && i.callsAllowed !== false;
}

export function decideArrival(i: ArrivalInputs): ArrivalDecision {
  const eligible = arrivalEligible(i);
  const privateHold = eligible && (i.myPrivate || i.partnerPrivate);
  const shouldBeLive = eligible && i.partnerPresent && !privateHold;
  let notice: ArrivalNotice = null;
  if (eligible && i.partnerPresent) {
    if (i.myPrivate) notice = "you_private_partner_here";
    else if (i.partnerPrivate) notice = "partner_private";
  }
  return {
    eligible,
    privateHold,
    shouldBeLive,
    autoJoinNow: shouldBeLive && i.tabVisible,
    // Rooms outside these rules keep their own camera behaviour.
    publishCamera: !privateHold,
    notice,
  };
}

/**
 * Memory between renders: whether the last decision wanted us live, and
 * whether an arrival is still waiting to be acted on (because the tab
 * was in the background when it happened).
 */
export type ArrivalState = { wanted: boolean; armed: boolean };

export const INITIAL_ARRIVAL_STATE: ArrivalState = { wanted: false, armed: false };

export type ArrivalAction = "enter" | "leave" | null;

/**
 * One step of the arrival machine.
 *
 * Video starts on the EDGE where `shouldBeLive` turns true: the partner
 * arrives, you arrive and find them here, or the last private room is
 * turned off. That edge arms the machine; it fires as soon as the tab is
 * visible. Being merely live-able does not re-fire it, so leaving the
 * call stays left until something changes (they leave and come back, or
 * someone toggles private), and bringing the tab back to the front never
 * restarts a call you hung up.
 *
 * `live`: this tab is on the call right now.
 * `suppressRise`: ignore this rising edge (a reload straight after you
 * deliberately left the call; see callMemory for why reloads must obey).
 *
 * `leave` is returned whenever a private room is on while we are live in
 * an eligible room: no video flows either way, whoever started it.
 */
export function stepArrival(
  state: ArrivalState,
  d: ArrivalDecision,
  ctx: { live: boolean; suppressRise?: boolean },
): { state: ArrivalState; action: ArrivalAction } {
  if (d.privateHold && ctx.live) {
    return { state: { wanted: false, armed: false }, action: "leave" };
  }
  const rose = d.shouldBeLive && !state.wanted;
  let armed = d.shouldBeLive ? state.armed || (rose && !ctx.suppressRise) : false;
  let action: ArrivalAction = null;
  if (armed && ctx.live) {
    // Already on the call (a simultaneous manual start, a remembered call).
    armed = false;
  } else if (armed && d.autoJoinNow) {
    armed = false;
    action = "enter";
  }
  return { state: { wanted: d.shouldBeLive, armed }, action };
}

/** Is any OTHER person in the room carrying `is_private: true`? */
export function partnerIsPrivate(
  presence: ReadonlyArray<Record<string, unknown>>,
  viewerId: string,
): boolean {
  return presence.some((p) => {
    const id =
      (typeof p.user_id === "string" && p.user_id) ||
      (typeof p.sender_id === "string" && p.sender_id) ||
      "";
    return Boolean(id) && id !== viewerId && p.is_private === true;
  });
}

// ── The switch itself, remembered per person per room ─────────────────────

/** v1 keeps the switch in this browser (localStorage). A server-side
 *  setting would follow you across devices; that is a follow-up. */
const KEY = "dr:private-room:v1";

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function read(s: Storage | null): Record<string, boolean> {
  if (!s) return {};
  try {
    const raw = s.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

const slot = (roomId: string, userId: string) => `${userId}|${roomId}`;

export function readPrivateRoom(roomId: string, userId: string, s: Storage | null = store()): boolean {
  return read(s)[slot(roomId, userId)] === true;
}

export function writePrivateRoom(
  roomId: string,
  userId: string,
  on: boolean,
  s: Storage | null = store(),
): void {
  if (!s) return;
  try {
    const all = read(s);
    if (on) all[slot(roomId, userId)] = true;
    else delete all[slot(roomId, userId)];
    s.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: the switch lasts for this visit only */
  }
}

export const PRIVATE_ROOM_STORAGE_KEY = KEY;
