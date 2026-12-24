// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PlaylistPanel, type PlaylistEntry } from "./PlaylistPanel";

// The list behaves the same on both platforms.
//
// George: "it makes the most sense to have a playlist manager... that
// can have a plus for you to add, a search for you to find, and also let
// you arrange list in order, and click something to play. When something
// is already playing, it should prompt to confirm play now? before
// playing. Let's have a similar behaviour on the web.. just adapted to
// the web UI and UX."

afterEach(cleanup);

const three: PlaylistEntry[] = [
  { id: "a", title: "The first one" },
  { id: "b", title: "A quiet song" },
  { id: "c", title: "The loud one" },
];

function setup(
  over: Partial<Parameters<typeof PlaylistPanel>[0]> = {},
) {
  const onPlay = vi.fn();
  const onRemove = vi.fn();
  const onReorder = vi.fn();
  const onAdd = vi.fn();
  render(
    <PlaylistPanel
      title="Up next"
      entries={three}
      nowPlayingId={null}
      isPlaying={false}
      onPlay={onPlay}
      onRemove={onRemove}
      onReorder={onReorder}
      onAdd={onAdd}
      {...over}
    />,
  );
  return { onPlay, onRemove, onReorder, onAdd };
}

describe("playing from the list", () => {
  it("plays straight away when nothing is on", () => {
    const { onPlay } = setup();
    fireEvent.click(screen.getByText("A quiet song"));
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
    expect(screen.queryByText("Play now?")).toBeNull();
  });

  it("asks first when it would interrupt the room", () => {
    const { onPlay } = setup({ nowPlayingId: "a", isPlaying: true });
    fireEvent.click(screen.getByText("The loud one"));
    expect(screen.getByText("Play now?")).toBeTruthy();
    expect(onPlay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play now" }));
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }));
  });

  it("and backing out changes nothing", () => {
    const { onPlay } = setup({ nowPlayingId: "a", isPlaying: true });
    fireEvent.click(screen.getByText("The loud one"));
    fireEvent.click(screen.getByRole("button", { name: /Keep/ }));
    expect(onPlay).not.toHaveBeenCalled();
    expect(screen.queryByText("Play now?")).toBeNull();
  });

  it("clicking what is already playing asks nothing", () => {
    const { onPlay } = setup({ nowPlayingId: "a", isPlaying: true });
    fireEvent.click(screen.getByText("The first one"));
    expect(screen.queryByText("Play now?")).toBeNull();
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
  });

  it("and a paused room is not an interruption", () => {
    const { onPlay } = setup({ nowPlayingId: "a", isPlaying: false });
    fireEvent.click(screen.getByText("The loud one"));
    expect(screen.queryByText("Play now?")).toBeNull();
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }));
  });
});

describe("finding things", () => {
  it("filters, and does not reorder", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Search the list"), { target: { value: "loud" } });
    expect(screen.getByText("The loud one")).toBeTruthy();
    expect(screen.queryByText("A quiet song")).toBeNull();
    // Dragging row 2 of a filtered list would move something you
    // cannot see, so the rows stop being draggable.
    const rows = screen.getAllByRole("listitem");
    for (const row of rows) expect(row.getAttribute("draggable")).toBe("false");
  });

  it("and says so when nothing matches", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Search the list"), { target: { value: "zzzz" } });
    expect(screen.getByText("Nothing matches that.")).toBeTruthy();
  });

  it("while an unfiltered list can be dragged", () => {
    setup();
    const rows = screen.getAllByRole("listitem");
    for (const row of rows) expect(row.getAttribute("draggable")).toBe("true");
  });
});

describe("the rest of the verbs", () => {
  it("removes one", () => {
    const { onRemove } = setup();
    const row = screen.getByText("A quiet song").closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: /Remove/ }));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
  });

  it("adds", () => {
    const { onAdd } = setup({ entries: [] });
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    expect(onAdd).toHaveBeenCalled();
  });

  it("and an empty list says what to do about it", () => {
    setup({ entries: [], emptyLine: "Paste a link to start the list." });
    expect(screen.getByText("Paste a link to start the list.")).toBeTruthy();
  });
});

describe("the two platforms agree", () => {
  const watch = readFileSync("src/components/WatchTogether.tsx", "utf8");
  const music = readFileSync("src/components/MusicRoom.tsx", "utf8");

  it("Watch speaks the same four list events as mobile", () => {
    for (const name of ["enqueue", "jump_to", "remove_track", "reorder"]) {
      expect(watch, name).toContain(`"${name}"`);
    }
  });

  it("and reads the same durable key", () => {
    expect(watch).toContain("readQueue(durable?.queue)");
    // video_id is the field mobile's WatchItem writes; `id` is accepted
    // too so an older payload still reads.
    expect(watch).toContain('typeof r.video_id === "string"');
  });

  it("every persist carries the list", () => {
    // A durable persist REPLACES the state object, so a play/pause
    // write that left `queue` out would quietly erase a list somebody
    // built on their phone.
    const at = watch.indexOf("function persistWatch(");
    const body = watch.slice(at, at + 1600);
    expect(body).toContain("next.queue ?? queueRef.current");
  });

  it("a dropped reorder payload cannot clear the room", () => {
    expect(watch).toContain("if (next.length > 0) setQueue(next)");
  });

  it("Watch names the ids in its list, and writes the names back", () => {
    // George: "can we retrieve the names of the videos, so that the
    // search works properly? But also looks cleaner than showing the
    // links." A list of ids cannot be searched by name.
    expect(watch).toContain("fetchOEmbed(item.videoId)");
    // Written back to the SHARED list, so the lookup happens once for
    // the room rather than once per person per session — and through
    // `reorder`, which is the event that already replaces a list
    // wholesale, rather than inventing a `rename` the other platform
    // would have to learn.
    const at = watch.indexOf("const unnamed = queue.filter");
    expect(at).toBeGreaterThan(0);
    const body = watch.slice(at, at + 1800);
    expect(body).toContain('sendEvent("reorder"');
    expect(body).toContain("found.size === 0");
  });

  it("and Music gained the two things it was missing", () => {
    // Web's list already had add, drag-to-reorder and clear on the
    // stage — richer than the shared panel, with its own Spotify and
    // SoundCloud resolution. So it gets search and the confirm rather
    // than being replaced by a thinner screen.
    expect(music).toContain('aria-label={tx("Search the playlist")}');
    expect(music).toContain("setAsking(t)");
    expect(music).toContain("Keep listening");
    // Filtered rows are not draggable here either.
    expect(music).toContain("draggable={!searching}");
  });
});
