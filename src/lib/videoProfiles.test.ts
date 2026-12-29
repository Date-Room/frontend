import { describe, expect, it } from "vitest";
import { VideoPresets } from "livekit-client";
import { groupRoomOptions, publishVideoCodecFor, withPublishCodec } from "@/lib/videoProfiles";

describe("groupRoomOptions", () => {
  it("captures laptops at 540p with two smaller layers", () => {
    const o = groupRoomOptions(false);
    expect(o.videoCaptureDefaults?.resolution).toEqual(VideoPresets.h540.resolution);
    expect(o.publishDefaults?.videoSimulcastLayers).toEqual([VideoPresets.h180, VideoPresets.h360]);
    expect(o.publishDefaults?.videoEncoding).toBeUndefined();
  });
  it("keeps phones at 360p, one small layer, and a lower top bitrate", () => {
    const o = groupRoomOptions(true);
    expect(o.videoCaptureDefaults?.resolution).toEqual(VideoPresets.h360.resolution);
    expect(o.publishDefaults?.videoSimulcastLayers).toEqual([VideoPresets.h180]);
    expect(o.publishDefaults?.videoEncoding?.maxBitrate).toBe(300_000);
  });
  it("never pulls faces at double size for a sharp screen", () => {
    for (const phone of [true, false]) {
      expect(groupRoomOptions(phone).adaptiveStream).toEqual({ pixelDensity: 1 });
    }
  });
});

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
const IPAD_OLD =
  "Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1";
// iPadOS 13+ and a real Mac send the same desktop-Safari UA.
const MAC_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const MAC_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("publishVideoCodecFor", () => {
  it("publishes H.264 from iPhone browsers, Safari or not", () => {
    expect(publishVideoCodecFor({ userAgent: IPHONE_SAFARI, platform: "iPhone", maxTouchPoints: 5 })).toBe("h264");
    expect(publishVideoCodecFor({ userAgent: IPHONE_CHROME, platform: "iPhone", maxTouchPoints: 5 })).toBe("h264");
  });

  it("publishes H.264 from an iPad, including one that reports as a Mac", () => {
    expect(publishVideoCodecFor({ userAgent: IPAD_OLD, platform: "iPad", maxTouchPoints: 5 })).toBe("h264");
    expect(publishVideoCodecFor({ userAgent: MAC_SAFARI, platform: "MacIntel", maxTouchPoints: 5 })).toBe("h264");
  });

  it("publishes H.264 from a Mac, which iPhones decode on their chip", () => {
    expect(publishVideoCodecFor({ userAgent: MAC_SAFARI, platform: "MacIntel", maxTouchPoints: 0 })).toBe("h264");
    expect(publishVideoCodecFor({ userAgent: MAC_CHROME, platform: "MacIntel", maxTouchPoints: 0, canSendH264: true })).toBe("h264");
  });

  it("keeps VP8 on a Mac that would encode in software, or not at all", () => {
    const MAC_FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0";
    expect(publishVideoCodecFor({ userAgent: MAC_FIREFOX, platform: "MacIntel", canSendH264: true })).toBeUndefined();
    expect(publishVideoCodecFor({ userAgent: MAC_CHROME, platform: "MacIntel", canSendH264: false })).toBeUndefined();
  });

  it("can be forced either way for a device test", () => {
    expect(publishVideoCodecFor({ userAgent: WINDOWS_CHROME, forced: "h264" })).toBe("h264");
    expect(publishVideoCodecFor({ userAgent: MAC_CHROME, forced: "vp8" })).toBeUndefined();
  });

  it("keeps VP8 on Android, where H.264 left web receivers with no video", () => {
    expect(publishVideoCodecFor({ userAgent: ANDROID_CHROME, platform: "Linux armv81", maxTouchPoints: 5 })).toBeUndefined();
  });

  it("keeps the SDK default on Windows, touchscreen or not", () => {
    expect(publishVideoCodecFor({ userAgent: WINDOWS_CHROME, platform: "Win32", maxTouchPoints: 10 })).toBeUndefined();
  });
});

describe("withPublishCodec", () => {
  const base = groupRoomOptions(true);

  it("adds the codec on iOS and keeps every other publish setting", () => {
    const o = withPublishCodec(base, { userAgent: IPHONE_SAFARI, maxTouchPoints: 5 });
    expect(o.publishDefaults?.videoCodec).toBe("h264");
    expect(o.publishDefaults?.simulcast).toBe(true);
    expect(o.publishDefaults?.videoSimulcastLayers).toEqual(base.publishDefaults?.videoSimulcastLayers);
    expect(o.videoCaptureDefaults).toEqual(base.videoCaptureDefaults);
  });

  it("returns the options untouched elsewhere, or with no browser", () => {
    expect(withPublishCodec(base, { userAgent: ANDROID_CHROME, maxTouchPoints: 5 })).toBe(base);
    expect(withPublishCodec(base, { userAgent: WINDOWS_CHROME })).toBe(base);
    expect(withPublishCodec(base, null)).toBe(base);
  });
});
