/**
 * The world map with its controls: what the lights count, globe or flat,
 * the same numbers as a list, and one country's details. The Dashboard
 * shows the short version; the World page shows every country.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Globe2, Map as MapIcon, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { AdminFilterTabs } from "@/components/admin/AdminTabs";
import { countryName, flag } from "@/components/admin/CountryBars";
import { cn } from "@/lib/utils";
import { placeOf } from "./places";
import { PHASE_LABEL, skyPhase } from "./sun";
import { eveningLine, METRICS, useWorld, type WorldData, type WorldMetric, type WorldRow } from "./worldData";
import type { GlobeView } from "./WorldGlobe";
import { MAX_ZOOM, MIN_ZOOM, RESET, zoomAt, type Camera } from "./zoom";

const WorldGlobe = lazy(() => import("./WorldGlobe"));

const num = (n: number) => n.toLocaleString("en");

/** The minute, so evening moves across the map while the page is open. */
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const ZOOM_BTN = "flex h-8 w-8 items-center justify-center rounded-lg border border-[#5a4334] bg-[#1c1311]/90 text-[#f5ebdc] shadow-lg hover:bg-[#2a1d19] disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd696]";

/** Just the picture: lights, hover label, loading state. */
export function WorldStage({
  rows,
  metric,
  view,
  selected,
  onSelect,
  now,
  className,
  children,
}: {
  rows: WorldRow[];
  metric: WorldMetric;
  view: GlobeView;
  selected: string | null;
  onSelect: (code: string | null) => void;
  now: Date;
  className?: string;
  children?: React.ReactNode;
}) {
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
  const [camera, setCamera] = useState<Camera>(RESET);
  // Each view opens whole: a new shape starts unzoomed.
  useEffect(() => {
    setCamera(RESET);
  }, [view]);
  // Multiply the zoom about the middle of the frame.
  const zoomBy = (factor: number) => setCamera((c) => zoomAt(c, c.k * factor, { x: 0, y: 0 }, { x: 0, y: 0 }));
  const lights = useMemo(() => rows.map((r) => ({ code: r.country, value: r[metric], live: r.on_call_now > 0 })), [rows, metric]);
  const over = hover && rows.find((r) => r.country === hover.code);
  return (
    <div className={cn("world-stage relative overflow-hidden", className)}>
      <Suspense fallback={<p className="absolute inset-0 flex items-center justify-center text-sm text-[#d8c3a8]">Lighting the map…</p>}>
        <WorldGlobe lights={lights} view={view} selected={selected} onSelect={onSelect} onHover={setHover} now={now} camera={camera} onCamera={setCamera} />
      </Suspense>
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-1">
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.5)} disabled={camera.k >= MAX_ZOOM} className={ZOOM_BTN}>
          <ZoomIn className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)} disabled={camera.k <= MIN_ZOOM} className={ZOOM_BTN}>
          <ZoomOut className="h-4 w-4" aria-hidden />
        </button>
        {camera.k > MIN_ZOOM && (
          <button type="button" aria-label="Reset zoom" onClick={() => setCamera(RESET)} className={ZOOM_BTN}>
            <Maximize2 className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      {over && hover && (
        <div
          aria-hidden
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-[#5a4334] bg-[#1c1311] px-3 py-2 text-xs text-[#f5ebdc] shadow-lg"
          style={{ left: hover.x, top: hover.y, transform: `translate(${hover.x < 110 ? "0" : "-50%"}, calc(-100% - 14px))` }}
        >
          <span className="font-semibold">{flag(over.country)} {countryName(over.country)}</span>
          <span className="ml-2 tabular-nums">{num(over[metric])}</span>
          <span className="mt-0.5 block text-[#d8c3a8]">{PHASE_LABEL[skyPhase(placeOf(over.country)!, now)]}</span>
        </div>
      )}
      {children}
    </div>
  );
}

function Details({ row, live, now, onClose, wide }: { row: WorldRow; live: boolean; now: Date; onClose: () => void; wide: boolean }) {
  const lines = METRICS.filter((m) => live || !m.live);
  return (
    <section aria-label={countryName(row.country)} className="border-b border-border px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-cream">{flag(row.country)} {countryName(row.country)}</h3>
          <p className="text-xs text-muted-foreground">{PHASE_LABEL[skyPhase(placeOf(row.country)!, now)]}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={`Close ${countryName(row.country)}`} className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-cream">
          <X className="h-4 w-4" />
        </button>
      </div>
      <dl className={cn("mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-sm", wide && "sm:flex sm:flex-wrap sm:gap-x-10")}>
        {lines.map((m) => (
          <div key={m.value} className={cn("contents", wide && "sm:block")}>
            <dt className="text-muted-foreground">{m.label}</dt>
            <dd className={cn("text-right font-medium tabular-nums text-cream", wide && "sm:text-left sm:text-lg")}>{num(row[m.value])}</dd>
          </div>
        ))}
      </dl>
      <Link to={`/admin/growth?country=${row.country}`} className={cn("admin-btn mt-4 w-full", wide && "sm:w-auto")}>
        See growth for {countryName(row.country)} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </section>
  );
}

function CountryList({ rows, metric, selected, onSelect, limit, wide }: { rows: WorldRow[]; metric: WorldMetric; selected: string | null; onSelect: (code: string) => void; limit?: number; wide?: boolean }) {
  const sorted = [...rows].filter((r) => r[metric] > 0).sort((a, b) => b[metric] - a[metric] || countryName(a.country).localeCompare(countryName(b.country)));
  const shown = limit ? sorted.slice(0, limit) : sorted;
  const max = sorted[0]?.[metric] ?? 0;
  if (shown.length === 0) {
    return <p className="px-4 py-6 text-sm text-muted-foreground">{metric === "on_call_now" ? "Nobody is on a call right now." : "Nobody to show here yet."}</p>;
  }
  return (
    <ol className={cn("p-2", wide && "grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3")}>
      {shown.map((r) => (
        <li key={r.country}>
          <button
            type="button"
            aria-pressed={selected === r.country}
            onClick={() => onSelect(r.country)}
            className={cn("grid w-full grid-cols-[1fr_auto] items-center gap-x-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-secondary", selected === r.country && "bg-secondary")}
          >
            <span className="flex min-w-0 items-center gap-2 text-cream">
              <span className="truncate">{flag(r.country)} {countryName(r.country)}</span>
              {r.on_call_now > 0 && metric !== "on_call_now" && <span className="shrink-0 text-xs text-primary">{r.on_call_now} on a call</span>}
            </span>
            <span className="font-medium tabular-nums text-cream">{num(r[metric])}</span>
            <span aria-hidden className="col-span-2 mt-1 h-1 overflow-hidden rounded-full bg-secondary">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (100 * r[metric]) / max)}%` }} />
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function footnote(d: WorldData): string {
  const parts = [!d.live && "Who is around right now arrives with the next server update.",
    d.unplaced > 0 && `${num(d.unplaced)} ${d.unplaced === 1 ? "person has" : "people have"} no known country, so they aren't on the map.`,
    d.guestsOnCall > 0 && `${num(d.guestsOnCall)} ${d.guestsOnCall === 1 ? "guest" : "guests"} without an account on a call now.`];
  return parts.filter(Boolean).join(" ");
}

/**
 * On its own (the Dashboard) it keeps its own choice and a short list. Given
 * `onSelect` (Growth) the page owns the choice and lists the countries itself.
 */
export function WorldPanel({
  includeTeam = false,
  className,
  selected: chosen,
  onSelect,
  children,
}: {
  includeTeam?: boolean;
  className?: string;
  selected?: string | null;
  onSelect?: (country: string | null) => void;
  children?: React.ReactNode;
}) {
  const full = Boolean(onSelect);
  const q = useWorld(includeTeam);
  const now = useMinute();
  const [metric, setMetric] = useState<WorldMetric>("people");
  const [view, setView] = useState<GlobeView>("flat");
  const [own, setOwn] = useState<string | null>(null);
  const selected = onSelect ? (chosen ?? null) : own;
  const setSelected = onSelect ?? setOwn;
  // Details open above the list, so bring them into view inside it.
  const side = useRef<HTMLDivElement>(null);
  useEffect(() => { if (selected && side.current) side.current.scrollTop = 0; }, [selected]);
  const d = q.data;
  const row = d?.rows.find((r) => r.country === selected) ?? null;
  // The short version keeps to who is around; Growth has the rest.
  const metrics = METRICS.filter((m) => (d?.live ? full || m.live || m.value === "people" : !m.live));
  const shownMetric = metrics.some((m) => m.value === metric) ? metric : "people";
  const note = d ? footnote(d) : "";
  // The flat map takes the full width with the list under it; the globe is
  // square, so the short list sits beside it.
  const flat = view === "flat";

  return (
    <section className={cn("admin-panel flex min-w-0 flex-col overflow-hidden", className)} aria-label="Where people are">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-sm font-semibold text-cream">Where people are</h2>
          <p className="text-xs text-muted-foreground">{d ? eveningLine(d.rows, now) : "Finding everyone…"}</p>
        </div>
        <div role="group" aria-label="Map shape" className="inline-flex rounded-lg border border-border bg-secondary p-0.5">
          {([["flat", MapIcon, "Flat map"], ["globe", Globe2, "Globe"]] as const).map(([id, Icon, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 text-xs", view === id ? "bg-card font-medium text-cream shadow-sm" : "text-muted-foreground hover:text-cream")}>
              <Icon className="h-3.5 w-3.5" aria-hidden />{label}
            </button>
          ))}
        </div>
      </div>

      {q.isError && !d ? (
        <div className="px-4 py-12 text-center">
          <p className="text-sm text-cream">The map couldn't load just now.</p>
          <button type="button" onClick={() => void q.refetch()} className="admin-btn mt-4">Try again</button>
        </div>
      ) : (
        <div className={cn("grid min-h-0 flex-1", flat || full ? "grid-rows-[auto_1fr]" : "md:grid-cols-[minmax(0,1fr)_248px]")}>
          <WorldStage
            rows={d?.rows ?? []}
            metric={shownMetric}
            view={view}
            selected={selected}
            onSelect={setSelected}
            now={now}
            className={flat ? (full ? "h-[clamp(210px,54vw,600px)] lg:h-[clamp(420px,42vw,640px)]" : "h-[clamp(210px,54vw,400px)] lg:h-[clamp(300px,27vw,440px)]") : full ? "h-[min(108vw,440px)] lg:h-[clamp(480px,42vw,640px)]" : "h-[min(104vw,400px)] md:h-[460px]"}
          >
            <ul className="pointer-events-none absolute bottom-3 left-4 hidden space-y-1 sm:block text-xs text-[#d8c3a8]">
              {(d?.rows ?? []).some((r) => r.on_call_now > 0) && (
                <li className="flex items-center gap-2"><span className="mx-1 h-3 w-3 rounded-full border border-[#ffd696]" />Someone on a call</li>
              )}
              <li className="flex items-center gap-2"><span className="h-0.5 w-5 rounded-full bg-[#ff9e54]" />Sunset, right now</li>
            </ul>
          </WorldStage>
          <div className={cn("flex min-h-0 flex-col border-t border-border", flat || full ? "" : "md:h-[460px] md:border-l md:border-t-0")}>
            <div className={cn("p-2", !full && "border-b border-border")}>
              <AdminFilterTabs aria-label="What the lights show" value={shownMetric} onChange={setMetric} options={metrics} className="admin-filter-tabs-flush" />
            </div>
            {!full && <div ref={side} className="min-h-0 flex-1 overflow-y-auto">
              {row && d && <Details row={row} live={d.live} now={now} onClose={() => setSelected(null)} wide={flat} />}
              {d && <CountryList rows={d.rows} metric={shownMetric} selected={selected} onSelect={(c) => setSelected(selected === c ? null : c)} limit={8} wide={flat} />}
            </div>}
            {!full && (d?.rows.length ?? 0) > 8 && (
              <Link to="/admin/growth" className="border-t border-border px-4 py-2.5 text-xs font-medium text-primary hover:underline">All {d!.rows.length} countries</Link>
            )}
          </div>
        </div>
      )}
      {children}
      {note && <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}
