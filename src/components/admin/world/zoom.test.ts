import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, clampPan, clampZoom, nextCamera, zoomAt, type Camera } from "./zoom";

/** Where a point drawn at `p` lands on screen for a camera. */
const screen = (cam: Camera, p: { x: number; y: number }, c: { x: number; y: number }) => ({
  x: c.x + cam.k * (p.x - c.x) + cam.x,
  y: c.y + cam.k * (p.y - c.y) + cam.y,
});

describe("zoom", () => {
  const frame = { w: 800, h: 400 };
  const centre = { x: 400, y: 200 };

  it("keeps the point under the pointer where it was", () => {
    const cam: Camera = { k: 2, x: 60, y: -30 };
    const at = { x: 250, y: 300 };
    // The picture point under the pointer before the zoom:
    const under = { x: centre.x + (at.x - centre.x - cam.x) / cam.k, y: centre.y + (at.y - centre.y - cam.y) / cam.k };
    const next = zoomAt(cam, 4, at, centre);
    const after = screen(next, under, centre);
    expect(after.x).toBeCloseTo(at.x, 6);
    expect(after.y).toBeCloseTo(at.y, 6);
  });

  it("clamps zoom to the allowed range", () => {
    expect(clampZoom(0.2)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(3)).toBe(3);
  });

  it("does not pan past the edge of the zoomed picture", () => {
    const far = clampPan({ k: 2, x: 5000, y: -5000 }, frame.w, frame.h);
    expect(far.x).toBe(400);
    expect(far.y).toBe(-200);
    const still = clampPan({ k: 1, x: 90, y: 90 }, frame.w, frame.h);
    expect(still.k).toBe(1);
    expect(still.x).toBeCloseTo(0);
    expect(still.y).toBeCloseTo(0);
  });

  it("zooming out to the minimum centres the picture again", () => {
    const back = nextCamera({ k: 2, x: 120, y: 40 }, 0.1, { x: 10, y: 10 }, frame, true);
    expect(back.k).toBe(1);
    expect(back.x).toBeCloseTo(0);
    expect(back.y).toBeCloseTo(0);
  });

  it("the globe only zooms and never pans", () => {
    const g = nextCamera({ k: 1.5, x: 99, y: 99 }, 2, { x: 0, y: 0 }, frame, false);
    expect(g.x).toBe(0);
    expect(g.y).toBe(0);
    expect(g.k).toBe(2);
  });
});
