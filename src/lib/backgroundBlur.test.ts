import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Room, VideoProcessorOptions } from "livekit-client";

const lib = vi.hoisted(() => ({ init: vi.fn(), restart: vi.fn(), destroy: vi.fn(), made: [] as { transformer: { isFirstFrame: boolean } }[] }));
vi.mock("@livekit/track-processors", () => ({
  BackgroundProcessor: () => {
    const p = { transformer: { isFirstFrame: true }, processedTrack: { id: "blurred" }, init: lib.init, restart: lib.restart, destroy: lib.destroy };
    lib.made.push(p);
    return p;
  },
}));
import { BLUR_FPS, BackgroundBlur, applyBlur, blurJustFailed, onBlurStartFailed } from "./backgroundBlur";

const camera = () => ({ readyState: "live", stop: vi.fn(), getConstraints: () => ({ width: 960 }), applyConstraints: vi.fn(async () => {}) });
const opts = (track: ReturnType<typeof camera>) => ({ track }) as unknown as VideoProcessorOptions;

beforeEach(() => {
  lib.made.length = 0;
  for (const f of [lib.init, lib.restart, lib.destroy]) f.mockReset().mockResolvedValue(undefined);
});

describe("the blur", () => {
  it("never lets its first frame through as it is, and works on fewer frames", async () => {
    const track = camera(), blur = new BackgroundBlur(true);
    await blur.init(opts(track));
    expect(lib.made[0].transformer.isFirstFrame).toBe(false);
    expect(track.applyConstraints).toHaveBeenCalledWith({ width: 960, frameRate: { max: BLUR_FPS } });
    expect(blur.processedTrack).toEqual({ id: "blurred" });
  });

  it("closes a camera it was opening when it can't start, and says so", async () => {
    lib.init.mockRejectedValue(new Error("no model"));
    const track = camera(), told = vi.fn(), off = onBlurStartFailed(told);
    await expect(new BackgroundBlur(true).init(opts(track))).rejects.toThrow("no model");
    expect(track.stop).toHaveBeenCalled();
    expect(told).toHaveBeenCalledOnce();
    expect(blurJustFailed()).toBe(true);
    off();
  });

  it("leaves a camera that was already on alone", async () => {
    lib.init.mockRejectedValue(new Error("no model"));
    const track = camera();
    await expect(new BackgroundBlur().init(opts(track))).rejects.toThrow();
    expect(track.stop).not.toHaveBeenCalled();
    expect(track.applyConstraints).toHaveBeenLastCalledWith({ width: 960, frameRate: { max: 30 } });
  });

  it("stays off, not unblurred, when it can't follow a camera that is turned back on", async () => {
    const blur = new BackgroundBlur();
    await blur.init(opts(camera()));
    lib.restart.mockRejectedValue(new Error("lost"));
    const again = camera();
    await expect(blur.restart(opts(again))).rejects.toThrow("lost");
    expect(again.stop).toHaveBeenCalled();
  });
});

describe("matching the call to the choice", () => {
  const room = (track?: object) => {
    const r = {
      options: { videoCaptureDefaults: { resolution: 540 } as Record<string, unknown> },
      localParticipant: { getTrackPublication: () => (track ? { track } : undefined), unpublishTrack: vi.fn(async () => {}) },
    };
    return r as typeof r & Room;
  };
  const track = (over: object = {}) => ({ isMuted: false, getProcessor: () => undefined, setProcessor: vi.fn(async () => {}), stopProcessor: vi.fn(async () => {}), ...over });

  it("blurs the camera that is on, and any opened later", async () => {
    const t = track(), r = room(t);
    await applyBlur(r, true);
    expect(t.setProcessor).toHaveBeenCalledOnce();
    expect(r.options.videoCaptureDefaults).toMatchObject({ resolution: 540, processor: expect.any(BackgroundBlur) });
  });

  it("drops a camera that is off, so turning it on can't show a bare first frame", async () => {
    const t = track({ isMuted: true }), r = room(t);
    await applyBlur(r, true);
    expect(r.localParticipant.unpublishTrack).toHaveBeenCalledWith(t);
    expect(t.setProcessor).not.toHaveBeenCalled();
  });

  it("undoes both when switched off", async () => {
    const t = track({ getProcessor: () => ({}) }), r = room(t);
    r.options.videoCaptureDefaults = { processor: new BackgroundBlur(true) } as never;
    await applyBlur(r, false);
    expect(t.stopProcessor).toHaveBeenCalledOnce();
    expect(r.options.videoCaptureDefaults).not.toHaveProperty("processor");
  });

  it("does nothing when the camera already matches", async () => {
    const t = track({ getProcessor: () => ({}) });
    await applyBlur(room(t), true);
    expect(t.setProcessor).not.toHaveBeenCalled();
    await expect(applyBlur(room(), true)).resolves.toBeUndefined();
  });
});
