import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LocalVideoTrack } from "livekit-client";
import "@/i18n/config";

// jsdom has no MediaStreamTrack; LiveKit's facing-mode helper checks for it.
vi.stubGlobal("MediaStreamTrack", class {});

const restartTrack = vi.fn(() => Promise.resolve());
let facing = "user";
// A real LocalVideoTrack prototype (the button checks instanceof) with the
// capture faked out.
const cameraTrack = Object.create(LocalVideoTrack.prototype, {
  restartTrack: { value: restartTrack },
  mediaStreamTrack: { get: () => ({ getSettings: () => ({ facingMode: facing }) }) },
});

vi.mock("@livekit/components-react", () => ({
  useLocalParticipant: () => ({ cameraTrack: { track: cameraTrack } }),
  useRoomContext: () => ({
    options: { videoCaptureDefaults: { resolution: { width: 960, height: 540 } } },
  }),
  useMediaDeviceSelect: () => ({ devices: [], activeDeviceId: "", setActiveMediaDevice: vi.fn() }),
}));

import { FlipCameraButton } from "@/components/DeviceMenu";

beforeEach(() => {
  restartTrack.mockClear();
  localStorage.clear();
});

describe("FlipCameraButton", () => {
  it("swaps to the other camera on the live track and keeps the 540p cap", async () => {
    render(<FlipCameraButton triggerClassName="" iconClassName="" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch camera" }));
    });
    expect(restartTrack).toHaveBeenCalledWith({
      facingMode: "environment",
      resolution: { width: 960, height: 540 },
    });
    expect(localStorage.getItem("dr_camera_facing")).toBe("environment");

    facing = "environment";
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch camera" }));
    });
    expect(restartTrack).toHaveBeenLastCalledWith(
      expect.objectContaining({ facingMode: "user" }),
    );
  });
});
