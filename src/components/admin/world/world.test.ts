import { beforeEach, describe, expect, it, vi } from "vitest";
import { geoDistance } from "d3-geo";
import { ApiError } from "@/lib/api";
import type { AdminWorld } from "@/lib/admin";

const api = vi.hoisted(() => ({ world: vi.fn(), growth: vi.fn() }));
vi.mock("@/lib/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/admin")>()),
  getAdminWorld: api.world,
  getAdminAnalytics: api.growth,
}));

import { placeLabels } from "./labels";
import { codeOfShape, placeOf } from "./places";
import { duskLine, skyPhase, subsolarPoint, wrap } from "./sun";
import { eveningLine, fromGrowth, fromWorld, loadWorld, type WorldRow } from "./worldData";

const NAIROBI = { lon: 36.8, lat: -1.3 };
const LONDON = { lon: -0.1, lat: 51.5 };
const counts = (people: number, on = 0) => ({ people, active_today: 0, on_call_now: on, had_a_date: 0, paid: 0 });
const row = (country: string, people: number): WorldRow => ({ country, ...counts(people) });

describe("the sun", () => {
  it("stands over the tropics at the solstices and the equator at the equinox", () => {
    expect(subsolarPoint(new Date("2026-06-21T12:00:00Z")).lat).toBeCloseTo(23.4, 0);
    expect(subsolarPoint(new Date("2026-12-21T12:00:00Z")).lat).toBeCloseTo(-23.4, 0);
    expect(Math.abs(subsolarPoint(new Date("2026-03-20T15:00:00Z")).lat)).toBeLessThan(0.5);
    expect(Math.abs(subsolarPoint(new Date("2026-12-23T12:00:00Z")).lon)).toBeLessThan(2);
  });
  it("knows day, evening, night and morning in known places", () => {
    expect(skyPhase(NAIROBI, new Date("2026-12-23T09:00:00Z"))).toBe("day"); // noon
    expect(skyPhase(NAIROBI, new Date("2026-12-23T17:00:00Z"))).toBe("evening"); // 8pm
    expect(skyPhase(NAIROBI, new Date("2026-12-23T23:00:00Z"))).toBe("night"); // 2am
    expect(skyPhase(NAIROBI, new Date("2026-12-23T03:20:00Z"))).toBe("morning"); // 6:20am
    expect(skyPhase(LONDON, new Date("2026-12-23T18:00:00Z"))).toBe("evening");
    expect(skyPhase(LONDON, new Date("2026-06-21T18:00:00Z"))).toBe("day"); // still light in June
  });
  it("draws dusk a quarter turn from the sun, on its evening side", () => {
    for (const at of ["2026-12-23T19:00:00Z", "2026-06-21T03:00:00Z"].map((s) => new Date(s))) {
      const sun = subsolarPoint(at);
      for (const p of duskLine(at)) {
        expect(geoDistance(p, [sun.lon, sun.lat])).toBeCloseTo(Math.PI / 2, 5);
        expect(wrap(p[0] - sun.lon)).toBeGreaterThan(0);
      }
    }
  });
});

describe("places", () => {
  it("has a point for every country the browser can name", () => {
    const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    // Regions, unions and retired or reserved codes, which nobody signs up from.
    const notCountries = new Set("AC AN AQ BU CP CQ CS DD DG DY EA EU EZ FX HV IC NH NT QO RH SU TA TP UK UN VD XA XB YD YU ZR ZZ".split(" "));
    const missing: string[] = [];
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (names.of(code) && !notCountries.has(code) && !placeOf(code)) missing.push(code);
    }
    expect(missing).toEqual([]);
  });
  it("puts countries where they are, and matches map shapes to them", () => {
    expect(placeOf("ke")).toEqual({ lon: 37.8, lat: 0.6 });
    expect(placeOf("SG")!.lon).toBeCloseTo(103.8, 0);
    expect(placeOf("unknown")).toBeNull();
    expect(codeOfShape("404")).toBe("KE");
    expect(codeOfShape(undefined)).toBeUndefined();
  });
});

describe("the numbers on the map", () => {
  beforeEach(() => { api.world.mockReset(); api.growth.mockReset(); });
  const world: AdminWorld = {
    generated_at: "2026-12-23T19:00:00Z",
    countries: [{ country: "KE", ...counts(12, 2) }, { country: "ZZ", ...counts(1) }],
    unknown: counts(3),
    guests_on_call_now: 4,
  };
  it("counts people it can't place, and never draws them", () => {
    const d = fromWorld(world);
    expect(d.rows.map((r) => r.country)).toEqual(["KE"]);
    expect(d.unplaced).toBe(4);
    expect(d.guestsOnCall).toBe(4);
    expect(d.live).toBe(true);
  });
  it("uses Growth's numbers, without anything live, when the server is older", async () => {
    api.world.mockRejectedValue(new ApiError(404, "not_found", "Not Found"));
    const g = { new_in_period: 0, had_a_date: 1, came_back_later: 0, paid: 1 };
    api.growth.mockResolvedValue({ countries: [{ country: "MA", signed_up: 2, ...g }, { country: "unknown", signed_up: 5, ...g }] });
    const d = await loadWorld();
    expect(d.live).toBe(false);
    expect(d.rows).toMatchObject([{ country: "MA", people: 2, had_a_date: 1, paid: 1, on_call_now: 0 }]);
    expect(d.unplaced).toBe(5);
    expect(fromGrowth([]).rows).toEqual([]);
  });
  it("doesn't hide a real failure behind older numbers", async () => {
    api.world.mockRejectedValue(new ApiError(500, "server", "boom"));
    await expect(loadWorld()).rejects.toThrow();
    expect(api.growth).not.toHaveBeenCalled();
  });
});

describe("the evening line", () => {
  const at = new Date("2026-12-23T17:00:00Z");
  it("names where it is evening, and counts the people there", () => {
    expect(eveningLine([row("KE", 12), row("US", 40)], at)).toBe("It's evening in Kenya. 12 people are there.");
    expect(eveningLine([row("KE", 1)], at)).toBe("It's evening in Kenya. 1 person is there.");
    expect(eveningLine([row("KE", 9), row("UG", 8), row("TZ", 7), row("ET", 6), row("ZA", 5)], at)).toMatch(/Kenya, Uganda, Tanzania and 2 more countries\. 35 people/);
  });
  it("has something true to say with nobody, or no evening", () => {
    expect(eveningLine([], at)).toMatch(/as people sign up/);
    expect(eveningLine([row("US", 4)], at)).toMatch(/isn't evening anywhere/);
  });
});

describe("names on the flat map", () => {
  const box = { w: 400, h: 200, line: 16 };
  const at = (text: string, x: number, y: number) => ({ text, x, y, r: 6, width: 60 });
  it("never prints one name over another, and keeps the busiest", () => {
    const out = placeLabels([at("Kenya", 200, 100), at("Uganda", 196, 102), at("Tanzania", 202, 108), at("Rwanda", 198, 105), at("Burundi", 200, 104)], box);
    expect(out[0]?.text ?? "").not.toBe("");
    for (const a of out) for (const b of out) if (a !== b) {
      expect(a.left + a.width <= b.left || b.left + b.width <= a.left || Math.abs(a.middle - b.middle) >= box.line).toBe(true);
    }
  });
  it("flips a name at the edge so it stays on the map", () => {
    const [l] = placeLabels([at("New Zealand", 390, 100)], box);
    expect(l.left + l.width).toBeLessThan(390);
  });
});
