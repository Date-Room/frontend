/**
 * The numbers behind the map, from the world endpoint, or from Growth when
 * the server is older than it (then without anything live).
 */
import { useQuery } from "@tanstack/react-query";
import { getAdminAnalytics, getAdminWorld, type AdminWorld, type AdminWorldCounts, type AnalyticsCountryRow } from "@/lib/admin";
import { ApiError } from "@/lib/api";
import { countryName } from "@/components/admin/CountryBars";
import { placeOf } from "./places";
import { skyPhase } from "./sun";

export type WorldMetric = keyof AdminWorldCounts;
export type WorldRow = AdminWorldCounts & { country: string };
export type WorldData = {
  rows: WorldRow[];
  /** People whose country isn't known, or isn't on the map. Never drawn. */
  unplaced: number;
  guestsOnCall: number;
  /** False when the server can't say who is here right now. */
  live: boolean;
  /** Every country by code, "unknown" included, also those not on the map. */
  counts: Record<string, AdminWorldCounts>;
};

export const METRICS: { value: WorldMetric; label: string; live?: boolean }[] = [
  { value: "people", label: "People" },
  { value: "active_today", label: "Active today", live: true },
  { value: "on_call_now", label: "On a call now", live: true },
  { value: "had_a_date", label: "Had a date" },
  { value: "paid", label: "Paid" },
];

/** Pure: split what can be placed from what can't. */
export function fromWorld(w: AdminWorld): WorldData {
  const rows = w.countries.filter((c) => placeOf(c.country));
  const lost = w.countries.filter((c) => !placeOf(c.country)).reduce((n, c) => n + c.people, 0);
  return { rows, unplaced: w.unknown.people + lost, guestsOnCall: w.guests_on_call_now, live: true, counts: Object.fromEntries([...w.countries.map((c) => [c.country, c]), ["unknown", w.unknown]]) };
}

/** Pure: the same picture from Growth's country breakdown. */
export function fromGrowth(countries: AnalyticsCountryRow[]): WorldData {
  const all = countries.map((c) => ({
    country: c.country,
    people: c.signed_up,
    active_today: 0,
    on_call_now: 0,
    had_a_date: c.had_a_date,
    paid: c.paid,
  }));
  return {
    rows: all.filter((c) => placeOf(c.country)).sort((a, b) => b.people - a.people || a.country.localeCompare(b.country)),
    unplaced: all.filter((c) => !placeOf(c.country)).reduce((n, c) => n + c.people, 0),
    guestsOnCall: 0,
    live: false,
    counts: {},
  };
}

/** Pure: who is around right now, everywhere or in one country; null when the server can't say. */
export function aroundNow(d: WorldData | undefined, country: string | null): { today: number; onCall: number } | null {
  if (!d?.live) return null;
  const rows = country ? [d.counts[country]].filter(Boolean) : Object.values(d.counts);
  return { today: rows.reduce((n, r) => n + r.active_today, 0), onCall: rows.reduce((n, r) => n + r.on_call_now, 0) };
}

export async function loadWorld(includeTeam = false): Promise<WorldData> {
  try {
    return fromWorld(await getAdminWorld(includeTeam));
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    return fromGrowth((await getAdminAnalytics(30, includeTeam)).countries ?? []);
  }
}

export function useWorld(includeTeam = false) {
  return useQuery({
    queryKey: ["admin-world", includeTeam],
    queryFn: () => loadWorld(includeTeam),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
}

function sentenceList(names: string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Pure: "It's evening in Kenya and Uganda. 433 people are there." */
export function eveningLine(rows: WorldRow[], at: Date): string {
  const lit = rows.filter((r) => r.people > 0);
  if (lit.length === 0) return "A light appears for each country as people sign up.";
  const evening = lit.filter((r) => skyPhase(placeOf(r.country)!, at) === "evening").sort((a, b) => b.people - a.people);
  if (evening.length === 0) return "It isn't evening anywhere your people are right now.";
  const people = evening.reduce((n, r) => n + r.people, 0);
  const extra = evening.length - 3;
  const names = evening.slice(0, 3).map((r) => countryName(r.country));
  if (extra > 0) names.push(`${extra} more ${extra === 1 ? "country" : "countries"}`);
  return `It's evening in ${sentenceList(names)}. ${people.toLocaleString("en")} ${people === 1 ? "person is" : "people are"} there.`;
}
