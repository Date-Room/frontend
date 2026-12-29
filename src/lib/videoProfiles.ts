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
  /** Whether this browser can send H.264 at all; undefined when it can't say. */
  canSendH264?: boolean;
  /** For device tests: forces one codec on this browser. See CODEC_KEY. */
  forced?: "h264" | "vp8";
};

/**
 * Device tests need both sides of a comparison on the same build. In the
 * browser's console, then reload the room:
 *   localStorage.setItem("dr_video_codec", "h264")   // or "vp8"
 *   localStorage.removeItem("dr_video_codec")        // back to normal
 */
const CODEC_KEY = "dr_video_codec";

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

/** A Mac computer, in a browser that encodes H.264 on the Mac's own video
 *  chip. Firefox is out: it uses a software encoder it downloads after the
 *  first start, so it would be neither cooler nor certain to work. */
function isMacWithVideoChip(env: BrowserEnv): boolean {
  const mac = /Macintosh/.test(env.userAgent) || env.platform === "MacIntel";
  return mac && !isIosBrowser(env) && !/Firefox\//.test(env.userAgent);
}

/**
 * Which codec this browser should publish its camera in, or undefined to
 * keep the SDK default (VP8).
 *
 * iOS browsers publish H.264: that is the iPhone's hardware encoder, while
 * VP8 there is encoded in software, which is the biggest single heat source
 * in a call (frontend#1). Macs do too, for both ends of the call: a Mac has
 * the same kind of chip, and an iPhone decodes H.264 on its chip but VP8 on
 * its main processor, so every VP8 laptop heated every iPhone it called.
 *
 * Everyone else stays on VP8. Android in particular:
 * when the native Android app published H.264, web receivers saw no video
 * at all, so the native app now makes this same split (H.264 on iOS, VP8 on
 * Android; see `videoPublishOptionsFor` in mobile's packages/av). Windows
 * and Linux wait for the Macs to prove it: their encoders vary by machine.
 */
export function publishVideoCodecFor(env: BrowserEnv): "h264" | undefined {
  if (env.forced) return env.forced === "h264" ? "h264" : undefined;
  if (isIosBrowser(env)) return "h264";
  return isMacWithVideoChip(env) && env.canSendH264 !== false ? "h264" : undefined;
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
    canSendH264: canSendH264(),
    forced: forcedCodec(),
  };
}

function canSendH264(): boolean | undefined {
  try {
    const codecs = RTCRtpSender.getCapabilities("video")?.codecs;
    return codecs?.some((c) => c.mimeType.toLowerCase() === "video/h264");
  } catch {
    return undefined;
  }
}

function forcedCodec(): BrowserEnv["forced"] {
  try {
    const v = localStorage.getItem(CODEC_KEY);
    return v === "h264" || v === "vp8" ? v : undefined;
  } catch {
    return undefined;
  }
}
