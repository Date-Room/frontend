import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Phones overheated in live rooms (frontend#1): the mood wash is a
// full-viewport blend layer, and a blend makes the GPU re-blend the whole
// screen whenever the video above it repaints. Low-power devices (every
// phone, see useLowPowerMode) get a plain alpha wash; desktops keep the blend.
//
// Read from disk: `?raw` CSS imports are empty in vitest.
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

/** The declarations of the rule whose selector is exactly `selector`. */
function rule(selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  const decls: Record<string, string> = {};
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([a-z-]+)\s*:\s*([^;]+);/g)) {
    decls[m[1]] = m[2].trim();
  }
  return decls;
}

describe("live room mood wash", () => {
  it("actually read the stylesheet", () => {
    expect(css.length).toBeGreaterThan(1000);
  });

  it("keeps the blend on desktop, exactly as before", () => {
    expect(rule(".live-room-ambient")).toMatchObject({
      "mix-blend-mode": "soft-light",
      opacity: "0.88",
    });
    expect(rule('.live-room-ambient[data-photo-backdrop="true"]')).toEqual({
      opacity: "0.78",
      "mix-blend-mode": "screen",
    });
  });

  it("drops the blend and the breathe on low-power devices", () => {
    expect(rule('.live-room-ambient[data-low-power="true"]')).toMatchObject({
      animation: "none",
      "mix-blend-mode": "normal",
    });
  });

  it("drops the blend for the photo backdrop too, which is what every room uses", () => {
    // Two attributes outrank the single-attribute photo rule, whatever the
    // order in the file, so `screen` can't win back on a phone.
    const lite = rule('.live-room-ambient[data-photo-backdrop="true"][data-low-power="true"]');
    expect(lite["mix-blend-mode"]).toBe("normal");
    // Tuned to read close to the screen wash at 0.78: same order, a touch lower.
    const opacity = Number(lite.opacity);
    expect(opacity).toBeGreaterThan(0.5);
    expect(opacity).toBeLessThan(0.78);
  });

  it("never brings a blend back for low-power in any other rule", () => {
    const lowPowerRules = [...css.matchAll(/([^{}]*data-low-power="true"[^{}]*)\{([^}]*)\}/g)];
    expect(lowPowerRules.length).toBeGreaterThan(0);
    for (const [, , body] of lowPowerRules) {
      const blend = body.match(/mix-blend-mode:\s*([a-z-]+)/);
      if (blend) expect(blend[1]).toBe("normal");
    }
  });
});
