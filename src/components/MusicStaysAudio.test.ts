// Music is audio. The room must never put a video on screen to get it.
//
// George: "there's a bug on the music player on web.. sometimes, it shows a
// video pop up on the bottom left. That should never happen. The whole idea
// is to not stream video." Then, after a first attempt that merely cropped
// that tile down to YouTube's control strip: "I still see the mini video
// player in music on web. I shouldn't !!!!!"
//
// Both true. The tile existed because a parent-page click cannot carry user
// activation across origins, so the unmute had to be a tap inside the
// iframe — and the iframe had to be visible for that tap to find anything.
// There is no size of video that is the right answer in a music room. The
// player is invisible full stop; the prompt is ours, and the tap rebuilds
// the player inside the gesture, which is allowed to start with sound.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/MusicRoom.tsx", "utf8");

describe("the music room shows no video", () => {
  it("keeps the player invisible, always", () => {
    expect(src).toContain("opacity: 0.001, zIndex: -1");
    // No visible tile in any form: not the original, not the crop.
    expect(src).not.toContain("{ width: 280, height: 158, borderColor");
    expect(src).not.toContain("{ height: 46, borderColor");
    expect(src).not.toContain("dr-sound-tile");
    expect(src).not.toContain("h-[158px]");
  });

  it("and asks with words instead", () => {
    expect(src).toContain("Tap to turn the sound on");
    const at = src.indexOf("Tap to turn the sound on");
    const block = src.slice(at - 1200, at);
    expect(block).toContain("needsAudioGesture && playing");
    expect(block).toContain("onClick={enableAudio}");
  });

  it("the tap rebuilds the player inside the gesture", () => {
    // What the visible tile was really buying: a player created during a
    // user interaction may start with sound.
    const at = src.indexOf("const enableAudio = useCallback(");
    const body = src.slice(at, at + 1400);
    expect(body).toContain("recoveryRef.current = true");
    expect(body).toContain("setPlayerEpoch((n) => n + 1)");
    expect(body).toContain("engPlay()");
  });

  it("and nothing flips the player visible on its own any more", () => {
    // The old effect watched needsAudioGesture and showed the tile.
    expect(src).not.toContain("!recoveryRef.current) {\n      recoveryRef.current = true;");
    expect(src).not.toContain("controls: recovering ? 1 : 0");
  });
});
