// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@/i18n/config";
import i18n from "@/i18n/config";
import type { LinkPreview, TitleCandidate } from "@/lib/linkPreview";

// frontend#6: covers on the shelf, one box to paste or type into, and
// progress per person ("she finished it, I'm halfway through").

const persist = vi.fn<(state: Record<string, unknown>) => Promise<void>>();
const sendEvent = vi.fn();
const shelf: { state: Record<string, unknown> | null } = { state: null };
const preview = vi.fn<(url: string) => Promise<LinkPreview | null>>();
const search = vi.fn<(q: string) => Promise<TitleCandidate[]>>();

vi.mock("@/context/RoomSessionContext", () => ({
  useRoomSession: () => ({
    senderId: "me",
    displayName: "Jun",
    photoUrl: null,
    canPersist: true,
    presence: [],
  }),
}));

vi.mock("@/hooks/useActivitySession", () => ({
  useActivitySession: () => ({
    session: { persist, sendEvent },
    state: shelf.state,
    ready: true,
  }),
}));

vi.mock("@/lib/linkPreview", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/linkPreview")>();
  return {
    ...real,
    fetchLinkPreview: (url: string) => preview(url),
    searchTitles: (q: string) => search(q),
  };
});

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { Bookshelf } from "@/components/Bookshelf";

type Item = Record<string, unknown>;

function lastItems(): Item[] {
  const call = persist.mock.calls.at(-1);
  return (call?.[0].items ?? []) as Item[];
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  persist.mockReset().mockResolvedValue(undefined);
  sendEvent.mockReset();
  preview.mockReset();
  search.mockReset().mockResolvedValue([]);
  shelf.state = {
    items: [
      // Written before per-person progress: shared status only.
      { id: "old-todo", kind: "book", title: "Circe", status: "todo", added_by: "kiki", added_by_name: "Kiki" },
      { id: "old-done", kind: "book", title: "Piranesi", status: "done", added_by: "me" },
      {
        id: "covered",
        kind: "book",
        title: "The Midnight Library",
        status: "todo",
        added_by: "me",
        image: "https://covers.openlibrary.org/b/id/1-L.jpg",
        progress: { me: "in_progress", kiki: "done" },
      },
    ],
  };
});

afterEach(cleanup);

function card(title: string): HTMLElement {
  const el = screen.getAllByTestId("shelf-card").find((c) => within(c).queryAllByText(title).length > 0);
  if (!el) throw new Error(`no card for ${title}`);
  return el;
}

describe("the shelf", () => {
  it("shows covers, and a gradient spine when there is none", () => {
    render(<Bookshelf />);
    expect(within(card("The Midnight Library")).getByTestId("shelf-cover-image")).toHaveAttribute(
      "src",
      "https://covers.openlibrary.org/b/id/1-L.jpg",
    );
    expect(within(card("Circe")).getByTestId("shelf-cover-placeholder")).toBeTruthy();
  });

  it("falls back to the spine when a cover fails to load", () => {
    render(<Bookshelf />);
    fireEvent.error(within(card("The Midnight Library")).getByTestId("shelf-cover-image"));
    expect(within(card("The Midnight Library")).getByTestId("shelf-cover-placeholder")).toBeTruthy();
  });

  it("reads old rows: todo is on the to-read shelf with nobody started, done is finished", () => {
    render(<Bookshelf />);
    const circe = card("Circe");
    expect(within(circe).getByRole("button", { name: "You: Not started. Tap to change." })).toBeTruthy();
    expect(within(circe).getByRole("img", { name: "Kiki: Not started" })).toBeTruthy();
    expect(screen.queryByText("Piranesi")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Finished \(1\)/ }));
    expect(within(card("Piranesi")).getByRole("img", { name: "Kiki: Finished" })).toBeTruthy();
  });

  it("shows each of you where you are, and only your own face is a button", () => {
    render(<Bookshelf />);
    const c = card("The Midnight Library");
    expect(within(c).getByRole("button", { name: "You: In progress. Tap to change." })).toBeTruthy();
    expect(within(c).getByRole("img", { name: "Kiki: Finished" })).toBeTruthy();
    expect(within(c).queryByRole("button", { name: /Kiki/ })).toBeNull();
  });

  it("never puts a question mark on a face", () => {
    render(<Bookshelf />);
    for (const c of screen.getAllByTestId("shelf-card")) {
      expect(c.textContent).not.toContain("?");
    }
  });

  it("tapping your face moves you on, writes your partner down as they were, and keeps status for mobile", async () => {
    render(<Bookshelf />);
    fireEvent.click(within(card("Circe")).getByRole("button", { name: /^You:/ }));
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    const circe = lastItems().find((i) => i.id === "old-todo");
    expect(circe?.progress).toEqual({ me: "in_progress", kiki: "not_started" });
    expect(circe?.status).toBe("todo");
  });

  it("finishing the one your partner already finished moves it to finished for both, mobile included", async () => {
    render(<Bookshelf />);
    fireEvent.click(within(card("The Midnight Library")).getByRole("button", { name: /^You:/ }));
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    const it = lastItems().find((i) => i.id === "covered");
    expect(it?.progress).toEqual({ me: "done", kiki: "done" });
    expect(it?.status).toBe("done");
  });
});

describe("adding", () => {
  function openAdd() {
    render(<Bookshelf />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add to shelf" })[0]);
    return screen.getByRole("textbox", { name: /Paste a link or type a title/ });
  }

  it("a pasted link goes on the shelf at once with a title from the URL, and the cover follows", async () => {
    let land!: (p: LinkPreview) => void;
    preview.mockReturnValue(new Promise((r) => (land = r)));
    const box = openAdd();
    const url = "https://www.amazon.com/Midnight-Library-Novel-Matt-Haig/dp/0525559477";
    fireEvent.change(box, { target: { value: url } });
    fireEvent.submit(box.closest("form")!);

    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    const added = lastItems().at(-1)!;
    expect(added).toMatchObject({
      title: "Midnight Library Novel Matt Haig",
      kind: "book",
      url,
      status: "todo",
      progress: { me: "not_started", kiki: "not_started" },
    });
    expect(added.image).toBeUndefined();
    expect(sendEvent).toHaveBeenCalledWith("added", {});

    await act(async () => {
      land({
        title: "The Midnight Library",
        author: "Matt Haig",
        is_book: true,
        image: "https://covers.openlibrary.org/b/id/9-L.jpg",
        kind: "book",
      });
    });
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(2));
    const enriched = lastItems().find((i) => i.id === added.id);
    expect(enriched).toMatchObject({
      title: "The Midnight Library",
      author: "Matt Haig",
      image: "https://covers.openlibrary.org/b/id/9-L.jpg",
    });
    // Nothing else on the shelf was lost on the way.
    expect(lastItems()).toHaveLength(4);
  });

  it("a link whose preview never comes stays on the shelf with its URL title", async () => {
    preview.mockResolvedValue(null);
    const box = openAdd();
    fireEvent.change(box, { target: { value: "https://blog.example.com/ten-rainy-day-dates" } });
    fireEvent.submit(box.closest("form")!);
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(preview).toHaveBeenCalled());
    expect(persist).toHaveBeenCalledTimes(1);
    expect(lastItems().at(-1)).toMatchObject({ title: "Ten rainy day dates", kind: "link" });
  });

  it("a typed title shows covers to pick from, and picking one adds it", async () => {
    search.mockResolvedValue([
      { title: "The Bear", kind: "tv", image: "https://is1-ssl.mzstatic.com/b/600x600bb.jpg", year: 2022 },
      { title: "The Bear", author: "Andrew Krivak", kind: "book", image: null },
    ]);
    const box = openAdd();
    fireEvent.change(box, { target: { value: "the bear" } });
    const pick = await screen.findByRole("button", { name: /The Bear TV · 2022/ });
    expect(search).toHaveBeenCalledWith("the bear");
    fireEvent.click(pick);
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    expect(lastItems().at(-1)).toMatchObject({
      title: "The Bear",
      kind: "watch",
      image: "https://is1-ssl.mzstatic.com/b/600x600bb.jpg",
    });
    expect(preview).not.toHaveBeenCalled();
  });

  it("a title with no matches can still be added as typed", async () => {
    const box = openAdd();
    fireEvent.change(box, { target: { value: "Our camping list" } });
    await screen.findByText(/No covers found/);
    fireEvent.click(screen.getByRole("button", { name: "Add “Our camping list” as typed" }));
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    expect(lastItems().at(-1)).toMatchObject({ title: "Our camping list", kind: "book" });
  });
});

describe("in every language", () => {
  it.each(["fr", "ar", "ar-MA"])("%s has every new string", async (lng) => {
    const en = i18n.getResourceBundle("en", "translation").bookshelf as Record<string, unknown>;
    const other = i18n.getResourceBundle(lng, "translation").bookshelf as Record<string, unknown>;
    const keys = (o: Record<string, unknown>, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        v && typeof v === "object" ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`],
      );
    expect(keys(other).sort()).toEqual(keys(en).sort());
  });
});
