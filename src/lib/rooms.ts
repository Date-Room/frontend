/**
 * Rooms API — the backend `/v1/rooms…` surface that replaces the old
 * `invites` / `room_state` tables. Shapes mirror the FastAPI Pydantic models
 * in `backend/app/schemas/room.py`.
 */
import { tx } from "@/i18n/tx";
import { ApiError, api, apiFetch } from "@/lib/api";

export type RoomPersistence = "session" | "persistent";
export type RoomPackage =
  | "single_pass"  // Try — free 20-min session
  | "date_pack"    // Date Pack consumable — 60-min session
  | "long_pack"    // Long Pack consumable — 120-min session
  | "subscription" // Together — persistent
  | "squad"; // Squad — a friends' room; nights come from the room's balance
export type RoomStateName =
  | "created"
  | "waiting"
  | "live"
  | "ended"
  | "grace"
  | "active"
  | "sub_lapsed"
  | "closing"
  | "purged";

/** Where a resting persistent room is in its 30-day dimming. Null unless
 * `state === "sub_lapsed"`. notice: 0-7d, nothing changes; quiet: 7-21d,
 * calls and games rest; keepsake: 21-30d, read only. */
export type LapseStage = "notice" | "quiet" | "keepsake";

/** What the room lets members do right now. Server-computed from the
 * lapse stage and closing window; gate controls on these, never on
 * dates or stage names. */
export type RoomCapabilities = {
  can_call: boolean;
  can_play: boolean;
  can_write: boolean;
  can_export: boolean;
  can_invite: boolean;
};

/** Present while a member's close request is in its 72-hour window. */
export type RoomClosing = {
  requested_by: string;
  ends_at: string | null;
  confirmed: boolean;
};

export const ALL_CAPABILITIES: RoomCapabilities = {
  can_call: true,
  can_play: true,
  can_write: true,
  can_export: true,
  can_invite: true,
};

export type Room = {
  id: string;
  code: string;
  pin: string;
  persistence: RoomPersistence;
  state: RoomStateName;
  host_id: string;
  connection_id: string | null;
  livekit_room_name: string;
  package: RoomPackage;
  scheduled_for: string | null;
  scheduled_tz?: string | null;
  started_at: string | null;
  ended_at: string | null;
  expires_at: string | null;
  grace_expires_at: string | null;
  greeting_headline: string | null;
  greeting_subtext: string | null;
  theme_color: string | null;
  background_id: string | null;
  curated_activity_ids?: string[] | null;
  max_participants?: number;
  /** date | squad (who the room is for). */
  room_kind?: "date" | "squad";
  created_at: string;
  /** Signed JWT — URL-bearer recap access. Embed in share URLs as
   *  `#k=<token>`. See backend services/rooms/invites.py. */
  recap_invite_token: string | null;
  // Lapse lifecycle (see LapseStage). Older backends omit these; treat
  // a missing `capabilities` as everything-on.
  lapse_stage?: LapseStage | null;
  lapsed_at?: string | null;
  closes_at?: string | null;
  closing?: RoomClosing | null;
  capabilities?: RoomCapabilities;
};

export type ParticipantInfo = {
  /** Row id needed to address the participant via DELETE
   *  /rooms/{room_id}/participants/{participant_id}. Backend always
   *  populates this; signed-in and anonymous participants both have one. */
  participant_id: string;
  user_id: string | null;
  display_name: string;
  photo_url: string | null;
  slot: string;
};

/** Public lobby preview returned by GET /v1/rooms/by-code/{code}. No PIN. */
export type InviteCard = {
  id: string;
  code: string;
  host_display_name: string;
  host_photo_url: string | null;
  scheduled_for: string | null;
  scheduled_tz?: string | null;
  expires_at: string | null;
  state: RoomStateName;
  greeting_headline: string | null;
  greeting_subtext: string | null;
  persistence: RoomPersistence;
  participants: ParticipantInfo[];
  theme_color: string | null;
  background_id: string | null;
  package: RoomPackage;
  curated_activity_ids: string[];
  max_participants?: number;
  /** Same URL-bearer recap-invite as Room.recap_invite_token; lets
   *  the lobby render a recap deep link with the token already
   *  attached. */
  recap_invite_token: string | null;
};

/** POST /v1/rooms/{id}/claim. */
export function claimRoom(roomId: string, inviteToken: string): Promise<{
  participant_id: string;
  slot: string;
  already_member: boolean;
}> {
  return api.post(`/v1/rooms/${roomId}/claim`, { invite_token: inviteToken });
}

export type CreateRoomRequest = {
  persistence: RoomPersistence;
  package: RoomPackage;
  scheduled_for?: string | null;
  /** IANA zone `scheduled_for` was chosen in (e.g. "Africa/Nairobi"). */
  scheduled_tz?: string | null;
  connection_id?: string | null;
  greeting_headline?: string | null;
  greeting_subtext?: string | null;
  curated_activity_ids?: string[];
};

export type JoinRoomRequest = {
  display_name: string;
  photo_url?: string | null;
  pin: string;
  /**
   * Anonymous guests replay the participant_id from their first join so
   * a rejoin reconnects to their existing slot instead of being told the
   * room is full. Signed-in users omit it (matched by session).
   */
  participant_id?: string | null;
};

export type JoinRoomResponse = {
  room_id: string;
  room_code: string;
  participant_id: string;
  slot: string;
  livekit_room_name: string;
  expires_at: string | null;
  package: RoomPackage;
  curated_activity_ids: string[];
  max_participants?: number;
};

export type RoomExperience = {
  package: RoomPackage;
  /** date | squad. Squad rooms: no Chaperon, capped group video. */
  room_kind?: "date" | "squad";
  video_profile?: "standard" | "group";
  curated_activity_ids: string[];
  expires_at?: string | null;
  max_participants?: number;
  /** Ambient/idle mode config (feature-flagged off by default server-side). */
  ambient_mode_enabled?: boolean;
  ambient_idle_minutes?: number;
  /** Chaperon (AI observer) availability — server flag AND a session room. */
  chaperon_enabled?: boolean;
  /** Others in the room with a chaperon on who chose to say so (never self). */
  chaperon_announcements?: ChaperonAnnouncement[];
};

export type ChaperonAnnouncement = { user_id: string; display_name: string };

export type LiveKitToken = {
  token: string;
  url: string;
  room_name: string;
  identity: string;
};

export function createRoom(body: CreateRoomRequest): Promise<Room> {
  return api.post<Room>("/v1/rooms", body);
}

/** Server-authoritative list of the caller's rooms (host or participant). */
export function listMyRooms(): Promise<Room[]> {
  return api.get<Room[]>("/v1/rooms");
}

/** Public — no auth required. */
export function getRoomByCode(code: string): Promise<InviteCard> {
  return api.get<InviteCard>(`/v1/rooms/by-code/${encodeURIComponent(code)}`, { auth: false });
}

export function joinRoom(roomId: string, body: JoinRoomRequest): Promise<JoinRoomResponse> {
  return api.post<JoinRoomResponse>(`/v1/rooms/${roomId}/join`, body);
}

/** What to tell someone whose join was refused. Only a wrong PIN asks
 *  them to check the PIN: a full, ended or resting room used to say
 *  "Check the PIN and try again" too, which sent guests retyping a PIN
 *  that was right all along. */
export function joinErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) {
    return tx("Couldn't reach DateRoom. Check your connection and try again.");
  }
  const detail = (err.body as { detail?: unknown } | null)?.detail;
  const code =
    detail && typeof detail === "object" && "error" in detail
      ? String((detail as { error: unknown }).error)
      : null;
  if (err.status === 403 && /pin/i.test(err.message)) {
    return tx("That PIN doesn't match this room. Check it with your host and try again.");
  }
  if (code === "room_resting") return tx("This room is resting right now, so it can't take new guests.");
  if (err.status === 410) return tx("This room has ended.");
  if (err.status === 409) return tx("{{message}} Ask your host to free a seat.", { message: err.message });
  return err.message || tx("Could not join.");
}

export function getRoomExperienceApi(
  roomId: string,
  participantId?: string,
): Promise<RoomExperience> {
  const qs = participantId
    ? `?participant_id=${encodeURIComponent(participantId)}`
    : "";
  return api.get<RoomExperience>(`/v1/rooms/${roomId}/experience${qs}`);
}

/** Report an ambient/active transition for usage tagging (best-effort). */
export function postAmbientState(
  roomId: string,
  state: "ambient" | "active",
  participantId?: string,
): Promise<void> {
  return api.post<void>(`/v1/rooms/${roomId}/ambient`, {
    state,
    participant_id: participantId ?? null,
  });
}

export function startRoom(roomId: string): Promise<Room> {
  return api.post<Room>(`/v1/rooms/${roomId}/start`);
}

export function endRoom(roomId: string): Promise<Room> {
  return api.post<Room>(`/v1/rooms/${roomId}/end`);
}

/** Guests pass the participant_id they got from join; signed-in users omit it. */
export function leaveRoom(roomId: string, participantId?: string): Promise<void> {
  return api.post<void>(`/v1/rooms/${roomId}/leave`, {
    participant_id: participantId ?? null,
  });
}

export function promoteRoom(roomId: string): Promise<Room> {
  return api.post<Room>(`/v1/rooms/${roomId}/promote`);
}

export function deleteRoom(roomId: string): Promise<void> {
  return api.delete<void>(`/v1/rooms/${roomId}`);
}

/** Email the requesting member a code required to close the room (paid
 * rooms are hard to delete). Persistent rooms then enter a 72-hour
 * closing window; the other member is told and can keep or export. */
export function requestRoomDestroyOtp(roomId: string): Promise<void> {
  return api.post<void>(`/v1/rooms/${roomId}/destroy/request`, {});
}

/** Verify the emailed code. Persistent rooms enter the closing window
 * (or purge now if the other member already asked); session rooms are
 * destroyed immediately. */
export function confirmRoomDestroy(roomId: string, code: string): Promise<void> {
  return api.post<void>(`/v1/rooms/${roomId}/destroy/confirm`, { code });
}

/** Host-only — rotate the room PIN. Returns the updated room (so the
 * caller's share UI immediately reflects the new value). */
export function rotateRoomPin(roomId: string): Promise<Room> {
  return api.post<Room>(`/v1/rooms/${roomId}/rotate-pin`);
}

/** Host-only — eject a participant. */
export function kickParticipant(roomId: string, participantId: string): Promise<void> {
  return api.delete<void>(`/v1/rooms/${roomId}/participants/${participantId}`);
}

/** Any member — keep a persistent room. A subscribed member clears the
 * lapse outright; otherwise spends a Together/Crew credit for 30 days
 * (402 when none, so the caller can route to purchase). Also revives a
 * room in its closing window. */
export function renewRoom(roomId: string): Promise<Room> {
  return api.post<Room>(`/v1/rooms/${roomId}/renew`);
}

/** Either member keeps a room the other (or they) asked to close. */
export function cancelRoomClosing(roomId: string): Promise<Room> {
  return api.post<Room>(`/v1/rooms/${roomId}/closing/cancel`);
}

/** "Save a copy": download the room's journal, activity history and
 * capture records as a zip. Any member, any state but purged. */
export async function exportRoom(roomId: string): Promise<Blob> {
  return apiFetch<Blob>(`/v1/rooms/${roomId}/export`, { raw: true });
}

export function updateRoom(
  roomId: string,
  patch: { theme_color?: string | null; background_id?: string | null },
): Promise<Room> {
  return api.patch<Room>(`/v1/rooms/${roomId}`, patch);
}

export type MuteWhat = { microphone?: boolean; camera?: boolean };

/** Mute someone else's microphone and/or camera for the whole call (say
 *  they stepped away). They can turn it back on themselves. Anonymous
 *  callers pass their own participant_id. Resolves to what was muted. */
export function muteParticipant(
  roomId: string,
  targetParticipantId: string,
  what: MuteWhat,
  myParticipantId?: string,
): Promise<{ muted: string[] }> {
  return api.post<{ muted: string[] }>(
    `/v1/rooms/${roomId}/participants/${targetParticipantId}/mute`,
    {
      microphone: what.microphone ?? false,
      camera: what.camera ?? false,
      participant_id: myParticipantId ?? null,
    },
  );
}

/** Pure: the notice for the person who was muted, or null when the event
 *  isn't about them. "Joshua muted your microphone. Tap the mic to talk again." */
export function mutedNotice(
  payload: Record<string, unknown>,
  myIdentity: string,
): string | null {
  if (!myIdentity || payload.identity !== myIdentity) return null;
  const muted = Array.isArray(payload.muted) ? (payload.muted as string[]) : [];
  const by = typeof payload.by === "string" && payload.by ? payload.by : "Someone";
  const mic = muted.includes("microphone");
  const cam = muted.includes("camera");
  if (mic && cam) return tx("{{by}} muted your microphone and turned off your camera. Tap them to turn them back on.", { by });
  if (mic) return tx("{{by}} muted your microphone. Tap the mic to talk again.", { by });
  if (cam) return tx("{{by}} turned off your camera. Tap the camera to turn it back on.", { by });
  return null;
}

/** Guests pass the participant_id they got from join; signed-in users omit it. */
export function livekitToken(roomId: string, participantId?: string): Promise<LiveKitToken> {
  return api.post<LiveKitToken>(`/v1/rooms/${roomId}/livekit-token`, {
    participant_id: participantId ?? null,
  });
}
