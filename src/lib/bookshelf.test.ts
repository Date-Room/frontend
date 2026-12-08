import { describe, expect, it } from "vitest";
import {
  enrichItem,
  findPartnerId,
  heuristicFromUrl,
  isFinished,
  legacyStatus,
  nextProgress,
  progressFor,
  shelfKind,
  withProgress,
} from "@/lib/bookshelf";
import { parseFridge, type FridgeItem } from "@/lib/roomWalls";

// "She finished it, I'm halfway through" — frontend#6. Progress is per
// person; rows written before that are read through their old status.

function item(over: Partial<FridgeItem> = {}): FridgeItem {
  return { id: "i1", kind: "book", title: "Circe", status: "todo", added_by: "me", ...over };
}

describe("reading old rows", () => {
  it("todo means neither of you has started", () => {
    const old = item({ status: "todo" });
    expect(progressFor(old, "me")).toBe("not_started");
    expect(progressFor(old, "kiki")).toBe("not_started");
  });

  it("done means you both finished", () => {
    const old = item({ status: "done" });
    expect(progressFor(old, "me")).toBe("done");
    expect(progressFor(old, "kiki")).toBe("done");
    expect(isFinished(old, "me", "kiki")).toBe(true);
  });

  it("parseFridge keeps covers and progress, and drops junk in either", () => {
    const parsed = parseFridge({
      items: [
        {
          id: "a",
          title: "Circe",
          status: "todo",
          image: "https://covers.openlibrary.org/b/id/1-L.jpg",
          progress: { me: "in_progress", kiki: "done", bad: "halfway", "": "done" },
        },
        { id: "b", title: "Old", status: "done", image: "javascript:alert(1)", progress: [] },
      ],
    });
    expect(parsed.items[0].image).toBe("https://covers.openlibrary.org/b/id/1-L.jpg");
    expect(parsed.items[0].progress).toEqual({ me: "in_progress", kiki: "done" });
    expect(parsed.items[1].image).toBeUndefined();
    expect(parsed.items[1].progress).toBeUndefined();
    expect(parsed.items[1].status).toBe("done");
  });
});

describe("changing your own progress", () => {
  it("cycles not started → in progress → finished → not started", () => {
    expect(nextProgress("not_started")).toBe("in_progress");
    expect(nextProgress("in_progress")).toBe("done");
    expect(nextProgress("done")).toBe("not_started");
  });

  it("writes your partner down as they were, so their state never shifts under them", () => {
    const next = withProgress(item({ status: "done" }), "me", "kiki", "not_started");
    expect(next.progress).toEqual({ me: "not_started", kiki: "done" });
    // Old mobile builds read `status`: not everyone is done any more.
    expect(next.status).toBe("todo");
    expect(progressFor(next, "kiki")).toBe("done");
  });

  it("only calls it done for mobile once you both are", () => {
    const halfway = withProgress(item(), "me", "kiki", "done");
    expect(halfway.status).toBe("todo");
    expect(isFinished(halfway, "me", "kiki")).toBe(false);
    const both = withProgress({ ...halfway, progress: { ...halfway.progress, kiki: "in_progress" } }, "kiki", "me", "done");
    expect(both.status).toBe("done");
    expect(isFinished(both, "me", "kiki")).toBe(true);
  });

  it("on your own, finishing doesn't claim your partner finished too", () => {
    expect(legacyStatus({ me: "done" })).toBe("todo");
    const solo = withProgress(item(), "me", null, "done");
    expect(solo.status).toBe("todo");
  });
});

describe("finding your partner", () => {
  it("prefers someone who has already used the shelf over who is online", () => {
    const items = [item({ added_by: "me" }), item({ id: "i2", added_by: "kiki" })];
    expect(findPartnerId("me", items, [{ user_id: "other" }])).toBe("kiki");
  });

  it("falls back to presence, skipping guests", () => {
    expect(findPartnerId("me", [item()], [{ user_id: "guest-1" }, { sender_id: "kiki" }])).toBe("kiki");
    expect(findPartnerId("me", [item()], [])).toBeNull();
  });
});

describe("what a pasted link is, before the preview lands", () => {
  it("reads the title out of an Amazon URL instead of saying 'amazon'", () => {
    expect(
      heuristicFromUrl("https://www.amazon.com/Midnight-Library-Novel-Matt-Haig/dp/0525559477/ref=x"),
    ).toEqual({ title: "Midnight Library Novel Matt Haig", kind: "book" });
  });

  it("uses a blog post's slug, and the host when there's nothing better", () => {
    expect(heuristicFromUrl("https://blog.example.com/2024/ten-rainy-day-dates.html").title).toBe(
      "Ten rainy day dates",
    );
    expect(heuristicFromUrl("https://www.example.com/")).toEqual({ title: "example.com", kind: "link" });
  });

  it("puts video links on the watch list", () => {
    expect(heuristicFromUrl("https://www.youtube.com/watch?v=abc").kind).toBe("watch");
    expect(heuristicFromUrl("https://www.imdb.com/title/tt14452776/").kind).toBe("watch");
  });
});

describe("folding a preview in", () => {
  it("takes the real title and cover", () => {
    const next = enrichItem(item({ title: "Midnight Library Novel", kind: "book" }), {
      title: "The Midnight Library",
      author: "Matt Haig",
      is_book: true,
      image: "https://covers.openlibrary.org/b/id/1-L.jpg",
      kind: "book",
    });
    expect(next).toMatchObject({
      title: "The Midnight Library",
      author: "Matt Haig",
      image: "https://covers.openlibrary.org/b/id/1-L.jpg",
      kind: "book",
    });
  });

  it("maps film and TV to the watch list, and never downgrades to a plain link", () => {
    expect(shelfKind("film")).toBe("watch");
    expect(shelfKind("tv")).toBe("watch");
    expect(shelfKind("music")).toBe("link");
    const book = enrichItem(item({ kind: "book" }), { title: "X", is_book: false, kind: "link" });
    expect(book.kind).toBe("book");
  });
});
