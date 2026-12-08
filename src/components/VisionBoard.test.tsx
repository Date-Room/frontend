/**
 * The vision board's gallery: tapping a dream opens it in the lightbox with
 * its caption and who added it, and Escape puts you back on the board.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@/i18n/config";

vi.mock("@/context/RoomSessionContext", () => ({
  useRoomSession: () => ({ roomId: "room-1", senderId: "me", displayName: "Me", canPersist: true }),
}));
vi.mock("@/hooks/useActivitySession", () => ({
  useActivitySession: () => ({
    session: { persist: vi.fn(async () => {}), sendEvent: vi.fn(async () => {}) },
    state: {
      items: [
        {
          id: "v1",
          image_url: "https://example.com/kyoto.jpg",
          caption: "Kyoto in the spring",
          x: 0,
          y: 0,
          width: 24,
          shape: "rect",
          z: 1,
          added_by: "partner",
          added_by_name: "Sam",
        },
      ],
    },
    version: 1,
    ready: true,
  }),
}));

import { VisionBoard } from "@/components/VisionBoard";

afterEach(() => cleanup());

describe("VisionBoard lightbox", () => {
  it("opens a tapped dream full-screen and closes on Escape", () => {
    render(<VisionBoard />);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "View Kyoto in the spring" }));
    const dialog = screen.getByRole("dialog", { name: "Kyoto in the spring" });
    expect(dialog).toHaveTextContent("Added by Sam");
    expect(within(dialog).getByRole("button", { name: "Edit" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
