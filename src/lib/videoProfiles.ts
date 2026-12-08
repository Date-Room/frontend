import { VideoPresets, type RoomOptions } from "livekit-client";

// Squad nights: up to six people each receiving everyone (decided
// 2026-10-08, priced in the squad cost model).
// - Laptops capture at 540p with 180p and 360p layers, so a big tile is
//   sharp; phones capture at 360p with a 180p layer, capped lower, to stay
//   cool and spare their data.
// - Everyone pulls each face at the size it is drawn, never doubled for a
//   sharp screen (pixelDensity 1): small tiles get the small layer, so a
//   bigger call costs about the same per seat as a small one.
export function groupRoomOptions(phone: boolean): RoomOptions {
  return {
    adaptiveStream: { pixelDensity: 1 },
    dynacast: true,
    videoCaptureDefaults: {
      resolution: (phone ? VideoPresets.h360 : VideoPresets.h540).resolution,
    },
    publishDefaults: {
      simulcast: true,
      videoSimulcastLayers: phone ? [VideoPresets.h180] : [VideoPresets.h180, VideoPresets.h360],
      // A phone's top layer at 300 kbps instead of 450: less upload data.
      ...(phone ? { videoEncoding: { maxBitrate: 300_000, maxFramerate: 20 } } : {}),
    },
  };
}

/** The bits of `navigator` the codec choice reads. Passed in so the decision
 *  is testable without faking the global. */
export type BrowserEnv = {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
};

/** An iPhone, iPad or iPod browser. Every iOS browser is WebKit underneath,
 *  so Chrome and Firefox there count too. iPadOS 13+ asks for the desktop
 *  site and reports itself as a Mac; a real Mac has no touchscreen, so a
 *  "Mac" with more than one touch point is an iPad. */
export function isIosBrowser(env: BrowserEnv): boolean {
  const ua = env.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  const macLike = /Macintosh/.test(ua) || env.platform === "MacIntel";
  return macLike && (env.maxTouchPoints ?? 0) > 1;
}

/**
 * Which codec this browser should publish its camera in, or undefined to
 * keep the SDK default (VP8).
 *
 * iOS browsers publish H.264: that is the iPhone's hardware encoder, while
 * VP8 there is encoded in software, which is the biggest single heat source
 * in a call (frontend#1). Everyone else stays on VP8. Android in particular:
 * when the native Android app published H.264, web receivers saw no video
 * at all, so the native app now makes this same split (H.264 on iOS, VP8 on
 * Android; see `videoPublishOptionsFor` in mobile's packages/av). Desktops
 * have fans and VP8 decodes everywhere, so they keep what works today.
 */
export function publishVideoCodecFor(env: BrowserEnv): "h264" | undefined {
  return isIosBrowser(env) ? "h264" : undefined;
}

/** `options` with this browser's publish codec applied (unchanged when the
 *  SDK default is right). */
export function withPublishCodec(options: RoomOptions, env: BrowserEnv | null): RoomOptions {
  const videoCodec = env ? publishVideoCodecFor(env) : undefined;
  if (!videoCodec) return options;
  return { ...options, publishDefaults: { ...(options.publishDefaults ?? {}), videoCodec } };
}

/** The current browser's env, or null outside one (tests, SSR). */
export function currentBrowserEnv(): BrowserEnv | null {
  if (typeof navigator === "undefined") return null;
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  };
}
