import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { playheadOf, playheadPayload, playheadAsOfNow, MAX_PLAYHEAD_AGE_SECONDS } from "./playhead";

// The two platforms have to mean the same thing by "where the video is".
//
// George: "The time sync seems to only be working on mobile. The web is
// on it's own time and sometimes, pausing on mobile isnt pausing web. We
// need to sync across all devices, platforms, etc.." Then, narrowing it
// himself: "When controlled from mobile, it doesn't sync well.
// Controlling from web however seems to attempt to sync properly."
//
// Which is the bug exactly. Both platforms sent the same EVENTS, so
// control arrived and the player obeyed — but web wrote the position as
// `timestamp_seconds` and mobile wrote it as `ts`, and each read only
// its own name. Mobile-driving-web lost the position outright; web
// driving mobile lost it too, which is why one direction merely
// "attempted" to sync.

describe("the playhead's name on the wire", () => {
  it("reads web's name", () => {
    expect(playheadOf({ timestamp_seconds: 12.5 })).toBe(12.5);
  });

  it("reads mobile's older name", () => {
    expect(playheadOf({ ts: 12.5 })).toBe(12.5);
  });

  it("prefers the canonical one when both are there", () => {
    // Both are written by every emitter now; the durable row's name
    // wins if they ever disagree.
    expect(playheadOf({ timestamp_seconds: 10, ts: 99 })).toBe(10);
  });

  it("and says nothing rather than guessing", () => {
    expect(playheadOf({})).toBeUndefined();
    expect(playheadOf({ timestamp_seconds: "10" })).toBeUndefined();
    expect(playheadOf({ ts: Number.NaN })).toBeUndefined();
  });

  it("writes both names, so old builds keep working", () => {
    // An App Store build cannot be recalled: somebody on an old phone
    // reads `ts` and nothing else.
    expect(playheadPayload(3)).toEqual({ timestamp_seconds: 3, ts: 3 });
    expect(playheadPayload(3, { playing: true })).toEqual({
      timestamp_seconds: 3,
      ts: 3,
      playing: true,
    });
  });
});

describe("ageing a position forward", () => {
  afterEach(() => vi.useRealTimers());

  it("adds the trip time while playing", () => {
    // George: "Although still some 1 or 2 seconds off.." A position is
    // only true when it was measured; applying it raw seeks the
    // follower backwards by exactly the trip time.
    const sent = new Date("2026-11-30T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00.400Z"));
    expect(playheadAsOfNow({ ts: 10 }, sent.toISOString(), true)).toBeCloseTo(10.4, 3);
  });

  it("but not for a pause, which stopped where it stopped", () => {
    const sent = new Date("2026-11-30T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00.400Z"));
    expect(playheadAsOfNow({ ts: 10 }, sent.toISOString(), false)).toBe(10);
  });

  it("clamps it, so a wrong clock cannot run away with the video", () => {
    // The age is (my clock now - their stamp). Two devices that
    // disagree would hand each other a nonsense number.
    const sent = new Date("2026-11-30T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:05:00.000Z"));
    expect(playheadAsOfNow({ ts: 10 }, sent.toISOString(), true)).toBe(
      10 + MAX_PLAYHEAD_AGE_SECONDS,
    );
  });

  it("and never goes backwards on a clock that is behind", () => {
    const sent = new Date("2026-11-30T12:00:05.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00.000Z"));
    expect(playheadAsOfNow({ ts: 10 }, sent.toISOString(), true)).toBe(10);
  });

  it("survives a missing or unparseable stamp", () => {
    expect(playheadAsOfNow({ ts: 10 }, undefined, true)).toBe(10);
    expect(playheadAsOfNow({ ts: 10 }, "not a date", true)).toBe(10);
  });
});

describe("the players use it", () => {
  const watch = readFileSync("src/components/WatchTogether.tsx", "utf8");
  const dj = readFileSync("src/components/DJ.tsx", "utf8");
  const music = readFileSync("src/components/MusicRoom.tsx", "utf8");

  it("every emitter writes both names", () => {
    for (const [name, src] of [["watch", watch], ["dj", dj], ["music", music]] as const) {
      expect(src, name).toContain("playheadPayload(");
      // The old one-name form is what broke this.
      expect(src.includes('sendEvent("play", { timestamp_seconds'), `${name} play`).toBe(false);
      expect(src.includes('sendEvent("pause", { timestamp_seconds'), `${name} pause`).toBe(false);
    }
  });

  it("and every reader accepts either", () => {
    for (const [name, src] of [["watch", watch], ["dj", dj], ["music", music]] as const) {
      expect(src, name).toContain("playheadOf(e.payload)");
      expect(
        src.includes('typeof e.payload.timestamp_seconds === "number" ? e.payload.timestamp_seconds'),
        `${name} still reads only its own name`,
      ).toBe(false);
    }
  });

  it("a remote play or pause is followed, whoever loaded the video", () => {
    // The guard that used to sit here read `lastControllerRef.current
    // === userId` and bailed out — but own events return at the top of
    // the handler, and `last_controller` comes from the durable row,
    // which only loads write. So whoever last LOADED a video stayed
    // "the leader" forever and ignored everyone else.
    // George: "sometimes, pausing on mobile isnt pausing web."
    expect(watch.includes("const leader = lastControllerRef.current === userId")).toBe(false);
  });

  it("and the drift bar is tight enough to notice", () => {
    // 1.5s was right while the incoming number was applied raw; with
    // the trip time added back it can come down.
    expect(watch).toContain("tolerance = 0.8");
    expect(watch.includes("tolerance = 1.5")).toBe(false);
  });
});
