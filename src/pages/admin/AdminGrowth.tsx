/**
 * Growth answers "who is here, where are they, and are they staying?": how
 * many people, how fast that grows, what they pay, the world map, who got
 * from sign-up to a real date and back again, what rooms opened and how they were paid for, and
 * which permanent rooms nobody is paying for. Read from the analytics log,
 * which outlives room purges; team and test accounts are left out (friends
 * the founders invite are real users, and rooms they share with a founder
 * count).
 */
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { AdminPageSkeleton, SkeletonList } from "@/components/skeletons/AppSkeletons";
import { toast } from "sonner";
import {
  getAdminActivity,
  getAdminAnalytics,
  postAdminAnalyticsBackfill,
  type ActivityGroup,
  type AnalyticsFunnelStep,
  type AnalyticsReport, type AnalyticsUsage, ROOM_KIND_LABELS, type RoomKindFilter } from "@/lib/admin";
import { ApiError } from "@/lib/api";
import { RevenueChart } from "@/components/admin/RevenueChart";
import { BreakdownBars, CountryBars, countryName, flag } from "@/components/admin/CountryBars";
import { HeadlineTile, PageHeader, Panel, PeriodSwitch, StatTile, StatusChip } from "@/components/admin/AdminUI";
import { formatMoney } from "@/components/admin/money";
import { RevenueByMarket } from "@/components/admin/RevenueByMarket";
import { aroundNow, useWorld } from "@/components/admin/world/worldData";
import { WorldPanel } from "@/components/admin/world/WorldPanel";
import { cn } from "@/lib/utils";

const FUNNEL_LABELS: Record<AnalyticsFunnelStep["step"], string> = {
  signed_up: "Signed up",
  opened_or_joined_room: "Opened or joined a room",
  had_a_date: "Had a date (both on the call)",
  used_again: "Used it again (a room, a day or more later)",
  // Older servers only.
  came_back_later: "Came back on a later day",
  paid: "Paid real money",
};

/** Pure: the counts beside the funnel, as labelled lines (empty on older servers). */
export function usageLines(u: AnalyticsUsage | undefined): { label: string; value: number }[] {
  if (!u) return [];
  return [
    { label: "Signed up but never opened a room", value: u.never_opened_a_room },
    { label: "Opened a room, no date yet", value: u.opened_but_no_date },
    { label: "Used it again without a date", value: u.used_again_without_a_date },
    { label: "Paid real money (anyone)", value: u.paid },
  ];
}

const PAID_VIA_LABELS: Record<string, string> = {
  free: "Free try",
  purchase: "Paid",
  subscription: "Subscription",
  promo: "Promo code",
  admin_grant: "Admin grant",
  dev_checkout: "Dev checkout",
  open_beta: "Free (paywall off)",
  unknown: "Unknown (from before tracking)",
};

const PROVIDER_LABELS: Record<string, string> = {
  apple: "App Store",
  google: "Google Play",
  stripe: "Card (Stripe)",
  mpesa: "M-Pesa",
  pokeapay: "M-Pesa (PokeaPay)",
  promo: "Promo code",
  admin: "Admin grant",
  dev: "Dev checkout",
};

const SOURCE_LABELS: Record<string, string> = {
  real: "Real money",
  test: "Store test",
  promo: "Gift · promo",
  admin: "Gift · admin",
  dev: "Dev",
};

const PRODUCT_LABELS: Record<string, string> = {
  date_pack: "Date Pack",
  long_pack: "Long Pack",
  together: "Together",
  crew: "Crew",
  time_extension: "Time extension",
  other: "Other",
};

const PLATFORM_LABELS: Record<string, string> = { web: "Web", ios: "iPhone", android: "Android" };

/** Pure: "recap" → "Recap", "chaperon_badge" → "Chaperon badge"; referral and direct get plain names. */
export function channelLabel(channel: string): string {
  if (channel === "direct") return "Direct (no link tag)";
  if (channel === "referral") return "Referred by a friend";
  const words = channel.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Pure: the active filters as one subtitle fragment. */
export function filterSummary(f: {
  country: string | null;
  platform: string | null;
  channel: string | null;
  kind?: RoomKindFilter | null;
}): string {
  const parts = [
    f.kind ? ROOM_KIND_LABELS[f.kind] : null,
    f.country ? countryName(f.country) : null,
    f.platform ? (PLATFORM_LABELS[f.platform] ?? f.platform) : null,
    f.channel ? channelLabel(f.channel) : null,
  ].filter(Boolean);
  return parts.length ? `${parts.join(" · ")} · ` : "";
}

/** Pure: "40%" of a total, or "—" when there's nothing to divide. */
export function share(n: number, of: number): string {
  return of ? `${Math.round((100 * n) / of)}%` : "—";
}

const PACKAGE_LABELS: Record<string, string> = {
  single_pass: "Try",
  date_pack: "Date Pack",
  long_pack: "Long Pack",
  subscription: "Together",
};

const CLOSED_LABELS: Record<string, string> = {
  recap_expired: "Recap window ended",
  lapsed: "Lapsed (not renewed)",
  closed_by_members: "Closed by the couple",
  deleted_by_host: "Deleted by host",
};

/** Pure: what to tell an admin when the growth numbers can't load. */
export function loadProblem(error: unknown): { title: string; body: string; retry: boolean } {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 404) {
    return {
      title: "Growth tracking isn't live on the server yet",
      body: "This page is ready, but the server update that records rooms, dates and visits hasn't been deployed. Once it is, numbers appear here on their own. Then press Rebuild history to fill in what we can from before.",
      retry: false,
    };
  }
  if (status === 401 || status === 403) {
    return {
      title: "This account can't see growth numbers",
      body: "Growth is for platform admins. Sign in with an admin account to see it.",
      retry: false,
    };
  }
  return {
    title: "Couldn't reach the server just now",
    body: "Nothing is lost. The numbers are still being recorded; this page just couldn't fetch them. Try again in a moment.",
    retry: true,
  };
}

/** Pure: a label for a paid_via value, falling back to the raw value. */
export function paidViaLabel(v: string): string {
  return PAID_VIA_LABELS[v] ?? v;
}

/** Pure: true when a paid_via value means money actually moved. */
export function isRealMoney(v: string): boolean {
  return v === "purchase" || v === "subscription";
}

/** Pure: each funnel step with its % of sign-ups and % of the step before. */
export function funnelRows(steps: AnalyticsFunnelStep[]) {
  const top = steps[0]?.users ?? 0;
  return steps.map((s, i) => {
    const prev = i === 0 ? s.users : steps[i - 1].users;
    return {
      ...s,
      label: FUNNEL_LABELS[s.step] ?? s.step,
      ofTop: top ? Math.round((100 * s.users) / top) : 0,
      ofPrev: prev ? Math.round((100 * s.users) / prev) : 0,
    };
  });
}

/** Pure: "14m", "1h 05m", "—". */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return "—";
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** Pure: one plain sentence for a recent-activity row. */
export function eventLine(kind: string, props: Record<string, unknown>): string {
  const pkg = PACKAGE_LABELS[String(props.package ?? "")] ?? String(props.package ?? "room");
  const via = props.paid_via ? ` · ${paidViaLabel(String(props.paid_via))}` : "";
  switch (kind) {
    case "room_opened":
      return `Opened a ${pkg} room${via}`;
    case "room_joined":
      return props.is_guest ? `A guest joined a ${pkg} room` : `Joined a ${pkg} room`;
    case "date_connected":
      return `Both people on the call (${pkg})`;
    case "room_ended":
      return `Ended a ${pkg} room${props.call_seconds ? ` after ${formatDuration(Number(props.call_seconds))}` : ""}`;
    case "room_promoted":
      return `Made a room permanent${via}`;
    case "room_renewed":
      return `Renewed a Together room${via}`;
    case "room_purged":
      return `Room closed · ${CLOSED_LABELS[String(props.reason)] ?? String(props.reason ?? "")}`;
    case "signed_up":
      return "Signed up";
    case "night_started":
      return "Started a squad night";
    case "night_refunded":
      return "Squad night refunded";
    default:
      return kind;
  }
}

/**
 * Pure: everyone who signed up, how many of them in the period, and the
 * growth that is: new people for every hundred there were before. `growth` is
 * null when there was nobody before, because no percentage is true then.
 */
export function growthNumbers(r: Pick<AnalyticsReport, "funnel" | "daily">): { users: number; added: number; before: number; growth: number | null } {
  const users = r.funnel[0]?.users ?? 0;
  const added = r.daily.reduce((n, d) => n + (d.signups || 0), 0);
  const before = Math.max(0, users - added);
  return { users, added, before, growth: before > 0 ? (100 * added) / before : null };
}

/** Pure: "+16.4%", "0%", "New" when everyone is new, "—" with nobody at all. */
export function growthLabel({ added, growth }: { added: number; growth: number | null }): string {
  if (growth == null) return added > 0 ? "New" : "—";
  if (added === 0) return "0%";
  const shown = growth >= 100 ? Math.round(growth).toLocaleString("en") : growth.toFixed(1).replace(/\.0$/, "");
  return shown === "0" ? "+<0.1%" : `+${shown}%`;
}

/** Pure: at most `max` bars, neighbouring days added together, oldest first. */
export function signupBars(daily: { signups: number }[], max = 30): number[] {
  const size = Math.max(1, Math.ceil(daily.length / max));
  const bars: number[] = [];
  // Counted back from today, so the newest bar is always a full one.
  for (let end = daily.length; end > 0; end -= size) bars.unshift(daily.slice(Math.max(0, end - size), end).reduce((n, d) => n + d.signups, 0));
  return bars;
}

function SignupBars({ daily }: { daily: AnalyticsReport["daily"] }) {
  const bars = signupBars(daily);
  const max = Math.max(1, ...bars);
  return (
    <div aria-hidden className="flex h-10 items-end gap-[3px]">
      {bars.map((n, i) => <span key={i} className={cn("min-w-0 flex-1 rounded-t-[2px]", n > 0 ? "bg-good" : "bg-border")} style={{ height: `${Math.max(5, (100 * n) / max)}%` }} />)}
    </div>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

function sum(rows: AnalyticsReport["daily"], key: keyof AnalyticsReport["daily"][number]) {
  return rows.reduce((n, r) => n + (Number(r[key]) || 0), 0);
}

/** Rebuild history is a one-off repair (it recovered rooms from before
 * tracking began); kept out of the way so it isn't pressed by habit. */
function AdminTools() {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-xs">
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-muted-foreground hover:text-cream">
        {open ? "Hide admin tools" : "Admin tools"}
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-border bg-card px-4 py-3">
          <p className="max-w-2xl text-muted-foreground">
            Rebuild history recovers rooms and visits from before tracking began in late September. It replaces its own
            earlier rebuild, so it is safe to repeat, but you shouldn't need it again.
          </p>
          <Backfill />
        </div>
      )}
    </div>
  );
}

const FEED_GROUPS: { id: ActivityGroup | null; label: string }[] = [
  { id: null, label: "Everything" },
  { id: "calls", label: "Calls" },
  { id: "signups", label: "Sign-ups" },
  { id: "rooms", label: "Rooms closed / kept" },
];

function ActivityFeed({ includeTeam }: { includeTeam: boolean }) {
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const [search, setSearch] = useState("");
  const q = useInfiniteQuery({
    queryKey: ["admin-activity", includeTeam, group, search.trim().toLowerCase()],
    queryFn: ({ pageParam }) => getAdminActivity({ includeTeam, group, search, before: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_before,
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total;
  return (
    <Panel
      title="Activity"
      hint={total == null ? "newest first" : `newest first · ${items.length} of ${total}`}
      right={
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="One person's email…"
          aria-label="Filter activity by email"
          className="w-48 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-cream/90"
        />
      }
    >
      <div className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2">
        {FEED_GROUPS.map((g) => (
          <button
            key={g.label}
            type="button"
            onClick={() => setGroup(g.id)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs",
              group === g.id ? "bg-secondary text-cream" : "text-muted-foreground hover:bg-secondary",
            )}
          >
            {g.label}
          </button>
        ))}
      </div>
      {q.isError && items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          {q.error instanceof ApiError && q.error.status === 404
            ? "The full activity list arrives with the next server update."
            : "Couldn't load activity just now."}
        </p>
      ) : items.length === 0 ? (
        q.isLoading ? <SkeletonList rows={4} className="border-0" /> : <p className="px-4 py-6 text-sm text-muted-foreground">Nothing here yet.</p>
      ) : (
        <ul>
          {items.map((e, i) => (
            <li key={`${e.at}-${e.kind}-${i}`} className="flex flex-wrap items-baseline gap-x-3 border-t border-border px-4 py-2 text-sm first:border-t-0">
              <span className="w-28 shrink-0 text-xs tabular-nums text-muted-foreground">{when(e.at)}</span>
              <span className="text-cream/90">{eventLine(e.kind, e.props)}</span>
              <span className="ml-auto text-xs text-muted-foreground">{e.user_email ?? "guest"}{e.backfilled ? " · rebuilt" : ""}</span>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="border-t border-border px-4 py-2 text-center">
          <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline disabled:opacity-40">
            {q.isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Load older
          </button>
        </div>
      )}
    </Panel>
  );
}

function Backfill() {
  const qc = useQueryClient();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof postAdminAnalyticsBackfill>> | null>(null);
  const run = useMutation({
    mutationFn: (apply: boolean) => postAdminAnalyticsBackfill(apply),
    onSuccess: (r) => {
      if (r.applied) {
        toast.success(`Rebuilt ${r.events} events and ${r.active_user_days} active days`);
        setPreview(null);
        void qc.invalidateQueries({ queryKey: ["admin-analytics"] });
      } else {
        setPreview(r);
      }
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Backfill failed"),
  });
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {preview ? (
        <>
          <span className="text-muted-foreground">
            Will rebuild {preview.events} room events and {preview.active_user_days} active days for {preview.users_with_activity} people.
          </span>
          <button type="button" disabled={run.isPending} onClick={() => run.mutate(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/15 px-3 py-1.5 text-cream hover:bg-primary/25 disabled:opacity-40">
            {run.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Apply
          </button>
          <button type="button" onClick={() => setPreview(null)} className="rounded-lg px-2 py-1.5 text-muted-foreground hover:text-cream">Cancel</button>
        </>
      ) : (
        <button type="button" disabled={run.isPending} onClick={() => run.mutate(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-cream/90 hover:bg-secondary disabled:opacity-40">
          {run.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Rebuild history
        </button>
      )}
    </div>
  );
}

const SELECT = "rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-cream/90";

export default function AdminGrowth() {
  const [days, setDays] = useState<7 | 30 | 90 | 365>(30);
  const [includeTeam, setIncludeTeam] = useState(false);
  // In the address, so the Dashboard map can open this page on one country.
  const [params, setParams] = useSearchParams();
  const country = params.get("country");
  const setCountry = (next: string | null) =>
    setParams((prev) => { const p = new URLSearchParams(prev); if (next) p.set("country", next); else p.delete("country"); return p; }, { replace: true });
  const [platform, setPlatform] = useState<string | null>(null);
  const [channel, setChannel] = useState<string | null>(null);
  const [kind, setKind] = useState<RoomKindFilter | null>(null);
  const filtered = Boolean(country || platform || channel || kind);
  const q = useQuery({
    queryKey: ["admin-analytics", days, includeTeam, country, platform, channel, kind],
    queryFn: () => getAdminAnalytics(days, includeTeam, { country, platform, channel, kind }),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
  const r = q.data;
  const world = useWorld(includeTeam);
  const [everyCountry, setEveryCountry] = useState(false);
  // The live counts can't be split by platform, channel or room kind.
  const split = Boolean(platform || channel || kind);
  const around = split ? null : aroundNow(world.data, country);
  const onCall = world.data?.live ? Object.fromEntries(Object.entries(world.data.counts).map(([c, n]) => [c, n.on_call_now])) : undefined;
  const period = `last ${days === 365 ? "year" : `${days} days`}`;
  const people = r && growthNumbers(r);
  const daily = r?.daily ?? [];
  const active = daily.map((d) => d.active_users);
  const avgActive = active.length ? Math.round(active.reduce((a, b) => a + b, 0) / active.length) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Growth" actions={<PeriodSwitch value={days} options={[7, 30, 90, 365] as const} onChange={setDays} />}>
        Who is here, where they are, and whether they stay · {filterSummary({ country, platform, channel, kind })}{period}
        {r && (r.tracking_since ? ` · exact since ${day(r.tracking_since)}` : " · tracking starts with the next room")}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Room kind" value={kind ?? ""} onChange={(e) => setKind((e.target.value || null) as RoomKindFilter | null)} className={SELECT}>
          <option value="">Dates and squads</option>
          {(["date", "squad"] as const).map((k) => (
            <option key={k} value={k}>
              {ROOM_KIND_LABELS[k]} ({r?.room_kinds?.[k] ?? 0})
            </option>
          ))}
        </select>
        {(r?.countries?.length ?? 0) > 0 && (
          <select aria-label="Country" value={country ?? ""} onChange={(e) => setCountry(e.target.value || null)} className={SELECT}>
            <option value="">All countries</option>
            {(r?.countries ?? []).map((c) => (
              <option key={c.country} value={c.country}>
                {flag(c.country)} {countryName(c.country)} ({c.signed_up})
              </option>
            ))}
          </select>
        )}
        {r?.platforms && (
          <select aria-label="Platform" value={platform ?? ""} onChange={(e) => setPlatform(e.target.value || null)} className={SELECT}>
            <option value="">All platforms</option>
            {["web", "ios", "android"].map((p) => (
              <option key={p} value={p}>
                {PLATFORM_LABELS[p]}
              </option>
            ))}
          </select>
        )}
        {(r?.channels?.length ?? 0) > 0 && (
          <select aria-label="Sign-up channel" value={channel ?? ""} onChange={(e) => setChannel(e.target.value || null)} className={SELECT}>
            <option value="">All channels</option>
            {(r?.channels ?? []).map((c) => (
              <option key={c.channel} value={c.channel}>
                {channelLabel(c.channel)} ({c.signed_up})
              </option>
            ))}
          </select>
        )}
        {filtered && (
          <button type="button" onClick={() => { setCountry(null); setPlatform(null); setChannel(null); setKind(null); }} className="text-xs text-primary hover:underline">
            Clear filters
          </button>
        )}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" className="accent-primary" checked={includeTeam} onChange={(e) => setIncludeTeam(e.target.checked)} />
          Include team
        </label>
      </div>

      {q.isError && !r && (() => {
        const problem = loadProblem(q.error);
        return (
          <div className="rounded-xl border border-border bg-card px-6 py-10 text-center">
            <p className="text-base font-semibold text-cream">{problem.title}</p>
            <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{problem.body}</p>
            {problem.retry && (
              <button type="button" onClick={() => void q.refetch()} disabled={q.isFetching} className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-cream/90 hover:bg-secondary disabled:opacity-40">
                {q.isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Try again
              </button>
            )}
          </div>
        );
      })()}
      {!r && !q.isError && <AdminPageSkeleton stats={4} rows={4} />}

      {r && people && (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <HeadlineTile
              label={country ? `Users · ${countryName(country)}` : "Users"}
              value={people.users.toLocaleString("en")}
              trend={{ text: `+${people.added.toLocaleString("en")}`, tone: people.added > 0 ? "up" : "flat" }}
              sub={`in the ${period}`}
            >
              {around && (
                <p className="text-sm text-cream/90">
                  <b className="tabular-nums">{around.today.toLocaleString("en")}</b> active today · <b className="tabular-nums">{around.onCall.toLocaleString("en")}</b> on a call now
                </p>
              )}
              <p className="text-xs text-muted-foreground">Everyone who signed up{includeTeam ? ", with the team." : ", without the team."}</p>
            </HeadlineTile>
            <HeadlineTile
              label="Platform growth"
              value={growthLabel(people)}
              tone="good"
              sub={people.before > 0 ? `${people.added.toLocaleString("en")} new on top of ${people.before.toLocaleString("en")}, ${period}` : people.added > 0 ? `All ${people.added.toLocaleString("en")} joined in the ${period}` : "Nobody has signed up yet"}
            >
              <SignupBars daily={daily} />
            </HeadlineTile>
          </div>

          {r.revenue_by_market && <RevenueByMarket markets={r.revenue_by_market} rates={r.revenue_rates} period={period} country={country} roomFilter={Boolean(kind)} />}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Dates" value={sum(daily, "dates").toLocaleString("en")} sub="both people on the call" />
            <StatTile label="Rooms opened" value={sum(daily, "opened").toLocaleString("en")} sub={`${sum(daily, "opened_paid")} paid · ${sum(daily, "opened_free")} free`} />
            <StatTile label="Visits per day" value={avgActive.toLocaleString("en")} sub={`signed in · ${active[active.length - 1] ?? 0} today`} />
            <StatTile label="Typical call" value={formatDuration(r.median_call_seconds)} sub="median, ended rooms" />
          </div>

          <WorldPanel includeTeam={includeTeam} selected={country} onSelect={setCountry}>
            {split && <p className="border-t border-border px-4 py-2.5 text-xs text-warn">The map and this list show everyone. Only the country filter changes them.</p>}
            {r.countries ? (
              <div className="border-t border-border">
                <CountryBars rows={r.countries} selected={country} onSelect={setCountry} onCall={onCall} top={everyCountry ? Infinity : undefined} />
                {r.countries.length > 11 && (
                  <button type="button" aria-expanded={everyCountry} onClick={() => setEveryCountry((v) => !v)} className="w-full border-t border-border px-4 py-2.5 text-left text-xs font-medium text-primary hover:underline">
                    {everyCountry ? "Show the top 10" : `Show all ${r.countries.length} countries`}
                  </button>
                )}
              </div>
            ) : (
              <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">
                The country breakdown arrives with the next server update.
              </p>
            )}
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              Countries only, never cities or addresses. A country comes from the app store, else where they signed up, else
              their last visit, else their profile, so a VPN can make it wrong. IP geolocation by{" "}
              <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="underline hover:text-cream">DB-IP</a>.
            </p>
          </WorldPanel>

          {(r.channels || r.platforms) && (
            <div className="grid gap-4 2xl:grid-cols-2">
              {r.channels && (
                <Panel title="How they found us" hint="the link they signed up through · click to filter">
                  <BreakdownBars
                    rows={r.channels.map(({ channel: key, ...rest }) => ({ key, ...rest }))}
                    header="Channel"
                    label={channelLabel}
                    selected={channel}
                    onSelect={setChannel}
                  />
                </Panel>
              )}
              {r.platforms && (
                <Panel title="Where they use it" hint="someone on web and iPhone counts in both · click to filter">
                  <BreakdownBars
                    rows={r.platforms.map(({ platform: key, ...rest }) => ({ key, ...rest }))}
                    header="Platform"
                    label={(k) => PLATFORM_LABELS[k] ?? k}
                    selected={platform}
                    onSelect={setPlatform}
                    empty="No sign-ins recorded yet."
                  />
                </Panel>
              )}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Panel title="From sign-up to staying" hint="all time · each step counts only people who made the one before · right column is % of that step">
              <div className="space-y-3 px-4 py-4">
                {funnelRows(r.funnel).map((s, i) => (
                  <div key={s.step}>
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="min-w-0 text-cream/90">{s.label}</span>
                      <span className="ml-auto tabular-nums font-semibold">{s.users}</span>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground" title="of the step before">
                        {i === 0 ? "" : `${s.ofPrev}%`}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-primary/70" style={{ width: `${s.ofTop}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              {usageLines(r.usage).length > 0 && (
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-border px-4 py-3 text-xs">
                  {usageLines(r.usage).map((l) => (
                    <div key={l.label} className="contents">
                      <dt className="text-muted-foreground">{l.label}</dt>
                      <dd className="text-right tabular-nums text-cream/90">{l.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Panel>

            <Panel title="Do sign-ups come back and use it?" hint="% of each week's sign-ups who opened or joined a room N weeks later">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2">Week of</th>
                      <th className="px-2 py-2 text-right">Joined</th>
                      {[1, 2, 3, 4].map((n) => <th key={n} className="px-2 py-2 text-right">Wk {n}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {r.cohorts.map((c) => (
                      <tr key={c.week_of} className="border-t border-border">
                        <td className="px-4 py-1.5 text-muted-foreground">{day(c.week_of)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{c.signed_up}</td>
                        {c.active_pct.map((pct, i) => (
                          <td key={i} className="px-2 py-1.5 text-right tabular-nums">
                            {pct == null ? (
                              <span className="text-muted-foreground">·</span>
                            ) : (
                              <span className="rounded px-1.5 py-0.5" style={{ background: `hsl(var(--primary) / ${Math.min(0.06 + pct / 250, 0.4)})` }}>{pct}%</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Dates per day" hint="both people on the call">
              <div className="px-4 pb-2 pt-3"><RevenueChart points={daily.map((d) => ({ day: d.day, value: d.dates }))} label="Dates per day" height={180} /></div>
            </Panel>
            <Panel title="People visiting per day" hint="signed in, whether or not they used a room (an open tab counts)">
              <div className="px-4 pb-2 pt-3"><RevenueChart points={daily.map((d) => ({ day: d.day, value: d.active_users }))} label="People visiting per day" height={180} /></div>
            </Panel>
          </div>

          {r.room_types && (
            <Panel title="Most-used rooms" hint={`rooms opened in the period, and what happened in them · last ${days} days`}>
              {r.room_types.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No rooms opened in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="whitespace-nowrap text-left text-[11px] text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2">Room</th>
                        <th className="px-2 py-2 text-right">Opened</th>
                        <th className="px-2 py-2 text-right" title="booked for a later time rather than opened now">Scheduled</th>
                        <th className="px-2 py-2 text-right" title="both people were on the call">Became a date</th>
                        <th className="px-2 py-2 text-right" title="the partner joined without an account">Guest partner</th>
                        <th className="px-4 py-2 text-right">Typical call</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.room_types.map((t) => (
                        <tr key={t.package} className="border-t border-border">
                          <td className="px-4 py-1.5 text-cream/90">{PACKAGE_LABELS[t.package] ?? t.package}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{t.opened}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{share(t.scheduled, t.opened)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{share(t.dates, t.opened)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{share(t.guest_partner, t.opened)}</td>
                          <td className="px-4 py-1.5 text-right tabular-nums">{formatDuration(t.median_call_seconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel title="Rooms opened" hint={`by type and how they were paid for · last ${days} days`}>
              {r.rooms_by_package.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No rooms opened in this period.</p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead className="text-left text-[11px] text-muted-foreground">
                    <tr><th className="px-4 py-2">Room</th><th className="px-4 py-2">Paid for by</th><th className="px-4 py-2 text-right">Rooms</th></tr>
                  </thead>
                  <tbody>
                    {r.rooms_by_package.map((row) => (
                      <tr key={`${row.package}-${row.paid_via}`} className="border-t border-border">
                        <td className="px-4 py-2 text-cream/90">{PACKAGE_LABELS[row.package] ?? row.package}</td>
                        <td className={cn("px-4 py-2", isRealMoney(row.paid_via) ? "text-good" : "text-muted-foreground")}>{paidViaLabel(row.paid_via)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{row.rooms}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </Panel>
            <Panel title="Made permanent, renewed, closed" hint={`last ${days} days`}>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
                {[
                  ["Made permanent", r.promotions],
                  ["Renewed", r.renewals],
                ].map(([label, counts]) => {
                  const entries = Object.entries(counts as Record<string, number>);
                  return (
                    <div key={label as string} className="contents">
                      <dt className="text-muted-foreground">{label as string}</dt>
                      <dd className="text-right tabular-nums">{entries.reduce((n, [, v]) => n + v, 0)}</dd>
                      {entries.map(([k, v]) => (
                        <div key={k} className="contents">
                          <dt className="pl-3 text-xs text-muted-foreground">{paidViaLabel(k)}</dt>
                          <dd className="text-right text-xs tabular-nums text-muted-foreground">{v}</dd>
                        </div>
                      ))}
                    </div>
                  );
                })}
                <dt className="text-muted-foreground">Closed</dt>
                <dd className="text-right tabular-nums">{Object.values(r.closed_reasons).reduce((a, b) => a + b, 0)}</dd>
                {Object.entries(r.closed_reasons).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="pl-3 text-xs text-muted-foreground">{CLOSED_LABELS[k] ?? k}</dt>
                    <dd className="text-right text-xs tabular-nums text-muted-foreground">{v}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </div>

          {r.revenue && (
            <Panel title="Revenue by product" hint={`real money only, gifts and store tests left out · last ${days} days`}>
              {r.revenue.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No real-money sales in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead className="whitespace-nowrap text-left text-[11px] text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2">Product</th>
                        <th className="px-2 py-2 text-right">Sales</th>
                        <th className="px-2 py-2 text-right">Buyers</th>
                        <th className="px-4 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.revenue.map((v) => (
                        <tr key={`${v.product}-${v.currency}`} className="border-t border-border">
                          <td className="px-4 py-1.5 text-cream/90">{PRODUCT_LABELS[v.product] ?? v.product}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{v.sales}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{v.buyers}</td>
                          <td className="px-4 py-1.5 text-right tabular-nums text-good">{formatMoney(v.amount, v.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(r.team_revenue?.length ?? 0) > 0 && (
                <div className="border-t border-border px-4 py-3">
                  <p className="text-xs font-semibold text-muted-foreground">Team and test payments · left out above</p>
                  <ul className="mt-1.5 space-y-1 text-sm">
                    {r.team_revenue!.map((v) => (
                      <li key={`${v.product}-${v.currency}`} className="flex items-baseline gap-3 text-muted-foreground">
                        <span className="text-cream/80">{PRODUCT_LABELS[v.product] ?? v.product}</span>
                        <span className="text-xs">
                          {v.sales} sale{v.sales === 1 ? "" : "s"} · {v.buyers} account{v.buyers === 1 ? "" : "s"}
                        </span>
                        <span className="ml-auto tabular-nums">{formatMoney(v.amount, v.currency)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(r.received_total?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border px-4 py-3 text-sm">
                  <span className="font-semibold text-cream">Total received</span>
                  <span className="text-xs text-muted-foreground">everyone, matches your statements</span>
                  <span className="ml-auto flex flex-wrap gap-x-4 tabular-nums text-good">
                    {r.received_total!.map((t) => (
                      <span key={t.currency ?? "none"}>{formatMoney(t.amount, t.currency)}</span>
                    ))}
                  </span>
                </div>
              )}
              <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
                Amounts are per currency and never converted. Google Play doesn't report prices, so Play sales show "—".
              </p>
            </Panel>
          )}

          {r.purchases && (
            <Panel title="What's being paid for" hint={`every purchase and gift · last ${days} days · store country is the store or card, not the person`}>
              {r.purchases.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No purchases or gifts in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="whitespace-nowrap text-left text-[11px] text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2">Product</th>
                        <th className="px-2 py-2">Paid through</th>
                        <th className="px-2 py-2">Store country</th>
                        <th className="px-2 py-2">Kind</th>
                        <th className="px-2 py-2 text-right">Sales</th>
                        <th className="px-2 py-2 text-right">Buyers</th>
                        <th className="px-4 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.purchases.map((g, i) => (
                        <tr key={i} className="border-t border-border">
                          <td className="px-4 py-1.5 text-cream/90">{PRODUCT_LABELS[g.product] ?? g.product}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{PROVIDER_LABELS[g.provider] ?? g.provider}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">
                            {g.store_country ? `${flag(g.store_country)} ${countryName(g.store_country)}` : "—"}
                          </td>
                          <td className={cn("px-2 py-1.5", g.source === "real" ? "text-good" : "text-muted-foreground")}>
                            {SOURCE_LABELS[g.source] ?? g.source}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{g.count}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{g.buyers}</td>
                          <td className="px-4 py-1.5 text-right tabular-nums">{formatMoney(g.amount, g.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          <Panel
            title="Permanent rooms nobody is paying for"
            hint="no end date and the host has no live subscription · nothing will ever close these"
            right={r.open_ended_unpaid_rooms.length > 0 ? <StatusChip tone="bad">{r.open_ended_unpaid_rooms.length}</StatusChip> : undefined}
          >
            {r.open_ended_unpaid_rooms.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">None. Every permanent room has an end date or a paying host.</p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead className="text-left text-[11px] text-muted-foreground">
                  <tr><th className="px-4 py-2">Code</th><th className="px-4 py-2">Host</th><th className="px-4 py-2">Created</th><th className="px-4 py-2">State</th></tr>
                </thead>
                <tbody>
                  {r.open_ended_unpaid_rooms.map((room) => (
                    <tr key={room.room_id} className="border-t border-border">
                      <td className="px-4 py-2 font-mono text-cream/90">{room.code}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{room.host_email ?? "—"}{room.team ? " · team" : ""}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{day(room.created_at)}</td>
                      <td className="px-4 py-2"><StatusChip>{room.state}</StatusChip></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </Panel>

          <ActivityFeed includeTeam={includeTeam} />

          <AdminTools />
        </>
      )}
    </div>
  );
}
