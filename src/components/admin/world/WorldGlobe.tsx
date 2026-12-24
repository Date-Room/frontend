/**
 * The world at night, one candle per country, as a globe or a flat map. The
 * flat map also fills in and names every country with someone in it. Drawn on a canvas: the still
 * picture is painted once per turn or per minute, and only the rings around
 * live countries move on top of it. It stays dark in both console themes,
 * the way a photograph would.
 *
 * The canvas is a picture of the list beside it. Everything it shows can be
 * read and chosen there with a keyboard or a screen reader.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { geoCircle, geoDistance, geoGraticule10, geoNaturalEarth1, geoOrthographic, geoPath, type GeoProjection } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import { countryName } from "@/components/admin/CountryBars";
import { cn } from "@/lib/utils";
import { placeLabels } from "./labels";
import { codeOfShape, placeOf } from "./places";
import { MIN_ZOOM, RESET, clampPan, clampZoom, nextCamera, type Camera } from "./zoom";
import { duskLine, subsolarPoint, wrap } from "./sun";

const topology = atlas as unknown as Topology<{ countries: GeometryCollection }>;
const COUNTRIES = feature(topology, topology.objects.countries).features.map((shape) => ({ shape, code: codeOfShape(shape.id) }));
const BORDERS = mesh(topology, topology.objects.countries, (a, b) => a !== b);
const GRATICULE = geoGraticule10();

export type Light = { code: string; value: number; live: boolean };
export type GlobeView = "globe" | "flat";

const TILT_LIMIT = 62;
const TURN_MS = 900;
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const ease = (t: number) => 1 - (1 - t) ** 3;

/** Pure: how big a country's flame is, by area, so ten times the people
 *  doesn't mean ten times the width. */
export function flameRadius(value: number, max: number, scale = 1): number {
  if (value <= 0 || max <= 0) return 1.4 * scale;
  return (2.2 + 6.8 * Math.sqrt(value / max)) * scale;
}

export default function WorldGlobe({
  lights,
  view,
  selected,
  onSelect,
  onHover,
  now,
  camera,
  onCamera,
  className,
}: {
  lights: Light[];
  view: GlobeView;
  selected: string | null;
  onSelect: (code: string | null) => void;
  onHover?: (at: { code: string; x: number; y: number } | null) => void;
  now: Date;
  camera: Camera;
  onCamera: (next: Camera) => void;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useRef<HTMLCanvasElement | null>(null);
  const projection = useRef<GeoProjection | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Where the globe faces: [longitude, latitude] of its middle.
  const facing = useRef<[number, number] | null>(null);
  const turning = useRef(0);
  const drag = useRef<{ x: number; y: number; from: [number, number]; pan: Camera; moved: boolean } | null>(null);
  // The latest zoom and frame, for handlers attached once (wheel) and the keys.
  const zoomNow = useRef(camera);
  const frameNow = useRef(size);
  const flatNow = useRef(view === "flat");
  const pushZoom = useRef(onCamera);
  zoomNow.current = camera;
  frameNow.current = size;
  flatNow.current = view === "flat";
  pushZoom.current = onCamera;

  const placed = useMemo(
    () => lights.flatMap((l) => { const p = placeOf(l.code); return p ? [{ ...l, at: [p.lon, p.lat] as [number, number] }] : []; }),
    [lights],
  );
  const max = useMemo(() => Math.max(0, ...placed.map((l) => l.value)), [placed]);
  const byCode = useMemo(() => new Map(placed.map((l) => [l.code, l])), [placed]);
  const lit = useMemo(() => placed.some((l) => l.live), [placed]);

  useEffect(() => {
    const el = canvas.current?.parentElement;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Whether a point is on the side we can see. */
  const visible = useCallback(
    (at: [number, number]) => view === "flat" || !facing.current || geoDistance(at, facing.current) < Math.PI / 2 - 0.04,
    [view],
  );

  /** Rings and the chosen country, over the still picture. */
  const paintTop = useCallback(
    (time: number) => {
      const c = canvas.current, ctx = c?.getContext("2d"), base = still.current, proj = projection.current;
      if (!c || !ctx || !base || !proj) return;
      const dpr = c.width / Math.max(1, size.w);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const scale = Math.min(1.5, Math.max(0.8, size.w / 620));
      for (const [i, l] of placed.entries()) {
        if (!visible(l.at) || (!l.live && l.code !== selected)) continue;
        const p = proj(l.at);
        if (!p) continue;
        const r = flameRadius(l.value, max, scale);
        if (l.live) {
          const t = reducedMotion() ? 0.35 : (time / 2600 + i * 0.37) % 1;
          ctx.beginPath();
          ctx.arc(p[0], p[1], r + 3 + t * 15 * scale, 0, 2 * Math.PI);
          ctx.strokeStyle = `rgb(255 214 150 / ${(1 - t) * 0.75})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        if (l.code === selected) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], r + 4, 0, 2 * Math.PI);
          ctx.strokeStyle = "rgb(255 246 228 / 0.95)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
    },
    [max, placed, selected, size.w, visible],
  );

  /** Earth, daylight, dusk and the flames. */
  const paintStill = useCallback(() => {
    const c = canvas.current;
    const { w, h } = size;
    if (!c || w < 40 || h < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const base = (still.current ??= document.createElement("canvas"));
    base.width = c.width;
    base.height = c.height;
    const ctx = base.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const flat = view === "flat";
    const [lon, lat] = (facing.current ??= [20, 12]);
    const radius = Math.min(w, h) / 2 - 18;
    const zoom = flat ? clampPan(camera, w, h) : { k: clampZoom(camera.k), x: 0, y: 0 };
    // Fitted to where people live, so the ice at the bottom takes no room; then
    // scaled about the middle of the frame and panned.
    const fitted = geoNaturalEarth1().fitExtent([[8, 10], [w - 8, h - 8]], { type: "MultiPoint", coordinates: [[-168, 0], [180, 0], [0, 82], [0, -56]] });
    const t0 = fitted.translate();
    const proj = flat
      ? fitted.scale(fitted.scale() * zoom.k).translate([w / 2 + zoom.k * (t0[0] - w / 2) + zoom.x, h / 2 + zoom.k * (t0[1] - h / 2) + zoom.y])
      : geoOrthographic().scale(radius * zoom.k).translate([w / 2, h / 2]).rotate([-lon, -lat]).clipAngle(90);
    projection.current = proj;
    const path = geoPath(proj, ctx);
    const fill = (style: string | CanvasGradient, ...shapes: Parameters<typeof path>[0][]) => {
      ctx.beginPath();
      shapes.forEach((s) => path(s));
      ctx.fillStyle = style;
      ctx.fill();
    };
    const line = (shape: Parameters<typeof path>[0], style: string, width: number) => {
      ctx.beginPath();
      path(shape);
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    const sphere = { type: "Sphere" } as const;

    if (!flat) {
      // Air around the edge, warm like the room.
      const air = ctx.createRadialGradient(w / 2, h / 2, radius * 0.96, w / 2, h / 2, radius + 17);
      air.addColorStop(0, "rgb(226 160 92 / 0.34)");
      air.addColorStop(1, "rgb(226 160 92 / 0)");
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, radius + 17, 0, 2 * Math.PI);
      ctx.fillStyle = air;
      ctx.fill();
    }
    const sea = ctx.createRadialGradient(w * 0.42, h * 0.34, 0, w / 2, h / 2, flat ? w * 0.6 : radius);
    sea.addColorStop(0, "#2a1c1b");
    sea.addColorStop(1, "#150d0e");
    if (flat) {
      ctx.fillStyle = sea;
      ctx.fillRect(0, 0, w, h);
    } else fill(sea, sphere);
    line(GRATICULE, "rgb(255 228 190 / 0.045)", 0.6);

    for (const { shape, code } of COUNTRIES) {
      if (flat && code === "AQ") continue;
      const l = code ? byCode.get(code) : undefined;
      const warmth = l && l.value > 0 && max > 0 ? 0.35 + 0.65 * Math.sqrt(l.value / max) : 0;
      if (flat) fill(warmth ? `rgb(${Math.round(120 + 76 * warmth)} ${Math.round(80 + 52 * warmth)} ${Math.round(44 + 16 * warmth)})` : "#3a2b28", shape);
      else fill(warmth ? `rgb(${Math.round(84 + 62 * warmth)} ${Math.round(57 + 34 * warmth)} ${Math.round(45 + 8 * warmth)})` : "#4a3631", shape);
    }
    line(BORDERS, "rgb(20 12 12 / 0.7)", 0.7);

    // Night falls over the half that faces away from the sun, softly.
    const sun = subsolarPoint(now);
    const midnight: [number, number] = [wrap(sun.lon + 180), -sun.lat];
    for (const [r, a] of [[90, 0.2], [84, 0.17], [78, 0.17]] as const) fill(`rgb(8 5 9 / ${flat ? a * 0.45 : a})`, geoCircle().center(midnight).radius(r)());

    // The line where evening is arriving, glowing like the last of the sun.
    const dusk = { type: "LineString" as const, coordinates: duskLine(now) };
    ctx.save();
    ctx.beginPath();
    path(sphere);
    ctx.clip();
    ctx.lineCap = "round";
    for (const [width, a] of [[46, 0.035], [30, 0.05], [16, 0.07], [6, 0.12], [1.2, 0.5]] as const) line(dusk, `rgb(255 158 84 / ${a})`, width * (flat ? 0.6 : 1));
    ctx.restore();

    const scale = Math.min(1.5, Math.max(0.8, w / 620));
    ctx.globalCompositeOperation = "lighter";
    for (const l of [...placed].sort((a, b) => a.value - b.value)) {
      if (!visible(l.at)) continue;
      const p = proj(l.at);
      if (!p) continue;
      const r = flameRadius(l.value, max, scale);
      const strength = l.value > 0 ? 1 : 0.35;
      const glow = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 3.4);
      glow.addColorStop(0, `rgb(255 196 112 / ${0.62 * strength})`);
      glow.addColorStop(0.35, `rgb(240 140 62 / ${0.24 * strength})`);
      glow.addColorStop(1, "rgb(240 120 50 / 0)");
      ctx.beginPath();
      ctx.arc(p[0], p[1], r * 3.4, 0, 2 * Math.PI);
      ctx.fillStyle = glow;
      ctx.fill();
      const flame = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      flame.addColorStop(0, `rgb(255 247 226 / ${strength})`);
      flame.addColorStop(0.55, `rgb(255 208 128 / ${0.9 * strength})`);
      flame.addColorStop(1, "rgb(255 170 80 / 0)");
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, 2 * Math.PI);
      ctx.fillStyle = flame;
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    if (flat) {
      // The name, then its number in a pill, so the counts are what you see first.
      const px = w < 520 ? 11 : 12;
      const nameFont = `600 ${px}px "DM Sans", system-ui, sans-serif`;
      const countFont = `700 ${px + 1}px "DM Sans", system-ui, sans-serif`;
      const pad = 5, gap = 5, pill = px + 7;
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      const wanted = [...placed].filter((l) => l.value > 0).sort((a, b) => b.value - a.value).flatMap((l) => {
        const p = proj(l.at);
        if (!p) return [];
        const text = countryName(l.code), count = l.value.toLocaleString("en");
        ctx.font = nameFont;
        const nameWidth = ctx.measureText(text).width;
        ctx.font = countFont;
        const pillWidth = ctx.measureText(count).width + pad * 2;
        return [{ text, count, nameWidth, pillWidth, x: p[0], y: p[1], r: flameRadius(l.value, max, scale), width: nameWidth + gap + pillWidth }];
      });
      for (const l of placeLabels(wanted, { w, h, line: pill + 2 })) {
        ctx.font = nameFont;
        ctx.strokeStyle = "rgb(18 11 11 / 0.9)";
        ctx.lineWidth = 3.5;
        ctx.strokeText(l.text, l.left, l.middle);
        ctx.fillStyle = "#fff3dc";
        ctx.fillText(l.text, l.left, l.middle);
        const at = l.left + l.nameWidth + gap;
        ctx.beginPath();
        ctx.roundRect(at, l.middle - pill / 2, l.pillWidth, pill, pill / 2);
        ctx.fillStyle = "rgb(20 12 11 / 0.94)";
        ctx.fill();
        ctx.strokeStyle = "rgb(255 200 118 / 0.75)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = countFont;
        ctx.fillStyle = "#ffce85";
        ctx.fillText(l.count, at + pad, l.middle + 0.5);
      }
    }
    paintTop(performance.now());
  }, [byCode, camera, max, now, paintTop, placed, size, view, visible]);

  // Always the newest painter, so a turn in progress never paints old numbers.
  const paint = useRef(paintStill);
  paint.current = paintStill;

  const turnTo = useCallback((to: [number, number], ms = TURN_MS) => {
    cancelAnimationFrame(turning.current);
    const from = facing.current ?? to;
    const dx = wrap(to[0] - from[0]);
    const dy = to[1] - from[1];
    if (reducedMotion() || ms === 0 || document.hidden) {
      facing.current = to;
      paint.current();
      return;
    }
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / ms));
      facing.current = [wrap(from[0] + dx * ease(k)), from[1] + dy * ease(k)];
      paint.current();
      if (k < 1) turning.current = requestAnimationFrame(step);
    };
    turning.current = requestAnimationFrame(step);
  }, []);

  const face = (at: [number, number]): [number, number] => [at[0], Math.max(-35, Math.min(35, at[1] * 0.75))];

  // Open facing the busiest country, with one slow turn into place.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || placed.length === 0 || size.w === 0) return;
    opened.current = true;
    const busiest = [...placed].sort((a, b) => b.value - a.value)[0];
    const to = face(busiest.at);
    facing.current = [wrap(to[0] - 55), to[1]];
    turnTo(to, 1600);
  }, [placed, size.w, turnTo]);

  // Turn towards whatever was chosen, wherever it was chosen.
  useEffect(() => {
    const at = selected ? byCode.get(selected)?.at : undefined;
    if (at && view === "globe") turnTo(face(at));
    // Only a new choice turns the globe; fresh numbers must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, view]);

  useEffect(() => { paintStill(); }, [paintStill]);
  useEffect(() => () => cancelAnimationFrame(turning.current), []);

  // The rings: only while somebody is on a call, about 30 frames a second.
  useEffect(() => {
    if (!lit || reducedMotion()) return;
    let id = 0, last = 0;
    const tick = (t: number) => {
      if (t - last > 32) { last = t; paintTop(t); }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [lit, paintTop]);

  // The wheel zooms about the pointer. Attached natively, so the page stops
  // scrolling under it only while the map is actually zooming.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const box = el.getBoundingClientRect();
      const at = { x: e.clientX - box.left, y: e.clientY - box.top };
      const next = nextCamera(zoomNow.current, zoomNow.current.k * Math.exp(-e.deltaY * 0.0015), at, frameNow.current, flatNow.current);
      if (next.k === zoomNow.current.k) return; // at a limit: let the page scroll
      e.preventDefault();
      pushZoom.current(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const nearest = (e: { clientX: number; clientY: number }) => {
    const box = canvas.current?.getBoundingClientRect(), proj = projection.current;
    if (!box || !proj) return null;
    const x = e.clientX - box.left, y = e.clientY - box.top;
    let best: { code: string; x: number; y: number; d: number } | null = null;
    for (const l of placed) {
      const p = visible(l.at) ? proj(l.at) : null;
      if (!p) continue;
      const d = Math.hypot(p[0] - x, p[1] - y) - flameRadius(l.value, max);
      if (d < 14 && (!best || d < best.d)) best = { code: l.code, x: p[0], y: p[1], d };
    }
    return best;
  };

  return (
    <canvas
      ref={canvas}
      tabIndex={0}
      role="img"
      aria-label={view === "globe" ? "Globe of where people are. Arrow keys turn it. The list has the same numbers." : "Map of where people are. The list has the same numbers."}
      className={cn("absolute inset-0 h-full w-full", view === "globe" && "cursor-grab active:cursor-grabbing", className)}
      style={{ touchAction: "pan-y" }}
      onKeyDown={(e) => {
        const zoomKey = ({ "+": 1.25, "=": 1.25, "-": 0.8, "0": 0 } as Record<string, number>)[e.key];
        if (zoomKey !== undefined) {
          e.preventDefault();
          const frame = frameNow.current;
          pushZoom.current(zoomKey === 0 ? RESET : nextCamera(zoomNow.current, zoomNow.current.k * zoomKey, { x: frame.w / 2, y: frame.h / 2 }, frame, flatNow.current));
          return;
        }
        const by = ({ ArrowLeft: [-18, 0], ArrowRight: [18, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] } as Record<string, [number, number]>)[e.key];
        if (flatNow.current) {
          // Zoomed in on the flat map, the arrows pan the picture.
          if (!by || zoomNow.current.k <= MIN_ZOOM) return;
          e.preventDefault();
          const frame = frameNow.current;
          pushZoom.current(clampPan({ ...zoomNow.current, x: zoomNow.current.x + by[0] * 2, y: zoomNow.current.y + by[1] * 2 }, frame.w, frame.h));
          return;
        }
        if (!by || !facing.current) return;
        e.preventDefault();
        turnTo([wrap(facing.current[0] + by[0]), Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, facing.current[1] + by[1]))], 260);
      }}
      onPointerDown={(e) => {
        cancelAnimationFrame(turning.current);
        drag.current = { x: e.clientX, y: e.clientY, from: facing.current ?? [20, 12], pan: zoomNow.current, moved: false };
        if (view === "globe" || zoomNow.current.k > MIN_ZOOM) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) { onHover?.(nearest(e)); return; }
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.hypot(dx, dy) > 4) d.moved = true;
        if (!d.moved) return;
        onHover?.(null);
        if (view === "flat") {
          // Zoomed in, dragging pans the picture; at full size there is nothing to pan.
          if (d.pan.k > MIN_ZOOM) pushZoom.current(clampPan({ ...d.pan, x: d.pan.x + dx, y: d.pan.y + dy }, frameNow.current.w, frameNow.current.h));
          return;
        }
        const perPixel = 57.3 / Math.max(80, Math.min(size.w, size.h) / 2 - 18);
        facing.current = [wrap(d.from[0] - dx * perPixel), Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, d.from[1] + dy * perPixel))];
        paintStill();
      }}
      onPointerUp={(e) => {
        const moved = drag.current?.moved;
        drag.current = null;
        if (!moved) onSelect(nearest(e)?.code ?? null);
      }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerLeave={() => onHover?.(null)}
    />
  );
}
