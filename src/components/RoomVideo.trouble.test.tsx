// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ token: vi.fn() }));
vi.mock("@/lib/rooms", async (orig) => ({ ...(await orig<object>()), livekitToken: api.token }));
vi.mock("@/context/RoomSessionContext", async (orig) => ({
  ...(await orig<object>()),
  useRoomSession: () => ({ roomId: "r1", participantId: "p1", senderId: "u1", presence: [], maxParticipants: 2 }),
}));

import { RoomVideo } from "./RoomVideo";

beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({
    matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  })) as unknown as typeof window.matchMedia;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  api.token.mockReset();
});

describe("when the video can't start", () => {
  it("never shows the server's words, and tries again on request", async () => {
    api.token.mockRejectedValue(new Error("Not found"));
    render(<RoomVideo framed />);
    expect(await screen.findByText(/couldn't start the video/)).toBeTruthy();
    expect(screen.queryByText("Not found")).toBeNull();
    expect(api.token).toHaveBeenCalledTimes(1);

    api.token.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.token).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/couldn't start the video/)).toBeNull();
  });
});
