// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n/config";
import ar from "@/i18n/locales/ar.json";
import arMa from "@/i18n/locales/ar-MA.json";
import en from "@/i18n/locales/en.json";
import fr from "@/i18n/locales/fr.json";

const api = vi.hoisted(() => ({ rooms: [] as unknown[], squad: { status: "none", mode: "beta" }, card: {} as unknown }));
const JUST_ME = { participants: [{ user_id: "me", display_name: "Ada" }], max_participants: 5 };
vi.mock("@/lib/users", () => ({ getMe: async () => ({ id: "me", display_name: "Ada", email: "ada@example.com" }) }));
vi.mock("@/lib/squad", () => ({ getSquadBeta: async () => api.squad }));
vi.mock("@/lib/rooms", async (orig) => ({
  ...(await orig<object>()),
  listMyRooms: async () => api.rooms,
  getRoomByCode: async () => api.card,
}));
vi.mock("@/lib/billing", async (orig) => ({
  ...(await orig<object>()),
  getBillingConfig: async () => ({ paywall_enabled: true, payment_provider: "store", products: [] }),
  getEntitlement: async () => ({
    has_active_subscription: false, remaining_passes: 0, date_pack_remaining: 0, long_pack_remaining: 0,
    account_tier: "try", account_tier_label: "Try", payment_provider: "store", country_code: null,
  }),
}));

import Home from "./Home";

const room = (n: number, over = {}) => ({
  id: `r${n}`, code: `CODE0${n}`, host_id: "me", persistence: "persistent", state: "active", package: "subscription",
  greeting_headline: null, expires_at: null, ended_at: null, grace_expires_at: null,
  created_at: `2026-12-0${n}T00:00:00Z`, ...over,
});

function show(path: string, rooms: unknown[]) {
  api.rooms = rooms;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><Home /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  localStorage.clear();
  api.squad = { status: "none", mode: "beta" };
  api.card = JUST_ME;
  await i18n.changeLanguage("en");
});
afterEach(cleanup);

/** Arabic counts in more ways than English, so those extra forms are fine. */
const shared = (p: string[]) => p.filter((k) => !/_(zero|two|few|many)$/.test(k)).sort();

/** Every leaf path, so a missing line shows up in the language that lacks it. */
const paths = (v: unknown, at = ""): string[] =>
  v === null || typeof v !== "object" ? [at] : Object.entries(v).flatMap(([k, c]) => paths(c, `${at}.${k}`));

describe("everyday screens copy", () => {
  it.each([["fr", fr], ["ar", ar], ["ar-MA", arMa]])("%s has everything English has", (_, locale) => {
    for (const ns of ["auth", "app", "settings"] as const) {
      expect(shared(paths(locale[ns]))).toEqual(shared(paths(en[ns])));
    }
  });
});

describe("Rooms", () => {
  it("offers search from five rooms, not before", async () => {
    show("/home", [1, 2, 3, 4].map((n) => room(n)));
    await screen.findByText("Your other rooms");
    expect(screen.queryByLabelText("Search rooms")).toBeNull();
    cleanup();
    show("/home", [1, 2, 3, 4, 5].map((n) => room(n)));
    expect(await screen.findByLabelText("Search rooms")).toBeTruthy();
  });

  it("seats who joined and leaves the other chairs free", async () => {
    show("/home", [room(1, { room_kind: "squad" })]);
    expect(await screen.findByText("Just you so far")).toBeTruthy();
    expect(screen.getAllByText("Free seat")).toHaveLength(4);
  });

  // Seats are for one night's call; a squad can have more people than that.
  it("counts a squad's people, not seats it has fewer of", async () => {
    api.card = { participants: ["Ada", "Kofi", "Leila", "Tobi", "Zuri"].map((n, i) => ({ user_id: i ? n : "me", display_name: n })), max_participants: 3 };
    show("/home", [room(1, { room_kind: "squad" })]);
    expect(await screen.findByText("5 people")).toBeTruthy();
    expect(screen.queryByText(/seats taken/)).toBeNull();
    expect(screen.queryByText("Free seat")).toBeNull();
  });

  it("offers both ways in when there are no rooms", async () => {
    show("/home", []);
    expect((await screen.findByRole("link", { name: "Create a room" })).getAttribute("href")).toBe("/create");
    expect(screen.getByRole("link", { name: "Join with a code" }).getAttribute("href")).toBe("/join");
  });
});

describe("Profile's Squad row", () => {
  it("opens the squad room you already have", async () => {
    show("/profile", [room(1, { room_kind: "squad" })]);
    expect((await screen.findByRole("link", { name: "Open your squad" })).getAttribute("href")).toBe("/squad/room/r1");
    expect(screen.queryByText("Request access")).toBeNull();
  });

  it("asks for access only when you have none", async () => {
    show("/profile", []);
    expect((await screen.findByRole("link", { name: "Request access" })).getAttribute("href")).toBe("/squad");
  });
});
