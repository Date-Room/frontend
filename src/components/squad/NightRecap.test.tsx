// @vitest-environment jsdom
// A night, told back to the squad — and told to every member.
//
// George: "I noticed that recaps are only available to squad room owners..
// but I think we need to make it available to members as well."
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NightRecapBody } from "./NightRecap";
import type { SquadNightRecap } from "@/lib/squad";

const recap: SquadNightRecap = {
  night: { number: 7, started_at: "2026-11-20T20:00:00Z", ends_at: "2026-11-20T22:00:00Z" },
  rounds: 5,
  games: { most_likely: 3, imposter: 2 },
  scores: [
    { participant_id: "p1", name: "Ada", points: 9 },
    { participant_id: "p2", name: "Bo", points: 4 },
  ],
  lore: [
    { key: "best_liar", title: "Best liar", participant_id: "p2", name: "Bo", count: 3 },
  ],
  highlights: [
    {
      game: "imposter",
      kind: "got_away",
      people: ["p2"],
      card: "Airport",
      quote: "I've definitely been there",
      line: "Bo got away with it twice.",
    },
  ],
};

describe("the night recap", () => {
  it("leads with how it finished", () => {
    render(<NightRecapBody recap={recap} selfName="Ada" />);
    expect(screen.getByText("How it finished")).toBeTruthy();
    expect(screen.getByText("1st")).toBeTruthy();
    expect(screen.getByText("9")).toBeTruthy();
  });

  it("keeps the squad's own names for each other", () => {
    render(<NightRecapBody recap={recap} selfName="Ada" />);
    expect(screen.getByText("Best liar · 3×")).toBeTruthy();
  });

  it("retells the moments, with what was said", () => {
    render(<NightRecapBody recap={recap} selfName="Ada" />);
    expect(screen.getByText("Bo got away with it twice.")).toBeTruthy();
    expect(screen.getByText(/I've definitely been there/)).toBeTruthy();
    // The game, by its real name, and the card it was played on.
    expect(screen.getByText(/Imposter · Airport/i)).toBeTruthy();
  });

  it("says what was played, and how much", () => {
    render(<NightRecapBody recap={recap} selfName="Ada" />);
    expect(screen.getByText(/5 rounds/)).toBeTruthy();
  });

  it("and admits when nothing happened rather than printing empty tables", () => {
    render(
      <NightRecapBody
        recap={{ ...recap, rounds: 0, scores: [], lore: [], highlights: [], games: {} }}
      />,
    );
    expect(screen.getByText(/nobody started a game/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers the next night after a quiet one", () => {
    const onPlan = vi.fn();
    render(
      <NightRecapBody
        recap={{ ...recap, rounds: 0, scores: [], lore: [], highlights: [], games: {} }}
        onPlan={onPlan}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Plan the next night" }));
    expect(onPlan).toHaveBeenCalledTimes(1);
  });
});

describe("the lobby gives every member the way in", () => {
  const src = readFileSync("src/pages/SquadRoom.tsx", "utf8");

  it("every night so far opens its recap", () => {
    expect(src).toContain("<NightsLog nights={n} onOpen={setRecapNight} />");
    expect(src).toContain("<NightRecapDialog");
    // Not host-gated anywhere on the way in.
    const at = src.indexOf("function NightsLog");
    const body = src.slice(at, src.indexOf("function StartSeats"));
    expect(body).not.toContain("canRun");
    expect(body).not.toContain("isHost");
  });

  it("and the record is a band of its own, not a tab", () => {
    expect(src).toContain('<Band label={tx("The story so far")}>');
    expect(src).toContain('type Tab = "chat" | "wall" | "board";');
    expect(src).not.toContain('{ id: "league", label: "League" }');
  });

  it("the page reads in bands, tonight first, then the next night, then the story", () => {
    const order = ['<Band label={tx("Tonight")}>', "<SquadPlanCard", '<Band label={tx("The story so far")}>'].map((l) => src.indexOf(l));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("and opens with who is here, not with the balance", () => {
    const header = src.slice(src.indexOf("<header"), src.indexOf("</header>"));
    expect(header).toContain("hereLine(here, live.senderId)");
    expect(header).not.toContain("nightsLeftLabel");
  });
});
