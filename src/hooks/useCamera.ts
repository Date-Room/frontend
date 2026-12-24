import { useEffect, type RefObject } from "react";

/** Where the camera rests while a section is on screen. */
type Shot = {
  /** The point of the room picture held in the middle of the screen, 0-1. */
  x: number;
  y: number;
  zoom: number;
  /** How far the room falls out of focus, and how dark it gets, 0-1. */
  soft: number;
  dim: number;
};

const HALL: Shot = { x: 0.5, y: 0.5, zoom: 1, soft: 0, dim: 0 };

/** In page order. The first and last are the hall; the door leads between. */
const SHOTS: Shot[] = [
  HALL,
  { x: 0.5, y: 0.5, zoom: 1.04, soft: 0.85, dim: 0.5 }, // the room, both chairs
  { x: 0.5, y: 0.56, zoom: 1.6, soft: 0.8, dim: 0.42 }, // leaning in to the table
  { x: 0.47, y: 0.3, zoom: 1.75, soft: 0.6, dim: 0.68 }, // the rain on the window
  { x: 0.67, y: 0.62, zoom: 1.5, soft: 0.8, dim: 0.56 }, // back down by the chair
  HALL,
];
const LAST = SHOTS.length - 1;

/** Viewport heights of scrolling it takes to walk in. Matches --walk in index.css. */
const WALK = 1.1;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * One continuous shot through the page. Finds which two `[data-shot]` sections
 * the visitor is between, blends their camera positions and writes the result
 * as CSS variables on the stage inside `ref`: not on `ref` itself, where every
 * section would inherit them and be restyled each frame. `onShot` fires only
 * when the current section changes.
 *
 * Under reduced motion nothing moves: only `data-inside` is kept, and the
 * stylesheet cross-fades between the hall and a still room.
 */
export function useCamera(ref: RefObject<HTMLElement>, onShot: (shot: number) => void) {
  useEffect(() => {
    const el = ref.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stage = el?.querySelector<HTMLElement>(".lp-stage");
    if (!el || !stage) return;
    const sections = Array.from(el.querySelectorAll<HTMLElement>("[data-shot]"));
    let frame = 0;
    let current = -1;

    function write() {
      frame = 0;
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const rects = sections.map((s) => s.getBoundingClientRect());
      if (rects.length <= LAST) return;

      // The section across the middle of the screen, for the nav.
      let shot = 0;
      rects.forEach((r, i) => {
        if (r.top < vh * 0.55) shot = i;
      });
      if (shot !== current) {
        current = shot;
        onShot(shot);
      }

      // The walk in, and the walk back out before the last section lands.
      const walkIn = clamp(-rects[0].top / (vh * WALK));
      const walkOut = clamp((vh * 0.9 - rects[LAST].top) / (vh * 0.8));
      const p = Math.min(walkIn, 1 - walkOut);
      stage!.dataset.inside = String(still ? shot > 0 && shot < LAST : p === 1);
      if (still) return;

      // Between two resting shots the room comes back into focus for a breath.
      let from = 0;
      for (let i = 1; i <= LAST; i++) if (rects[i].top < vh * 0.05) from = i;
      const to = Math.min(LAST, from + 1);
      // Out of the hall, wait until the walk is over: the first sight of the room is sharp.
      const leave = from === 0 ? rects[0].top + vh * WALK : rects[from].bottom - vh * 0.95;
      const arrive = rects[to].top - vh * 0.05;
      const t = from === to ? 0 : ease(clamp(-leave / Math.max(1, arrive - leave)));
      const a = SHOTS[from];
      const b = SHOTS[to];
      const breath = from === 0 || to === LAST ? 0 : Math.sin(Math.PI * t);
      const zoom = mix(a.zoom, b.zoom, t);

      // The picture covers 114% of the stage; keep its edges off screen.
      const ratio = vw / vh <= 1 ? 8 / 9 : 16 / 9;
      const sh = stage!.clientHeight || vh; // taller than vh while a phone shows its address bar
      const w = Math.max(vw, sh * ratio) * 1.14 * zoom;
      const h = w / ratio;
      const x = clamp((0.5 - mix(a.x, b.x, t)) * w, (vw - w) / 2, (w - vw) / 2);
      const y = clamp((0.5 - mix(a.y, b.y, t)) * h, (sh - h) / 2, (h - sh) / 2);

      const set = (name: string, value: number, unit = "") => stage!.style.setProperty(name, value.toFixed(4) + unit);
      set("--p", p);
      set("--cam-x", x, "px");
      set("--cam-y", y, "px");
      set("--cam-z", zoom);
      set("--soft", mix(a.soft, b.soft, t) * (1 - 0.3 * breath));
      set("--dim", mix(a.dim, b.dim, t) * (1 - 0.05 * breath));
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(write);
    }

    write();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, [ref, onShot]);
}
