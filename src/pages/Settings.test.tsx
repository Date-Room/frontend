// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n/config";

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: () => ({ user: { is_admin: false } }),
    signOut: async () => undefined,
  },
}));
vi.mock("@/lib/users", () => ({
  getMe: async () => ({
    id: "me",
    email: "ada@example.com",
    display_name: "Ada",
    photo_url: null,
    country: null,
    age_verified: true,
    created_at: "2026-01-01T00:00:00Z",
    referral_code: "ADA123",
  }),
  updateMe: async () => undefined,
  getReferrals: async () => ({ referred_count: 0, share_url: "https://dateroom.io/r/ADA123" }),
}));
vi.mock("@/lib/billing", async (orig) => ({
  ...(await orig<object>()),
  getEntitlement: async () => ({
    has_active_subscription: false,
    remaining_passes: 0,
    date_pack_remaining: 0,
    long_pack_remaining: 0,
    account_tier: "try",
    account_tier_label: "Try",
    payment_provider: "stripe",
    country_code: null,
  }),
}));

import Settings from "./Settings";

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(cleanup);

describe("Settings layout", () => {
  it("uses a wide card with profile and language aligned, and centers invite", async () => {
    show();
    const title = await screen.findByRole("heading", { name: "Edit profile" });
    const card = title.closest(".evening-panel")?.parentElement;
    expect(card?.className).toContain("lg:max-w-5xl");

    const pair = screen.getByRole("heading", { name: "You" }).closest("[data-settings-pair]");
    expect(pair?.className).toMatch(/lg:grid-cols-2/);
    expect(pair?.className).toMatch(/lg:items-stretch/);
    expect(pair?.contains(screen.getByRole("heading", { name: "Language" }))).toBe(true);
    const panels = pair?.querySelectorAll("section.editorial-card");
    expect(panels?.length).toBe(2);

    expect(pair?.contains(screen.getByRole("heading", { name: "Plan and codes" }))).toBe(true);
    const language = screen.getByRole("heading", { name: "Language" });
    const plan = screen.getByRole("heading", { name: "Plan and codes" });
    expect(language.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Invite a friend" }).closest("[data-settings-invite]")).toBeTruthy();

    expect(screen.getByRole("button", { name: "Sign out" }).className).toContain("lp-btn-line");
  });
});
