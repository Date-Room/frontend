// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Room } from "@/lib/rooms";

vi.mock("@/components/squad/InviteGuest", () => ({ InviteGuest: () => null }));
import { SquadMembersSheet } from "./SquadMembersSheet";

afterEach(cleanup);

describe("the squad sheet", () => {
  it("carries the invite itself, and doesn't open on the city field", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SquadMembersSheet
            room={{ id: "r1", code: "ABC123", pin: "1234" } as Room}
            members={undefined}
            selfUserId={null}
            hereIds={new Set()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Squad/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Share" })).toBeTruthy();
    expect(document.activeElement?.tagName).not.toBe("INPUT");
  });
});
