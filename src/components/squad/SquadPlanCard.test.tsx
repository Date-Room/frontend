// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const api = vi.hoisted(() => ({ view: {} as Record<string, unknown> }));
vi.mock("@/lib/squad", async (orig) => ({ ...(await orig<object>()), getSquadPlan: vi.fn(async () => api.view) }));

import { SquadPlanCard } from "./SquadPlanCard";

const ui = (qc: QueryClient, askKey: number) => (
  <QueryClientProvider client={qc}>
    <SquadPlanCard roomId="r1" selfParticipantId="p1" askKey={askKey} />
  </QueryClientProvider>
);
afterEach(cleanup);

describe("being sent to the planner", () => {
  it("opens the form when nothing is planned", async () => {
    api.view = { plan: null, next_night_at: null, members: [] };
    const qc = new QueryClient();
    const { rerender } = render(ui(qc, 0));
    expect(await screen.findByRole("button", { name: "Plan it" })).toBeTruthy();
    rerender(ui(qc, 1));
    expect(screen.queryByRole("button", { name: "Plan it" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Next night"));
  });

  it("shows the plan, and does not reopen the form over it, when there is one", async () => {
    api.view = { plan: null, next_night_at: "2030-01-05T19:00:00Z", members: [] };
    const qc = new QueryClient();
    const { rerender } = render(ui(qc, 0));
    await screen.findByRole("button", { name: "New times" });
    rerender(ui(qc, 1));
    expect(screen.getByRole("button", { name: "New times" })).toBeTruthy();
  });

  it("is where a squad with no nights left is sent, instead of a dead button", () => {
    const src = readFileSync("src/pages/SquadRoom.tsx", "utf8");
    expect(src).toContain("const planFirst = outOfNights && !commerce;");
    expect(src).toContain("askKey={planAsk}");
  });
});
