// Music is audio. The room must never put a video on screen to get it.
//
// George: "there's a bug on the music player on web.. sometimes, it shows a
// video pop up on the bottom left. That should never happen. The whole idea
// is to not stream video."
//
// It was the Safari audio-recovery tile: when the browser blocks unmuted
// autoplay, the unmute has to be a tap INSIDE the YouTube iframe (a
// parent-page click cannot carry user activation across origins), so the
// player was made visible — 280x158 of it, picture and all.
//
// The iframe still has to be laid out at a size where YouTube draws its MINI
// chrome, because the speaker button lives in that strip. What changed is the
// window onto it: cropped to the strip, so the tap that works still works and
// the video is not on screen. This test guards the crop, since the next
// person to touch this file will see an iframe inside a 46px box and assume
// the sizes are a mistake.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/MusicRoom.tsx", "utf8");

describe("the music room shows no video", () => {
  it("crops the recovery tile to YouTube's control strip", () => {
    expect(src).toContain("{ height: 46, borderColor");
    // The iframe keeps its own height inside that window — squashing it to
    // the strip would make YouTube lay out a player with no chrome at all.
    expect(src).toContain('"[&_iframe]:!h-[158px] [&_iframe]:!w-full"');
  });

  it("and never opens a video-sized window while recovering", () => {
    // The old tile. If this string comes back, so has the popup.
    expect(src).not.toContain("{ width: 280, height: 158, borderColor");
  });

  it("keeps the player itself mounted and silent the rest of the time", () => {
    // Off-screen, effectively invisible, behind everything — the normal case.
    expect(src).toContain("opacity: 0.001, zIndex: -1");
  });
});
