/**
 * Where the video or track is, on the wire.
 *
 * George: "The time sync seems to only be working on mobile. The web is
 * on it's own time and sometimes, pausing on mobile isnt pausing web.
 * We need to sync across all devices, platforms, etc.."
 *
 * The cause was one word. Both platforms send the same EVENTS — play,
 * pause, seek, tick — so the control arrived and the player obeyed; but
 * web wrote the playhead as `timestamp_seconds` and mobile wrote it as
 * `ts`, and each read only its own name. Every cross-platform event
 * therefore carried a position the other side could not see, fell back
 * to "keep whatever I had", and the two clocks walked apart. Working
 * perfectly mobile-to-mobile is exactly what that bug looks like.
 *
 * `timestamp_seconds` is the canonical name: it is what the durable row
 * uses, so it is already the name both platforms agree on when they
 * hydrate from the database. `ts` is mobile's old ephemeral spelling.
 *
 * Every emitter writes BOTH and every reader accepts EITHER — not
 * because the protocol wants two names, but because the builds already
 * in the wild only know one each, and an App Store build cannot be
 * recalled. The `ts` half comes out when no build that reads it is
 * still in use.
 */

/** The playhead in a payload, under whichever name it arrived. */
export function playheadOf(payload: Record<string, unknown>): number | undefined {
  const canonical = payload.timestamp_seconds;
  if (typeof canonical === "number" && Number.isFinite(canonical)) return canonical;
  const legacy = payload.ts;
  if (typeof legacy === "number" && Number.isFinite(legacy)) return legacy;
  return undefined;
}

/** A payload carrying `seconds` under both names, plus anything else. */
export function playheadPayload(
  seconds: number,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    timestamp_seconds: seconds,
    // The old mobile name, for the builds that only read it.
    ts: seconds,
    ...extra,
  };
}

/**
 * The playhead, aged forward to now.
 *
 * George: "Although still some 1 or 2 seconds off.."
 *
 * A position is only true at the instant it was measured. By the time
 * an event has crossed the channel and been applied, the sender's video
 * has moved on — so applying the raw number seeks the follower
 * backwards by exactly the trip time, every time. The leader's
 * heartbeat is every two seconds, which is where the rest of the gap
 * comes from.
 *
 * `playing` matters: a pause is frozen where it stopped and must NOT be
 * aged, while a play, a tick, or a seek-while-playing has kept running.
 *
 * The age is CLAMPED, and that is the interesting part. It is measured
 * as (my clock now − the sender's stamp), so two devices whose clocks
 * disagree would hand each other a nonsense age. Clamping to a second
 * and a half means a badly-set clock can be wrong by no more than the
 * drift we already tolerate, while the normal case — phones within a
 * few hundred milliseconds of each other, as NTP keeps them — gets its
 * real trip time back.
 */
export const MAX_PLAYHEAD_AGE_SECONDS = 1.5;

export function playheadAsOfNow(
  payload: Record<string, unknown>,
  sentAt: string | undefined,
  playing: boolean,
): number | undefined {
  const base = playheadOf(payload);
  if (base == null) return undefined;
  if (!playing || !sentAt) return base;
  const sent = Date.parse(sentAt);
  if (!Number.isFinite(sent)) return base;
  const age = (Date.now() - sent) / 1000;
  if (!Number.isFinite(age) || age <= 0) return base;
  return base + Math.min(age, MAX_PLAYHEAD_AGE_SECONDS);
}
