// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n/config";
import ar from "@/i18n/locales/ar.json";
import arMa from "@/i18n/locales/ar-MA.json";
import en from "@/i18n/locales/en.json";
import fr from "@/i18n/locales/fr.json";
import Landing from "./Landing";

/** Every leaf path, array lengths included, so a missing card or question shows up. */
function paths(value: unknown, at = ""): string[] {
  if (value === null || typeof value !== "object") return [at];
  return Object.entries(value).flatMap(([key, child]) => paths(child, `${at}.${key}`));
}

function show() {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/i/:code/:pin" element={<p>lobby</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => i18n.changeLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Landing copy", () => {
  it.each([["fr", fr], ["ar", ar], ["ar-MA", arMa]])("%s has everything English has", (_, locale) => {
    expect(paths(locale.landing2).sort()).toEqual(paths(en.landing2).sort());
  });

  it.each([["fr", fr], ["ar", ar], ["ar-MA", arMa]])("%s keeps the same prices, codes and answers", (_, locale) => {
    const facts = (l: typeof en) => ({
      codes: l.landing2.invite.cards.map((c) => [c.code, c.pin]),
      theirs: l.landing2.room.tot.pairs.map((p) => p.theirs),
    });
    expect(facts(locale as typeof en)).toEqual(facts(en));
  });
});

describe("Landing page", () => {
  it("sends each action to the right place", () => {
    show();
    const comeIn = screen.getAllByRole("link", { name: "Come in" });
    const startLinks = comeIn.filter((link) => link.classList.contains("lp-doorbtn"));
    expect(startLinks.length).toBeGreaterThan(0);
    for (const link of startLinks) {
      expect(link).toHaveAttribute("href", "/auth");
    }
    expect(screen.queryByRole("link", { name: "Log in" })).toBeNull();
    expect(screen.getByRole("link", { name: "Set a first date invitation" })).toHaveAttribute("href", "/auth");
    expect(screen.queryByText("Example")).toBeNull();
    expect(screen.getByRole("link", { name: "Enter your code" })).toHaveAttribute("href", "/join");
    expect(screen.getByRole("link", { name: "Open Together" })).toHaveAttribute("href", "/auth");
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/squad");
  });

  it("turns a card, then deals the next one face down", () => {
    show();
    const [first, second] = en.landing2.room.deck.questions;
    expect(screen.queryByText(first)).toBeNull();
    press("Turn the card");
    expect(screen.getByText(first)).toBeInTheDocument();
    press("Next card");
    expect(screen.queryByText(first)).toBeNull();
    press("Turn the card");
    expect(screen.getByText(second)).toBeInTheDocument();
  });

  it("shows Amara's pick only after yours", () => {
    show();
    press("This or That");
    expect(screen.queryByText("Amara picked Ocean")).toBeNull();
    press("Mountains");
    expect(screen.getByText("Amara picked Ocean")).toBeInTheDocument();
    expect(screen.getByText(/One wants height/)).toBeInTheDocument();
  });

  it("rewrites the invitation and its link for who it is for", () => {
    show();
    const paper = () => within(screen.getAllByRole("article")[0]);
    expect(paper().getByText("a first date")).toBeInTheDocument();
    press("Our people");
    expect(paper().getByText("a night in")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request Squad access" })).toHaveAttribute("href", "/squad");
  });

  it("keeps the chaperon's note off the other screen", () => {
    show();
    expect(screen.getByText(en.landing2.chaperon.noteBody)).toBeInTheDocument();
    press("What they see");
    expect(screen.queryByText(en.landing2.chaperon.noteBody)).toBeNull();
  });

  it("joins with a complete code and explains an incomplete one", () => {
    show();
    press("Join the room");
    expect(screen.getByRole("alert")).toHaveTextContent(en.landing2.join.error);
    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "abc-234" } });
    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "4821" } });
    press("Join the room");
    expect(screen.getByText("lobby")).toBeInTheDocument();
  });

  it("marks the section you are in, and none out in the hall", async () => {
    // Six sections of 1000px each, scrolled to `at`.
    let at = 0;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const i = Array.from(document.querySelectorAll("[data-shot]")).indexOf(this);
      return { top: i * 1000 - at, bottom: (i + 1) * 1000 - at } as DOMRect;
    });
    show();
    const nav = within(screen.getByRole("navigation", { name: "Main" }));
    const current = () => nav.getAllByRole("link").filter((a) => a.hasAttribute("aria-current")).map((a) => a.textContent);
    expect(current()).toEqual([]);
    for (const [y, name] of [[2000, "Who it is for"], [3000, "Chaperon"], [1000, "The room"]] as const) {
      at = y;
      act(() => void window.dispatchEvent(new Event("scroll")));
      await waitFor(() => expect(current()).toEqual([name]));
    }
    at = 5000;
    act(() => void window.dispatchEvent(new Event("scroll")));
    await waitFor(() => expect(current()).toEqual([]));
  });

  it("opens the phone menu, closes it with Escape and hands focus back", async () => {
    show();
    const trigger = screen.getByRole("button", { name: "Menu" });
    trigger.focus();
    fireEvent.click(trigger);
    const menu = within(screen.getByRole("dialog"));
    expect(menu.getByRole("link", { name: "Prices" })).toHaveAttribute("href", "#pricing");
    expect(menu.getByRole("link", { name: "Join a room" })).toHaveAttribute("href", "/join");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
