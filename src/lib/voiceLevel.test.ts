import { describe, expect, it } from "vitest";
import { VOICE_RING_MS, nextVoiceLevel } from "./voiceLevel";

describe("the speaking ring", () => {
  it("moves about 15 times a second", () => {
    expect(1000 / VOICE_RING_MS).toBeGreaterThan(14);
    expect(1000 / VOICE_RING_MS).toBeLessThan(16);
  });
  it("jumps up with a voice and falls away more slowly", () => {
    expect(nextVoiceLevel(0, 1)).toBeCloseTo(0.9);
    expect(nextVoiceLevel(1, 0)).toBeCloseTo(0.6);
  });
  it("comes to a full stop within a second of silence", () => {
    let level = 1, steps = 0;
    while (level > 0) { level = nextVoiceLevel(level, 0); steps += 1; }
    expect(steps * VOICE_RING_MS).toBeLessThan(1000);
    expect(nextVoiceLevel(0, 0)).toBe(0);
  });
});
