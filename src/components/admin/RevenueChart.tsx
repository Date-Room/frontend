/**
 * One series of daily bars: thin columns, a baseline, four quiet grid lines
 * and real dates along the bottom. Drawn at the size it is shown, so the
 * labels stay readable on a phone. Point at a day, or use the arrow keys,
 * to read its value above the chart; the newest day shows otherwise.
 */
import { useEffect, useRef, useState } from "react";

export type Point = { day: string; value: number };

/** Pure: nice axis ceiling for a max value (10, 20, 50, 100, ... steps). */
export function niceMax(max: number): number {
  if (max <= 0) return 10;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (max <= m * pow) return m * pow;
  return 10 * pow;
}

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

const longDay = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
const shortDay = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en", { day: "numeric", month: "short" });

export function RevenueChart({ points, unit = "", height = 200, label = "Daily settled revenue" }: { points: Point[]; unit?: string; height?: number; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(760);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (el.clientWidth > 0) setW(el.clientWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padL = 38, padR = 4, padB = 24, padT = 8;
  const max = niceMax(Math.max(...points.map((p) => p.value), 0));
  const step = (w - padL - padR) / Math.max(points.length, 1);
  const bar = Math.max(1, Math.min(step - 2, 22));
  const y = (v: number) => height - padB - (height - padB - padT) * (v / max);
  const last = points.length - 1;
  const shown = at != null && at <= last ? at : last;
  const ticks = Math.max(2, Math.min(points.length, Math.floor((w - padL) / 110)));
  const tickAt = points.length < 2 ? points.map((_, i) => i) : Array.from({ length: ticks }, (_, i) => Math.round((i * last) / (ticks - 1)));
  const move = (by: number) => setAt(Math.max(0, Math.min(last, shown + by)));

  return (
    <div ref={box}>
      <p className="flex items-baseline gap-2 text-xs text-muted-foreground" aria-live="polite">
        {points[shown] ? (
          <>
            <span className="text-base font-semibold tabular-nums text-cream">{points[shown].value.toLocaleString("en")}{unit}</span>
            {longDay(points[shown].day)}
          </>
        ) : (
          "Nothing to show yet."
        )}
      </p>
      <svg
        width={w}
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        className="mt-1 block max-w-full rounded"
        role="img"
        aria-label={`${label}. Left and right arrows read each day.`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          move(e.key === "ArrowLeft" ? -1 : 1);
        }}
        onBlur={() => setAt(null)}
        onPointerMove={(e) => {
          const left = e.currentTarget.getBoundingClientRect().left;
          setAt(Math.max(0, Math.min(last, Math.floor((e.clientX - left - padL) / step))));
        }}
        onPointerLeave={() => setAt(null)}
      >
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <g key={g}>
            <line x1={padL} x2={w - padR} y1={y(max * g)} y2={y(max * g)} stroke="hsl(var(--border))" strokeWidth="1" />
            <text x={padL - 8} y={y(max * g) + 4} textAnchor="end" fontSize="11" fill="hsl(var(--muted-foreground))">{fmt(max * g)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const h = height - padB - y(p.value);
          return (
            <rect
              key={p.day}
              x={padL + i * step + (step - bar) / 2}
              y={y(p.value)}
              width={bar}
              height={Math.max(h, p.value > 0 ? 2 : 0)}
              rx={Math.min(3, bar / 2)}
              fill={i === shown ? "hsl(var(--primary))" : "hsl(var(--primary) / 0.45)"}
            />
          );
        })}
        <line x1={padL} x2={w - padR} y1={height - padB + 0.5} y2={height - padB + 0.5} stroke="hsl(var(--muted-foreground) / 0.5)" />
        {tickAt.map((i, n) => (
          <text
            key={`${i}-${n}`}
            x={n === 0 ? padL : n === tickAt.length - 1 ? w - padR : padL + (i + 0.5) * step}
            y={height - 6}
            textAnchor={n === 0 ? "start" : n === tickAt.length - 1 ? "end" : "middle"}
            fontSize="11"
            fill="hsl(var(--muted-foreground))"
          >
            {shortDay(points[i].day)}
          </text>
        ))}
      </svg>
    </div>
  );
}
