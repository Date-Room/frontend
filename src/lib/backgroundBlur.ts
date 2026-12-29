import { useSyncExternalStore } from "react";
import type { LocalVideoTrack, Room, Track, TrackProcessor, VideoProcessorOptions } from "livekit-client";
import { mobilePlatform } from "@/lib/appStores";
import { currentBrowserEnv, isIosBrowser } from "@/lib/videoProfiles";
import { BLUR_ASSETS, BLUR_MODEL } from "@/lib/blurAssets";

/**
 * Blur what is behind you on camera. It happens on this computer, before the
 * picture is sent, so nobody else ever receives the room behind you.
 *
 * Two rules shape this file:
 * - Someone who chose blur is never shown without it. The blur is attached
 *   before the camera is published, and if it can't start, the camera stays
 *   off and says why.
 * - It must not undo the heat work. It is offered on computers only, loads
 *   nothing until it is switched on, and works on fewer frames a second.
 */

const KEY = "dr_blur_background";
/** Finding the person is the costly part and runs once per frame. */
export const BLUR_FPS = 20;
const BLUR_RADIUS = 18;

/* ── The choice, remembered on this computer ── */

let wanted: boolean | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function blurWanted(): boolean {
  if (wanted === null) {
    try {
      wanted = localStorage.getItem(KEY) === "true";
    } catch {
      wanted = false;
    }
  }
  return wanted && blurSupported();
}

export function setBlurWanted(next: boolean): void {
  wanted = next;
  try {
    localStorage.setItem(KEY, String(next));
  } catch {
    /* storage can be unavailable in private modes */
  }
  changed();
}

export function useBlurWanted(): boolean {
  return useSyncExternalStore(subscribe, blurWanted, () => false);
}

/** Computers only: on a phone it would cost the heat the call just saved. */
export function blurSupported(): boolean {
  const env = currentBrowserEnv();
  if (!env || mobilePlatform() !== null || isIosBrowser(env)) return false;
  return (
    typeof VideoFrame !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof WebGL2RenderingContext !== "undefined" &&
    ("MediaStreamTrackGenerator" in window || "captureStream" in HTMLCanvasElement.prototype)
  );
}

/* ── The effect ── */

async function capFrames(track: MediaStreamTrack, max: number) {
  try {
    await track.applyConstraints({ ...track.getConstraints(), frameRate: { max } });
  } catch {
    /* A camera that can't change speed still gets its blur. */
  }
}

// Types only from livekit-client up there: the lobby uses this file too, and
// must not download the call to show a switch.
type Inner = TrackProcessor<Track.Kind.Video, VideoProcessorOptions>;

/** When a camera last stayed off because its blur didn't start. */
let failedStart = 0;
const startFailures = new Set<() => void>();
export const blurJustFailed = () => Date.now() - failedStart < 3000;
export function onBlurStartFailed(fn: () => void): () => void {
  startFailures.add(fn);
  return () => void startFailures.delete(fn);
}
/** Close the camera, light included, rather than show it unblurred. */
function keepOff(track: MediaStreamTrack) {
  track.stop();
  failedStart = Date.now();
  startFailures.forEach((fn) => fn());
}

/**
 * LiveKit's own blur, loaded the first time it is needed. `ownsCamera` means
 * the camera is only being opened to be blurred, so a failure closes it again
 * instead of leaving its light on with nobody using it.
 */
export class BackgroundBlur implements Inner {
  readonly name = "dateroom-blur";
  processedTrack?: MediaStreamTrack;
  private inner?: Inner;
  private source?: MediaStreamTrack;

  constructor(private readonly ownsCamera = false) {}

  async init(opts: VideoProcessorOptions): Promise<void> {
    this.source = opts.track;
    try {
      const { BackgroundProcessor } = await import("@livekit/track-processors");
      const blur = BackgroundProcessor({
        mode: "background-blur",
        blurRadius: BLUR_RADIUS,
        maxFps: BLUR_FPS,
        assetPaths: { tasksVisionFileSet: BLUR_ASSETS, modelAssetPath: BLUR_MODEL },
      });
      // Left alone, it passes its first frame through as it is, to have
      // something to show while it warms up. Here that frame is the secret.
      blur.transformer.isFirstFrame = false;
      this.inner = blur as Inner;
      await capFrames(opts.track, BLUR_FPS);
      await this.inner.init(opts);
      this.processedTrack = this.inner.processedTrack;
    } catch (e) {
      this.inner = undefined;
      if (this.ownsCamera) keepOff(opts.track);
      else await capFrames(opts.track, 30);
      throw e;
    }
  }

  /** The camera was reopened: unmuted, or a different one chosen. */
  async restart(opts: VideoProcessorOptions): Promise<void> {
    if (!this.inner) return this.init(opts);
    this.source = opts.track;
    try {
      await capFrames(opts.track, BLUR_FPS);
      await this.inner.restart(opts);
      this.processedTrack = this.inner.processedTrack;
    } catch (e) {
      keepOff(opts.track);
      throw e;
    }
  }

  async destroy(): Promise<void> {
    await this.inner?.destroy();
    this.inner = undefined;
    this.processedTrack = undefined;
    if (this.source?.readyState === "live") await capFrames(this.source, 30);
  }
}

/**
 * Make a call match the choice: the camera that is on now, and any camera
 * turned on later. Throws if a camera that is on couldn't be blurred, and
 * leaves that camera as it was.
 */
export async function applyBlur(room: Room, on: boolean): Promise<void> {
  const defaults = { ...room.options.videoCaptureDefaults };
  if (on) defaults.processor ??= new BackgroundBlur(true);
  else delete defaults.processor;
  // LiveKit reads this each time it opens a camera.
  room.options.videoCaptureDefaults = defaults;

  const publication = room.localParticipant.getTrackPublication("camera" as Track.Source.Camera);
  const track = publication?.track as LocalVideoTrack | undefined;
  if (!track || Boolean(track.getProcessor()) === on) return;
  if (track.isMuted) {
    // Its camera is closed. Reopening it would send the first frames as they
    // were, so drop it; turning the camera on starts a new one that is right
    // from its first frame.
    await room.localParticipant.unpublishTrack(track);
    return;
  }
  if (!on) {
    await track.stopProcessor();
    return;
  }
  try {
    await track.setProcessor(new BackgroundBlur());
  } catch (e) {
    delete room.options.videoCaptureDefaults.processor;
    throw e;
  }
}
