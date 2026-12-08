// @vitest-environment jsdom
// The lobby's "room opens in" countdown ticks every second; the lobby around
// it must not (frontend#1: page-wide 1 Hz tickers kept phones busy
// re-rendering whole screens for one changing number).
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InviteCard } from "@/lib/rooms";

const NOW = new Date("2026-12-08T20:00:00Z").getTime();
let invite: InviteCard;

vi.mock("@/lib/rooms", async (orig) => ({
  ...(await orig<typeof import("@/lib/rooms")>()),
  getRoomByCode: vi.fn(async () => invite),
}));
vi.mock("@/lib/appBanner", () => ({ setSmartAppBanner: vi.fn(), clearSmartAppBanner: vi.fn() }));
vi.mock("@/lib/authClient", () => ({ authClient: { getSession: () => null } }));

// A child the lobby always draws with the same props: it renders exactly
// when the lobby does.
let lobbyRenders = 0;
vi.mock("@/components/AmbientSceneStack", () => ({
  AmbientSceneStack: () => {
    lobbyRenders++;
    return null;
  },
}));

import Lobby from "./Lobby";

function card(over: Partial<InviteCard>): InviteCard {
  return {
    id: "r1",
    code: "ABC234",
    host_display_name: "Sam",
    host_photo_url: null,
    scheduled_for: null,
    expires_at: null,
    state: "scheduled",
    greeting_headline: null,
    greeting_subtext: null,
    persistence: "session",
    participants: [],
    theme_color: null,
    background_id: null,
    package: "single_pass",
    curated_activity_ids: [],
    recap_invite_token: null,
    ...over,
  } as InviteCard;
}

async function mountLobby() {
  render(
    <MemoryRouter initialEntries={["/i/ABC234/1234"]}>
      <Routes>
        <Route path="/i/:id/:pin" element={<Lobby />} />
      </Routes>
    </MemoryRouter>,
  );
  // Let the invite fetch resolve.
  await act(async () => {});
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  lobbyRenders = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Lobby countdown", () => {
  it("ticks the seconds without re-rendering the lobby", async () => {
    // Opens five minutes before an hour from now: 55m to go.
    invite = card({ scheduled_for: new Date(NOW + 60 * 60_000).toISOString() });
    await mountLobby();
    expect(screen.getByText("Room opens in")).toBeInTheDocument();
    expect(screen.getByText("55m 00s")).toBeInTheDocument();

    const settled = lobbyRenders;
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText("54m 59s")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(9000));
    expect(screen.getByText("54m 50s")).toBeInTheDocument();
    expect(lobbyRenders).toBe(settled);
  });

  it("still opens the room the moment the countdown runs out", async () => {
    invite = card({ scheduled_for: new Date(NOW + 5 * 60_000 + 3000).toISOString() });
    await mountLobby();
    expect(screen.getByText("3s")).toBeInTheDocument();
    expect(screen.queryByText("Enter room")).toBeNull();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText("Enter room")).toBeInTheDocument();
  });

  it("still shows an invite as expired once its time passes", async () => {
    invite = card({ expires_at: new Date(NOW + 2000).toISOString() });
    await mountLobby();
    expect(screen.getByText("Enter room")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText(/This invite has expired/)).toBeInTheDocument();
  });
});
