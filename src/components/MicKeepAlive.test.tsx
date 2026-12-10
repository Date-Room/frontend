import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { RoomContext } from "@livekit/components-react";
import { Track, type Room } from "livekit-client";

// The real track factory wants a microphone. Record the order in which the
// track is muted and published instead: the whole point of the arrival path
// is that the mute happens BEFORE the track leaves the device.
const order: string[] = [];
const fakeTrack = {
  mute: vi.fn(async () => {
    order.push("mute");
  }),
  stop: vi.fn(),
};
vi.mock("livekit-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("livekit-client")>();
  return {
    ...actual,
    createLocalAudioTrack: vi.fn(async () => {
      order.push("create");
      return fakeTrack;
    }),
  };
});

const { MicKeepAlive } = await import("@/components/RoomVideo");

function fakeRoom() {
  const publications = new Map<Track.Source, unknown>();
  const handlers = new Map<string, Set<() => void>>();
  const localParticipant = {
    getTrackPublication: (s: Track.Source) => publications.get(s),
    setMicrophoneEnabled: vi.fn(async (on: boolean) => {
      order.push(`setMicrophoneEnabled(${on})`);
      publications.set(Track.Source.Microphone, { isMuted: !on });
    }),
    publishTrack: vi.fn(async (_track: unknown, opts: { source: Track.Source }) => {
      order.push("publish");
      publications.set(opts.source, { isMuted: true });
    }),
  };
  const room = {
    state: "connected",
    options: { audioCaptureDefaults: {} },
    localParticipant,
    on(ev: string, fn: () => void) {
      if (!handlers.has(ev)) handlers.set(ev, new Set());
      handlers.get(ev)!.add(fn);
      return room;
    },
    off(ev: string, fn: () => void) {
      handlers.get(ev)?.delete(fn);
      return room;
    },
    emit(ev: string) {
      for (const fn of handlers.get(ev) ?? []) fn();
    },
  };
  return room;
}

afterEach(() => {
  cleanup();
  order.length = 0;
  vi.clearAllMocks();
});

describe("MicKeepAlive", () => {
  it("arrival: publishes the mic already muted, never live", async () => {
    const room = fakeRoom();
    render(
      <RoomContext.Provider value={room as unknown as Room}>
        <MicKeepAlive startMuted />
      </RoomContext.Provider>,
    );
    // Connected and a participant arriving in the same beat must not
    // publish twice.
    room.emit("connected");
    room.emit("participantConnected");
    await waitFor(() => expect(order).toContain("publish"));
    expect(order).toEqual(["create", "mute", "publish"]);
    expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(1);
    expect(room.localParticipant.publishTrack.mock.calls[0][1]).toEqual({ source: Track.Source.Microphone });
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();

    // Once published (muted), a later arrival leaves it alone.
    room.emit("participantConnected");
    await Promise.resolve();
    expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(1);
  });

  it("arrival: waits for the room to connect before publishing", async () => {
    const room = fakeRoom();
    room.state = "connecting";
    render(
      <RoomContext.Provider value={room as unknown as Room}>
        <MicKeepAlive startMuted />
      </RoomContext.Provider>,
    );
    await Promise.resolve();
    expect(order).toEqual([]);
    room.state = "connected";
    room.emit("connected");
    await waitFor(() => expect(order).toEqual(["create", "mute", "publish"]));
  });

  it("ordinary calls keep the old behaviour: turn the mic on if nothing is published", async () => {
    const room = fakeRoom();
    render(
      <RoomContext.Provider value={room as unknown as Room}>
        <MicKeepAlive />
      </RoomContext.Provider>,
    );
    await waitFor(() => expect(order).toEqual(["setMicrophoneEnabled(true)"]));
  });
});
