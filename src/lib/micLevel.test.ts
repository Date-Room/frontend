import { describe, expect, it } from "vitest";
import { levelFromTimeDomain, smoothLevel } from "@/lib/micLevel";

describe("levelFromTimeDomain", () => {
  it("reads silence (and a muted track) as zero", () => {
    expect(levelFromTimeDomain(new Uint8Array(256).fill(128))).toBe(0);
    expect(levelFromTimeDomain(new Uint8Array(0))).toBe(0);
  });

  it("grows with loudness and caps at one", () => {
    const quiet = new Uint8Array(256).map((_, i) => (i % 2 ? 132 : 124));
    const loud = new Uint8Array(256).map((_, i) => (i % 2 ? 160 : 96));
    const clipped = new Uint8Array(256).map((_, i) => (i % 2 ? 255 : 0));
    const q = levelFromTimeDomain(quiet);
    const l = levelFromTimeDomain(loud);
    expect(q).toBeGreaterThan(0);
    expect(l).toBeGreaterThan(q);
    expect(levelFromTimeDomain(clipped)).toBe(1);
  });
});

describe("smoothLevel", () => {
  it("rises at once and decays gently", () => {
    expect(smoothLevel(0.1, 0.8)).toBe(0.8);
    expect(smoothLevel(0.8, 0)).toBeCloseTo(0.68);
  });
});
