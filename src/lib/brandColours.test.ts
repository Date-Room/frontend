import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// From disk: `?raw` hands back an empty string here (see indexCss.test.ts).
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no rule for ${selector}`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at));
};
const token = (body: string, name: string) => body.match(new RegExp(`--${name}: ([^;]+);`))?.[1];

/** A redesign once painted the app wine red over its own brown and amber. */
describe("DateRoom's colours", () => {
  const app = rule(".evening,\n.lp,\n.lp-menu");

  it("keeps the app on warm brown and amber, never red", () => {
    expect(token(app, "background")).toBe("22 20% 12%");
    expect(token(app, "primary-fill")).toBe("33 76% 62%");
    for (const name of ["background", "card", "popover", "secondary", "muted", "border", "input"]) {
      const hue = Number(token(app, name)?.split(" ")[0]);
      expect(hue, name).toBeGreaterThanOrEqual(20);
      expect(hue, name).toBeLessThanOrEqual(40);
    }
  });

  it("gives the landing page and the app the same flat button", () => {
    const landing = rule("\n.lp-btn");
    expect(landing).toContain("background: hsl(var(--primary-fill));");
    expect(landing).not.toMatch(/gradient|inset/);
    expect(rule("  .btn-primary")).toContain("bg-fill");
    expect(rule(".evening .btn-primary")).not.toMatch(/background|shadow/);
  });
});
