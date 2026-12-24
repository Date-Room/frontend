/**
 * Media-device helpers — enumerate/group capture+output devices and
 * remember the user's preferred one per kind. Pure and side-effect-light
 * (localStorage reads/writes are guarded) so the resolution logic is
 * unit-testable. Never hard-fails on a missing device: an unplugged
 * preference resolves to `undefined` = browser/system default.
 */

import { tx } from "@/i18n/tx";
import { mobilePlatform, type MobilePlatform } from "@/lib/appStores";

export type DeviceKind = "audioinput" | "videoinput" | "audiooutput";

const STORAGE_KEYS: Record<DeviceKind, string> = {
  audioinput: "dr_device_audioinput",
  videoinput: "dr_device_videoinput",
  audiooutput: "dr_device_audiooutput",
};

// The browser's magic id for "system default" — we never persist it (an
// empty/removed preference already means default).
const DEFAULT_ID = "default";

export type GroupedDevices = Record<DeviceKind, MediaDeviceInfo[]>;

export function groupDevices(list: MediaDeviceInfo[]): GroupedDevices {
  const grouped: GroupedDevices = { audioinput: [], videoinput: [], audiooutput: [] };
  for (const d of list) {
    if (d.kind === "audioinput" || d.kind === "videoinput" || d.kind === "audiooutput") {
      grouped[d.kind].push(d);
    }
  }
  return grouped;
}

export function loadDevicePreference(kind: DeviceKind): string | undefined {
  try {
    const v = localStorage.getItem(STORAGE_KEYS[kind]);
    return v && v.trim() ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Persist a preference. `null` or the default id clears it (= system default). */
export function saveDevicePreference(kind: DeviceKind, deviceId: string | null): void {
  try {
    if (deviceId && deviceId !== DEFAULT_ID) {
      localStorage.setItem(STORAGE_KEYS[kind], deviceId);
    } else {
      localStorage.removeItem(STORAGE_KEYS[kind]);
    }
  } catch {
    /* ignore — device preference is best-effort */
  }
}

/** The saved id iff still present in `available`; else undefined (default). */
export function pickDevice(
  saved: string | undefined,
  available: MediaDeviceInfo[],
): string | undefined {
  if (!saved) return undefined;
  return available.some((d) => d.deviceId === saved) ? saved : undefined;
}

/**
 * What a picker should show for `selected` ("" = system default) given the
 * devices on hand. A saved id that has vanished (unplugged webcam, cleared
 * site data — ids are per-origin) falls back to "" silently. Before the
 * permission grant browsers hand out blank ids, so nothing can be judged
 * missing yet and the selection is left alone.
 */
export function reconcileSelection(selected: string, available: MediaDeviceInfo[]): string {
  if (!selected) return "";
  if (!available.some((d) => d.deviceId)) return selected;
  return pickDevice(selected, available) ?? "";
}

/** Resolve the persisted preference against the currently available devices. */
export function resolveDevice(
  kind: DeviceKind,
  available: MediaDeviceInfo[],
): string | undefined {
  return pickDevice(loadDevicePreference(kind), available);
}

/** A display name for a device — its label, or a "Microphone 2"-style
 *  fallback when the browser hides labels (pre-permission). */
export function deviceLabel(
  device: MediaDeviceInfo | undefined,
  index: number,
  kind: DeviceKind,
): string {
  if (device?.label) return device.label;
  const noun =
    kind === "videoinput" ? "Camera" : kind === "audiooutput" ? "Speaker" : "Microphone";
  return `${noun} ${index + 1}`;
}

/** Human noun for a kind, for toasts/section headers. */
export function deviceKindNoun(kind: DeviceKind): string {
  return kind === "videoinput" ? tx("Camera") : kind === "audiooutput" ? tx("Speaker") : tx("Microphone");
}

/** Speaker (audiooutput) routing works only where the browser supports
 *  `setSinkId` (Chromium). Safari/Firefox hide the speaker section. */
export function speakerSelectionSupported(): boolean {
  return (
    typeof HTMLMediaElement !== "undefined" &&
    "setSinkId" in HTMLMediaElement.prototype
  );
}

export type FacingMode = "user" | "environment";

const FACING_KEY = "dr_camera_facing";

/** Phones get one flip button instead of a camera list: their labels are
 *  cryptic ("camera2 0, facing back") and front/back is the only choice that
 *  matters. Desktops keep the list (several webcams = several angles). */
export function cameraFlipPreferred(
  platform: MobilePlatform | null = mobilePlatform(),
): boolean {
  return platform !== null;
}

/** The other camera. Anything that isn't the back camera counts as front,
 *  so an unknown facing flips to the back one first. */
export function nextFacingMode(current: string | undefined | null): FacingMode {
  return current === "environment" ? "user" : "environment";
}

export function loadFacingMode(): FacingMode | undefined {
  try {
    const v = localStorage.getItem(FACING_KEY);
    return v === "user" || v === "environment" ? v : undefined;
  } catch {
    return undefined;
  }
}

export function saveFacingMode(mode: FacingMode): void {
  try {
    localStorage.setItem(FACING_KEY, mode);
  } catch {
    /* best-effort, like the device preference */
  }
}

/** Stop every track of the preview being replaced. Switching cameras used
 *  to leave the old one running (its light stayed on, and phones that can
 *  only open one camera at a time then refused the new one). */
export function stopReplacedStream(prev: MediaStream | null, next: MediaStream | null): void {
  if (prev && prev !== next) prev.getTracks().forEach((t) => t.stop());
}

/** A line for a camera the browser refused, or null to stay quiet. */
export function cameraErrorMessage(err: unknown): string | null {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return tx("Camera is blocked. Allow it in your browser's site settings to be seen.");
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return tx("Your camera is busy in another app. Close it there and turn the camera back on.");
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return tx("No camera found on this device.");
  }
  return null;
}
