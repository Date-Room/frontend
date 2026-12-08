/**
 * Fridge note expiry, through the real component: an expired note leaves
 * the fridge without a deploy or a job, but stays in the stored row
 * (archived, not deleted), and the composer's date chip writes expires_at.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/i18n/config";
import type { FridgeNote } from "@/lib/roomWalls";

let durable: Record<string, unknown> = { notes: [] };
// Like the server: a write becomes the durable state the next render reads.
const persist = vi.fn(async (next: Record<string, unknown>) => {
  durable = next;
});
const sendEvent = vi.fn(async () => {});

vi.mock("@/context/RoomSessionContext", () => ({
  useRoomSession: () => ({
    roomId: "room-1",
    senderId: "me",
    displayName: "Me",
    canPersist: true,
    roomPackage: "couple",
  }),
}));
vi.mock("@/hooks/useActivitySession", () => ({
  useActivitySession: () => ({ session: { persist, sendEvent }, state: durable, version: 1, ready: true }),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn() }) }));

import { FridgeNotes } from "@/components/FridgeNotes";

function note(over: Partial<FridgeNote>): FridgeNote {
  return {
    id: "n",
    text: "hello",
    pinned_by: "partner",
    pinned_by_name: "Sam",
    pinned_at: "2026-12-01T10:00:00Z",
    seen_by: ["partner", "me"],
    ...over,
  };
}

afterEach(() => {
  cleanup();
  persist.mockClear();
  vi.useRealTimers();
});

describe("FridgeNotes expiry", () => {
  it("hides expired notes and keeps the live ones", () => {
    durable = {
      notes: [
        note({ id: "a", text: "Still here" }),
        note({ id: "b", text: "Past its day", expires_at: new Date(Date.now() - 60_000).toISOString() }),
      ],
    };
    render(<FridgeNotes active={false} />);
    expect(screen.getByText("Still here")).toBeInTheDocument();
    expect(screen.queryByText("Past its day")).toBeNull();
    expect(screen.getByText(/^1 note/)).toBeInTheDocument();
  });

  it("takes a note down when its time runs out while the fridge is open", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    durable = {
      notes: [note({ id: "a", text: "Leaving soon", expires_at: new Date(Date.now() + 5_000).toISOString() })],
    };
    render(<FridgeNotes active={false} />);
    expect(screen.getByText("Leaving soon")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(screen.queryByText("Leaving soon")).toBeNull();
  });

  it("keeps expired notes in the stored row when it writes (archive, not delete)", async () => {
    const expired = note({
      id: "old",
      text: "Archived",
      seen_by: ["partner"],
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    });
    durable = { notes: [note({ id: "a", seen_by: ["partner"] }), expired] };
    await act(async () => {
      render(<FridgeNotes active />);
    });
    expect(persist).toHaveBeenCalled();
    const written = (persist.mock.calls[0] as unknown as [{ notes: FridgeNote[] }])[0].notes;
    expect(written.map((n) => n.id).sort()).toEqual(["a", "old"]);
    expect(written.find((n) => n.id === "old")?.expires_at).toBe(expired.expires_at);
  });

  it("writes expires_at from the composer's date chip, and none by default", async () => {
    durable = { notes: [] };
    render(<FridgeNotes active={false} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add a note" })[0]);
    expect(screen.getByRole("button", { name: /No end date/ })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Thinking about you today…"), { target: { value: "Bins out" } });
    const picker = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(picker, { target: { value: "2099-01-02" } });
    expect(screen.getByRole("button", { name: /Gone after/ })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    });
    const written = (persist.mock.calls.at(-1) as unknown as [{ notes: FridgeNote[] }])[0].notes;
    const at = new Date(written[0].expires_at!);
    expect([at.getFullYear(), at.getMonth(), at.getDate()]).toEqual([2099, 0, 3]);
  });

  it("adds no expires_at when the chip is left alone", async () => {
    durable = { notes: [] };
    render(<FridgeNotes active={false} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add a note" })[0]);
    fireEvent.change(screen.getByPlaceholderText("Thinking about you today…"), { target: { value: "Love you" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    });
    const written = (persist.mock.calls.at(-1) as unknown as [{ notes: FridgeNote[] }])[0].notes;
    expect(written[0]).not.toHaveProperty("expires_at");
  });
});
