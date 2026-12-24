import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({ revoke: vi.fn(async () => ({})), admin: vi.fn(async () => ({})) }));
const user = { id: "u1", email: "kofi@example.com", display_name: "Kofi", account_tier_label: "Try", is_admin: false, is_team: false, location: "KE", created_at: "2026-12-01T10:00:00Z" };
vi.mock("@/lib/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/admin")>()),
  listAdminUsers: async () => ({ items: [user], next_cursor: null, total: 1 }),
  getAdminUser: async () => ({ ...user, has_active_subscription: true }),
  revokeUserSubscription: api.revoke,
  setUserAdmin: api.admin,
}));
vi.mock("@/components/billing/PurchaseHistory", () => ({ PurchaseHistory: () => null }));

import AdminUsers from "./AdminUsers";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function open() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><AdminUsers /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Kofi" }));
}

describe("taking something away asks first", () => {
  it("revokes a subscription only after a second, named confirmation", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Revoke subscription" }));
    expect(screen.getByText(/Revoke the subscription for kofi@example.com\?/)).toBeTruthy();
    expect(api.revoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.revoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Revoke subscription" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, revoke" }));
    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith("u1"));
  });
  it("makes an admin only after a confirmation", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Make admin" }));
    expect(api.admin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, make admin" }));
    await waitFor(() => expect(api.admin).toHaveBeenCalledWith("u1", true));
  });
});
