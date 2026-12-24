/**
 * Zoom and pan for the world map. Pure, so the arithmetic is tested without
 * a canvas. A camera places the picture on screen: a point drawn at `p`
 * appears at centre + k * (p - centre) + pan.
 */
export type Camera = { k: number; x: number; y: number };
export type Point = { x: number; y: number };

export const RESET: Camera = { k: 1, x: 0, y: 0 };
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;

export function clampZoom(k: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
}

/** Pan no further than the zoomed picture's edge, so the frame stays full. */
export function clampPan(cam: Camera, w: number, h: number): Camera {
  const k = clampZoom(cam.k);
  const mx = ((k - 1) * w) / 2;
  const my = ((k - 1) * h) / 2;
  return { k, x: Math.min(mx, Math.max(-mx, cam.x)), y: Math.min(my, Math.max(-my, cam.y)) };
}

/** Zoom to `k` while the point `at` stays under the same spot on screen. */
export function zoomAt(cam: Camera, k: number, at: Point, centre: Point): Camera {
  const next = clampZoom(k);
  const f = next / cam.k;
  return {
    k: next,
    x: at.x - centre.x - f * (at.x - centre.x - cam.x),
    y: at.y - centre.y - f * (at.y - centre.y - cam.y),
  };
}

/**
 * One zoom step for the frame (wheel, keys): zoom about `at`, then keep the
 * map covering the frame. The globe has no pan; it only zooms.
 */
export function nextCamera(cam: Camera, k: number, at: Point, frame: { w: number; h: number }, flat: boolean): Camera {
  const from = flat ? clampPan(cam, frame.w, frame.h) : { k: cam.k, x: 0, y: 0 };
  const moved = zoomAt(from, k, at, { x: frame.w / 2, y: frame.h / 2 });
  return flat ? clampPan(moved, frame.w, frame.h) : { k: moved.k, x: 0, y: 0 };
}
