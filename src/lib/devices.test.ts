import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  cameraErrorMessage,
  cameraFlipPreferred,
  loadFacingMode,
  nextFacingMode,
  reconcileSelection,
  saveFacingMode,
  stopReplacedStream,
  deviceLabel,
  groupDevices,
  loadDevicePreference,
  pickDevice,
  resolveDevice,
  saveDevicePreference,
  speakerSelectionSupported,
} from "@/lib/devices";

function dev(deviceId: string, kind: MediaDeviceKind, label = ""): MediaDeviceInfo {
  return { deviceId, kind, label, groupId: "g", toJSON: () => ({}) } as MediaDeviceInfo;
}

beforeEach(() => {
  localStorage.clear();
});

describe("groupDevices", () => {
  it("buckets by kind and ignores unknown kinds", () => {
    const g = groupDevices([
      dev("a", "audioinput"),
      dev("v", "videoinput"),
      dev("s", "audiooutput"),
      dev("a2", "audioinput"),
    ]);
    expect(g.audioinput.map((d) => d.deviceId)).toEqual(["a", "a2"]);
    expect(g.videoinput.map((d) => d.deviceId)).toEqual(["v"]);
    expect(g.audiooutput.map((d) => d.deviceId)).toEqual(["s"]);
  });
});

describe("pickDevice / resolveDevice fallback", () => {
  const available = [dev("mic-a", "audioinput"), dev("mic-b", "audioinput")];

  it("returns the saved device when still present", () => {
    expect(pickDevice("mic-b", available)).toBe("mic-b");
  });

  it("returns undefined when the saved device is unplugged", () => {
    expect(pickDevice("mic-gone", available)).toBeUndefined();
  });

  it("returns undefined when nothing is saved", () => {
    expect(pickDevice(undefined, available)).toBeUndefined();
  });

  it("resolveDevice reads the saved preference and applies the fallback", () => {
    saveDevicePreference("audioinput", "mic-a");
    expect(resolveDevice("audioinput", available)).toBe("mic-a");
    saveDevicePreference("audioinput", "mic-unplugged");
    expect(resolveDevice("audioinput", available)).toBeUndefined();
  });
});

describe("saveDevicePreference", () => {
  it("persists a real device and clears on default/null", () => {
    saveDevicePreference("videoinput", "cam-1");
    expect(loadDevicePreference("videoinput")).toBe("cam-1");
    saveDevicePreference("videoinput", "default");
    expect(loadDevicePreference("videoinput")).toBeUndefined();
    saveDevicePreference("videoinput", "cam-1");
    saveDevicePreference("videoinput", null);
    expect(loadDevicePreference("videoinput")).toBeUndefined();
  });
});

describe("deviceLabel", () => {
  it("uses the label when present", () => {
    expect(deviceLabel(dev("x", "audioinput", "AirPods"), 0, "audioinput")).toBe("AirPods");
  });
  it("falls back to a numbered noun when the label is empty", () => {
    expect(deviceLabel(dev("x", "audioinput"), 1, "audioinput")).toBe("Microphone 2");
    expect(deviceLabel(undefined, 0, "videoinput")).toBe("Camera 1");
    expect(deviceLabel(undefined, 2, "audiooutput")).toBe("Speaker 3");
  });
});

describe("speakerSelectionSupported", () => {
  it("reflects setSinkId presence on HTMLMediaElement", () => {
    const had = "setSinkId" in HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.setSinkId = () => Promise.resolve();
    expect(speakerSelectionSupported()).toBe(true);
    if (!had) {
      delete (HTMLMediaElement.prototype as Partial<HTMLMediaElement>).setSinkId;
      expect(speakerSelectionSupported()).toBe(false);
    }
    vi.restoreAllMocks();
  });
});

describe("camera preview", () => {
  it("stops the old camera when a new one replaces it", () => {
    const stop = vi.fn();
    const prev = { getTracks: () => [{ stop }, { stop }] } as unknown as MediaStream;
    const next = { getTracks: () => [] } as unknown as MediaStream;
    stopReplacedStream(prev, next);
    expect(stop).toHaveBeenCalledTimes(2);
    stop.mockClear();
    stopReplacedStream(next, next);
    stopReplacedStream(null, next);
    expect(stop).not.toHaveBeenCalled();
  });

  it("says why the camera didn't open, and stays quiet on unknown errors", () => {
    expect(cameraErrorMessage({ name: "NotAllowedError" })).toMatch(/blocked/);
    expect(cameraErrorMessage({ name: "NotReadableError" })).toMatch(/busy/);
    expect(cameraErrorMessage(new Error("x"))).toBeNull();
  });
});

describe("reconcileSelection", () => {
  const mics = [dev("mic-a", "audioinput", "Built-in"), dev("mic-b", "audioinput", "Headset")];

  it("keeps a remembered device that is still plugged in", () => {
    expect(reconcileSelection("mic-b", mics)).toBe("mic-b");
  });

  it("falls back to system default when the remembered device is gone", () => {
    expect(reconcileSelection("unplugged-webcam", mics)).toBe("");
  });

  it("can't judge before the permission grant, when ids are blank", () => {
    const hidden = [dev("", "audioinput"), dev("", "audioinput")];
    expect(reconcileSelection("mic-b", hidden)).toBe("mic-b");
    expect(reconcileSelection("mic-b", [])).toBe("mic-b");
  });

  it("leaves system default alone", () => {
    expect(reconcileSelection("", mics)).toBe("");
  });
});

describe("camera flip", () => {
  it("is for phones; desktops keep the camera list", () => {
    expect(cameraFlipPreferred("ios")).toBe(true);
    expect(cameraFlipPreferred("android")).toBe(true);
    expect(cameraFlipPreferred(null)).toBe(false);
  });

  it("toggles front and back, starting with the back camera from unknown", () => {
    expect(nextFacingMode("user")).toBe("environment");
    expect(nextFacingMode("environment")).toBe("user");
    expect(nextFacingMode(undefined)).toBe("environment");
    expect(nextFacingMode("left")).toBe("environment");
  });

  it("remembers the facing and ignores junk in storage", () => {
    expect(loadFacingMode()).toBeUndefined();
    saveFacingMode("environment");
    expect(loadFacingMode()).toBe("environment");
    localStorage.setItem("dr_camera_facing", "sideways");
    expect(loadFacingMode()).toBeUndefined();
  });
});
