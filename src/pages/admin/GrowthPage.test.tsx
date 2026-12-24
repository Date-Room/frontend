import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { MarketRevenue } from "@/lib/admin";
import { marketNotes, marketsFor, marketTotal } from "@/components/admin/RevenueByMarket";

const api = vi.hoisted(() => ({ analytics: vi.fn(), world: vi.fn() }));
vi.mock("@/lib/admin", async (original) => ({
  ...(await original<typeof import("@/lib/admin")>()),
  getAdminAnalytics: api.analytics,
  getAdminWorld: api.world,
  getAdminActivity: vi.fn(async () => ({ items: [], next_before: null, total: 0 })),
}));
vi.mock("@/components/admin/world/WorldGlobe", () => ({
  default: ({ onSelect, selected }: { onSelect: (c: string) => void; selected: string | null }) => <button onClick={() => onSelect("MA")}>map on {selected ?? "everyone"}</button>,
}));
import AdminGrowth from "./AdminGrowth";
import { WorldRedirect } from "./WorldRedirect";

const market = (m: MarketRevenue["market"], over: Partial<MarketRevenue> = {}): MarketRevenue => {
  const currency = { KE: "KES", MA: "MAD", other: "USD" }[m];
  return { market: m, currency, amount: 0, sales: 0, buyers: 0, no_amount: 0, paid: [], ...over };
};
const morocco = market("MA", { amount: 234.22, sales: 3, buyers: 2, no_amount: 1, paid: [{ currency: "MAD", amount: 28, converted: 28 }, { currency: "USD", amount: 20, converted: 206.22 }] });
const country = (code: string, signed_up: number) => ({ country: code, signed_up, new_in_period: 1, opened_a_room: 1, had_a_date: 1, used_again: 1, came_back_later: 1, paid: 1 });
const report = {
  days: 30, include_team: false, tracking_since: null, median_call_seconds: 60,
  countries: [country("KE", 40), country("MA", 10)], platforms: [], channels: [],
  funnel: [{ step: "signed_up", users: 50 }], cohorts: [], rooms_by_package: [], promotions: {}, renewals: {}, closed_reasons: {}, open_ended_unpaid_rooms: [], recent: [],
  daily: [{ day: "2026-12-24", signups: 10, dates: 2, opened: 3, opened_paid: 1, opened_free: 2, active_users: 5 }],
  revenue_by_market: [market("KE", { amount: 1500, sales: 5, buyers: 4, paid: [{ currency: "KES", amount: 1500, converted: 1500 }] }), morocco, market("other")],
  revenue_rates: { as_of: "2026-12-24", source: "x", per_usd: { KES: 130.18, MAD: 10.311 } },
};
const counts = (n: number) => ({ people: n, active_today: n, on_call_now: 1, had_a_date: 0, paid: 0 });

let address = "";
function Address() { const l = useLocation(); address = l.pathname + l.search; return null; }
const open = (at: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[at]}>
      <Address />
      <Routes>
        <Route path="/admin/growth" element={<AdminGrowth />} />
        <Route path="/admin/world" element={<WorldRedirect />} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

beforeEach(() => {
  api.analytics.mockReset().mockResolvedValue(report);
  api.world.mockReset().mockResolvedValue({ countries: [{ country: "KE", ...counts(7) }, { country: "MA", ...counts(3) }], unknown: counts(2), guests_on_call_now: 0 });
});
afterEach(cleanup);

describe("Growth, with the world map in it", () => {
  it("leads with users, growth and what people paid", async () => {
    open("/admin/growth");
    expect(await screen.findByText("+25%")).toBeTruthy();
    const money = screen.getByRole("region", { name: "Revenue from payments" });
    for (const total of ["KES 1,500", "≈ MAD 234", "USD 0"]) expect(within(money).getByText(total)).toBeTruthy();
    expect(within(money).getByText(/1 USD = 130\.18 KES = 10\.311 MAD/)).toBeTruthy();
    // Kenya 7, Morocco 3 and 2 with no known country.
    await waitFor(() => expect(screen.getByText(/active today/, { selector: "p" }).textContent).toBe("12 active today · 3 on a call now"));
  });

  it("filters the whole page from the map, and keeps it in the address", async () => {
    open("/admin/growth");
    fireEvent.click(await screen.findByText("map on everyone"));
    await screen.findByText("map on MA");
    expect(address).toBe("/admin/growth?country=MA");
    await waitFor(() => expect(api.analytics).toHaveBeenLastCalledWith(30, false, expect.objectContaining({ country: "MA" })));
    expect(screen.queryByText("KES 1,500")).toBeNull();
    expect(screen.getByText(/active today/, { selector: "p" }).textContent).toBe("3 active today · 1 on a call now");
  });

  it("hides the live counts under a filter they can't follow, and says so", async () => {
    open("/admin/growth");
    await screen.findByText(/active today/, { selector: "p" });
    fireEvent.change(screen.getByLabelText("Room kind"), { target: { value: "squad" } });
    await screen.findByText(/map and this list show everyone/);
    expect(screen.queryByText(/active today/, { selector: "p" })).toBeNull();
    expect(screen.getByText(/room filter doesn't apply to payments/)).toBeTruthy();
  });

  it("works on a server without the new numbers", async () => {
    const { revenue_by_market: _m, revenue_rates: _r, ...older } = report;
    api.analytics.mockResolvedValue(older);
    open("/admin/growth");
    expect(await screen.findByText("+25%")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Revenue from payments" })).toBeNull();
  });

  it("opens from the old World address, on the same country", async () => {
    open("/admin/world?country=KE");
    await screen.findByText("map on KE");
    expect(address).toBe("/admin/growth?country=KE");
  });
});

describe("revenue cards", () => {
  it("marks a converted total and says what went into it", () => {
    expect(marketTotal(morocco)).toBe("≈ MAD 234");
    expect(marketNotes(morocco)).toEqual(["Includes USD 20, converted", "1 of them from Google Play, amount not reported"]);
    expect(marketTotal(market("other", { amount: 14.98, paid: [{ currency: "USD", amount: 14.98, converted: 14.98 }] }))).toBe("USD 14.98");
  });
  it("keeps money without a rate out of the total, in sight", () => {
    const m = market("other", { amount: 5, paid: [{ currency: "USD", amount: 5, converted: 5 }, { currency: "JPY", amount: 900, converted: null }] });
    expect(marketTotal(m)).toBe("USD 5");
    expect(marketNotes(m)).toEqual(["+ JPY 900, not in the total (no rate)"]);
  });
  it("shows one card for one country", () => {
    const all = [market("KE"), market("MA"), market("other")];
    expect(marketsFor(all, null)).toHaveLength(3);
    expect(marketsFor(all, "ke").map((m) => m.market)).toEqual(["KE"]);
    expect(marketsFor(all, "FR").map((m) => m.market)).toEqual(["other"]);
    expect(marketsFor(all, "unknown").map((m) => m.market)).toEqual(["other"]);
  });
});
