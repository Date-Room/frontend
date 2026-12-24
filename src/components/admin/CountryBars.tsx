/**
 * Who they are, and whether they stay. One series (sign-ups) as thin
 * horizontal bars sorted largest first; the rates beside each bar say
 * which group converts, which is what spending should follow. Beyond the
 * top rows everything folds into "Other". Rows are buttons: picking one
 * filters the page to that group. Used for countries, sign-up channels and
 * platforms.
 */
import { useState, type ReactNode } from "react";
import type { AnalyticsCountryRow } from "@/lib/admin";
import { cn } from "@/lib/utils";

const TOP = 10;

/** The rate columns every breakdown row carries. */
export type BreakdownRow = {
  key: string;
  signed_up: number;
  new_in_period: number;
  /** Missing on servers older than the funnel rework. */
  opened_a_room?: number;
  had_a_date: number;
  /** Opened or joined a room a day or more after signing up. */
  used_again?: number;
  came_back_later: number;
  paid: number;
  /** Only where the server says who is here right now. */
  on_call?: number;
};

/** Pure: "used it again" from any server; older ones only had a visit-based count. */
export function usedAgain(r: BreakdownRow): number {
  return r.used_again ?? r.came_back_later;
}

let names: Intl.DisplayNames | null = null;
/** Pure-ish: "KE" → "Kenya"; "unknown" → "Unknown". */
export function countryName(code: string): string {
  if (code === "unknown") return "Unknown";
  if (code === "other") return "Other";
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "region" });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Pure: "KE" → 🇰🇪; anything that isn't two letters → "". */
export function flag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** Pure: the top rows by sign-ups plus one summed "other" row. */
export function foldRows(rows: BreakdownRow[], top = TOP): BreakdownRow[] {
  const sorted = [...rows].sort((a, b) => b.signed_up - a.signed_up || a.key.localeCompare(b.key));
  if (sorted.length <= top + 1) return sorted;
  const other = sorted.slice(top).reduce<BreakdownRow>(
    (acc, r) => ({
      key: "other",
      signed_up: acc.signed_up + r.signed_up,
      new_in_period: acc.new_in_period + r.new_in_period,
      opened_a_room: (acc.opened_a_room ?? 0) + (r.opened_a_room ?? 0),
      had_a_date: acc.had_a_date + r.had_a_date,
      used_again: (acc.used_again ?? 0) + usedAgain(r),
      came_back_later: acc.came_back_later + r.came_back_later,
      paid: acc.paid + r.paid,
      on_call: r.on_call == null && acc.on_call == null ? undefined : (acc.on_call ?? 0) + (r.on_call ?? 0),
    }),
    { key: "other", signed_up: 0, new_in_period: 0, opened_a_room: 0, had_a_date: 0, used_again: 0, came_back_later: 0, paid: 0 },
  );
  return [...sorted.slice(0, top), other];
}

/** Pure: country rows folded, kept in their original shape. */
export function foldCountries(rows: AnalyticsCountryRow[], top = TOP): AnalyticsCountryRow[] {
  return foldRows(rows.map(({ country, ...r }) => ({ key: country, ...r })), top).map(({ key, ...r }) => ({
    country: key,
    ...r,
  }));
}

const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "—");

export function BreakdownBars({
  rows,
  header,
  label,
  selected,
  onSelect,
  empty = "No sign-ups yet.",
  top = TOP,
}: {
  rows: BreakdownRow[];
  header: string;
  label: (key: string) => ReactNode;
  selected: string | null;
  onSelect: (key: string | null) => void;
  empty?: string;
  top?: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const shown = foldRows(rows, top);
  const live = shown.some((r) => r.on_call != null);
  const max = Math.max(1, ...shown.map((r) => r.signed_up));
  if (shown.length === 0) return <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="whitespace-nowrap text-left text-[11px] text-muted-foreground">
          <tr>
            <th className="px-4 py-2">{header}</th>
            <th className="px-2 py-2">Signed up</th>
            <th className="px-2 py-2 text-right" title="signed up in the selected period">New</th>
            {live && <th className="px-2 py-2 text-right" title="signed-in people on a call right now">On a call</th>}
            <th className="px-2 py-2 text-right" title="% of this group's sign-ups who opened or joined a room">Opened a room</th>
            <th className="px-2 py-2 text-right" title="% of this group's sign-ups who had a date">Had a date</th>
            <th className="px-2 py-2 text-right" title="% who opened or joined a room again, a day or more after signing up">Used again</th>
            <th className="px-4 py-2 text-right" title="% who paid real money">Paid</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const clickable = r.key !== "other";
            const active = selected?.toLowerCase() === r.key.toLowerCase();
            return (
              <tr
                key={r.key}
                onMouseEnter={() => setHover(r.key)}
                onMouseLeave={() => setHover(null)}
                onClick={clickable ? () => onSelect(active ? null : r.key) : undefined}
                className={cn(
                  "border-t border-border",
                  clickable && "cursor-pointer",
                  (hover === r.key || active) && "bg-secondary",
                )}
              >
                <td className="whitespace-nowrap px-4 py-1.5 text-cream/90">
                  {clickable ? (
                    <button type="button" aria-pressed={active} onClick={(e) => { e.stopPropagation(); onSelect(active ? null : r.key); }} className="min-h-7 rounded text-left hover:underline">
                      {label(r.key)}
                    </button>
                  ) : (
                    "Other"
                  )}
                </td>
                <td className="w-[45%] px-2 py-1.5">
                  <div className="flex items-center gap-2" title={`${r.signed_up} signed up · ${r.opened_a_room ?? "?"} opened a room · ${r.had_a_date} had a date · ${usedAgain(r)} used it again · ${r.paid} paid`}>
                    <div className="h-2.5 flex-1">
                      <div
                        className={cn("h-full rounded-r-[4px]", active || hover === r.key ? "bg-primary" : "bg-primary/70")}
                        style={{ width: `${(100 * r.signed_up) / max}%`, minWidth: r.signed_up ? 3 : 0 }}
                      />
                    </div>
                    <span className="min-w-10 shrink-0 text-right font-semibold tabular-nums text-cream">{r.signed_up.toLocaleString("en")}</span>
                  </div>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">{r.new_in_period || "—"}</td>
                {live && <td className={cn("px-2 py-1.5 text-right tabular-nums", r.on_call ? "font-semibold text-primary" : "text-muted-foreground")}>{r.on_call || "—"}</td>}
                <td className="px-2 py-1.5 text-right tabular-nums">{r.opened_a_room == null ? "—" : pct(r.opened_a_room, r.signed_up)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{pct(r.had_a_date, r.signed_up)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{pct(usedAgain(r), r.signed_up)}</td>
                <td className="px-4 py-1.5 text-right tabular-nums">{pct(r.paid, r.signed_up)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CountryBars({
  rows,
  selected,
  onSelect,
  onCall,
  top,
}: {
  rows: AnalyticsCountryRow[];
  selected: string | null;
  onSelect: (country: string | null) => void;
  /** People on a call per country, when the server knows. */
  onCall?: Record<string, number>;
  top?: number;
}) {
  return (
    <BreakdownBars
      rows={rows.map(({ country, ...r }) => ({ key: country, ...r, on_call: onCall && (onCall[country] ?? 0) }))}
      top={top}
      header="Country"
      label={(c) => (
        <>
          {flag(c) && (
            <span className="mr-1.5" aria-hidden>
              {flag(c)}
            </span>
          )}
          {countryName(c)}
        </>
      )}
      selected={selected}
      onSelect={onSelect}
    />
  );
}
