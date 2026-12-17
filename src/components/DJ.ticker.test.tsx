// @vitest-environment jsdom
// The DJ turn countdown ticks every second; the DJ panel (queue, player,
// paste field) must not re-render with it (frontend#1).
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLimits } from "@/lib/catalogRuntime";

const NOW = new Date("2026-12-08T20:00:00Z").getTime();

vi.mock("@/context/RoomSessionContext", () => ({
  useRoomSession: () => ({ senderId: "me", presence: [], canPersist: true }),
}));
const session = {
  persist: vi.fn(async () => undefined),
  sendEvent: vi.fn(async () => undefined),
  onEvent: () => () => undefined,
  onReaction: () => () => undefined,
};
vi.mock("@/hooks/useActivitySession", () => ({
  useActivitySession: () => ({
    session,
    state: { turn: { current_dj: "me", turn_started_at: new Date(NOW).toISOString() }, playing: false },
  }),
}));

// The paste field is drawn for the DJ with the same props every time: it
// renders exactly when the panel does.
let panelRenders = 0;
vi.mock("@/components/ui/input", () => ({
  Input: () => {
    panelRenders++;
    return null;
  },
}));

import { DJ, djTurnRemaining } from "./DJ";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  panelRenders = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function label(secs: number) {
  return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
}

describe("DJ turn countdown", () => {
  it("ticks the seconds without re-rendering the DJ panel", async () => {
    const turn = getLimits().djTurnMins * 60;
    render(<DJ />);
    await act(async () => {});
    expect(screen.getByText(`You're the DJ · ${label(turn)} left`)).toBeInTheDocument();

    const settled = panelRenders;
    expect(settled).toBeGreaterThan(0);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText(`You're the DJ · ${label(turn - 1)} left`)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByText(`You're the DJ · ${label(turn - 5)} left`)).toBeInTheDocument();
    expect(panelRenders).toBe(settled);
  });
});

describe("djTurnRemaining", () => {
  it("counts down whole seconds from the turn's start and stops at zero", () => {
    expect(djTurnRemaining(NOW, 120, NOW)).toBe(120);
    expect(djTurnRemaining(NOW, 120, NOW + 1999)).toBe(119);
    expect(djTurnRemaining(NOW, 120, NOW + 500_000)).toBe(0);
  });
  it("shows the full turn before anyone has started one", () => {
    expect(djTurnRemaining(null, 120, NOW)).toBe(120);
  });
});
