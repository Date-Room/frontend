/**
 * Growth answers "are people staying?": who got from sign-up to a real
 * date and back again, what rooms opened and how they were paid for, and
 * which permanent rooms nobody is paying for. Read from the analytics log,
 * which outlives room purges; team and test accounts are left out (friends
 * the founders invite are real users, and rooms they share with a founder
 * count).
 */
import { useState } from "react";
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

/** Pure: "KES 1,200" / "USD 4.99" / "—". */
export function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount == null || !currency) return "—";
  const decimals = Number.isInteger(amount) ? 0 : 2;
  return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: 2 })}`;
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

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-card/40 neon-tile px-4 py-3.5">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground/70">{label}</p>
      <p className="text-[26px] font-semibold leading-tight tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Section({ title, hint, children, right }: { title: string; hint?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-white/[0.08] bg-card/40">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] px-4 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <span className="text-xs text-muted-foreground/70">{hint}</span>}
        {right && <div className="ml-auto">{right}</div>}
      </div>
      {children}
    </section>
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
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-muted-foreground/70 hover:text-cream">
        {open ? "Hide admin tools" : "Admin tools"}
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-white/[0.08] bg-card/40 px-4 py-3">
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
    <Section
      title="Activity"
      hint={total == null ? "newest first" : `newest first · ${items.length} of ${total}`}
      right={
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="One person's email…"
          aria-label="Filter activity by email"
          className="w-48 rounded-lg border border-white/[0.14] bg-card px-2.5 py-1.5 text-xs text-cream/90"
        />
      }
    >
      <div className="flex flex-wrap gap-1.5 border-b border-white/[0.06] px-4 py-2">
        {FEED_GROUPS.map((g) => (
          <button
            key={g.label}
            type="button"
            onClick={() => setGroup(g.id)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs",
              group === g.id ? "bg-white/[0.12] text-cream" : "text-muted-foreground hover:bg-white/[0.05]",
            )}
          >
            {g.label}
          </button>
        ))}
      </div>
      {q.isError && items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground/70">
          {q.error instanceof ApiError && q.error.status === 404
            ? "The full activity list arrives with the next server update."
            : "Couldn't load activity just now."}
        </p>
      ) : items.length === 0 ? (
        q.isLoading ? <SkeletonList rows={4} className="border-0" /> : <p className="px-4 py-6 text-sm text-muted-foreground/70">Nothing here yet.</p>
      ) : (
        <ul>
          {items.map((e, i) => (
            <li key={`${e.at}-${e.kind}-${i}`} className="flex flex-wrap items-baseline gap-x-3 border-t border-white/[0.06] px-4 py-2 text-sm first:border-t-0">
              <span className="w-28 shrink-0 text-xs tabular-nums text-muted-foreground/70">{when(e.at)}</span>
              <span className="text-cream/90">{eventLine(e.kind, e.props)}</span>
              <span className="ml-auto text-xs text-muted-foreground/70">{e.user_email ?? "guest"}{e.backfilled ? " · rebuilt" : ""}</span>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="border-t border-white/[0.06] px-4 py-2 text-center">
          <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline disabled:opacity-40">
            {q.isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Load older
          </button>
        </div>
      )}
    </Section>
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
        <button type="button" disabled={run.isPending} onClick={() => run.mutate(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-card px-3 py-1.5 text-cream/90 hover:bg-white/[0.08] disabled:opacity-40">
          {run.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Rebuild history
        </button>
      )}
    </div>
  );
}

const SELECT = "rounded-lg border border-white/[0.14] bg-card px-2.5 py-1.5 text-xs text-cream/90";

export default function AdminGrowth() {
  const [days, setDays] = useState<7 | 30 | 90 | 365>(30);
  const [includeTeam, setIncludeTeam] = useState(false);
  const [country, setCountry] = useState<string | null>(null);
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
  const daily = r?.daily ?? [];
  const active = daily.map((d) => d.active_users);
  const avgActive = active.length ? Math.round(active.reduce((a, b) => a + b, 0) / active.length) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-cream">Growth</h2>
          <p className="mt-1 text-sm text-muted-foreground/70">
            Are people staying · {filterSummary({ country, platform, channel, kind })}last {days === 365 ? "year" : `${days} days`}
            {r && (r.tracking_since ? ` · exact since ${day(r.tracking_since)}` : " · tracking starts with the next room")}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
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
            <input type="checkbox" checked={includeTeam} onChange={(e) => setIncludeTeam(e.target.checked)} />
            Include team
          </label>
        </div>
        <div className="inline-flex overflow-hidden rounded-lg border border-white/[0.14]">
          {([7, 30, 90, 365] as const).map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={cn("px-3 py-1.5 text-xs", days === d ? "bg-white/[0.12] text-cream" : "text-muted-foreground hover:bg-white/[0.05]")}>{d === 365 ? "1y" : `${d}d`}</button>
          ))}
        </div>
      </div>

      {q.isError && !r && (() => {
        const problem = loadProblem(q.error);
        return (
          <div className="rounded-xl border border-white/[0.08] bg-card/40 px-6 py-10 text-center">
            <p className="text-base font-semibold text-cream">{problem.title}</p>
            <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{problem.body}</p>
            {problem.retry && (
              <button type="button" onClick={() => void q.refetch()} disabled={q.isFetching} className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-card px-3 py-1.5 text-xs text-cream/90 hover:bg-white/[0.08] disabled:opacity-40">
                {q.isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Try again
              </button>
            )}
          </div>
        );
      })()}
      {!r && !q.isError && <AdminPageSkeleton stats={4} rows={4} />}

      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Dates" value={String(sum(daily, "dates"))} sub="both people on the call" />
            <Tile label="Rooms opened" value={String(sum(daily, "opened"))} sub={`${sum(daily, "opened_paid")} paid · ${sum(daily, "opened_free")} free`} />
            <Tile label="Visits per day" value={String(avgActive)} sub={`signed in · ${active[active.length - 1] ?? 0} today`} />
            <Tile label="Typical call" value={formatDuration(r.median_call_seconds)} sub="median, ended rooms" />
          </div>

          <Section
            title="Where people are"
            hint="sign-ups by location, and how many from each stay · click a country to filter"
            right={country ? <button type="button" onClick={() => setCountry(null)} className="text-xs text-primary hover:underline">Show all</button> : undefined}
          >
            {r.countries ? (
              <CountryBars rows={r.countries} selected={country} onSelect={setCountry} />
            ) : (
              <p className="px-4 py-6 text-sm text-muted-foreground/70">
                The country breakdown arrives with the next server update.
              </p>
            )}
            {r.countries && (
              <p className="border-t border-white/[0.06] px-4 py-2 text-[11px] text-muted-foreground/70">
                Location is where they signed up from, else where they last visited from, else their profile country. IP geolocation by{" "}
                <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="underline hover:text-cream/80">DB-IP</a>.
              </p>
            )}
          </Section>

          {(r.channels || r.platforms) && (
            <div className="grid gap-4 2xl:grid-cols-2">
              {r.channels && (
                <Section title="How they found us" hint="the link they signed up through · click to filter">
                  <BreakdownBars
                    rows={r.channels.map(({ channel: key, ...rest }) => ({ key, ...rest }))}
                    header="Channel"
                    label={channelLabel}
                    selected={channel}
                    onSelect={setChannel}
                  />
                </Section>
              )}
              {r.platforms && (
                <Section title="Where they use it" hint="someone on web and iPhone counts in both · click to filter">
                  <BreakdownBars
                    rows={r.platforms.map(({ platform: key, ...rest }) => ({ key, ...rest }))}
                    header="Platform"
                    label={(k) => PLATFORM_LABELS[k] ?? k}
                    selected={platform}
                    onSelect={setPlatform}
                    empty="No sign-ins recorded yet."
                  />
                </Section>
              )}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Section title="From sign-up to staying" hint="all time · each step counts only people who made the one before · right column is % of that step">
              <div className="space-y-3 px-4 py-4">
                {funnelRows(r.funnel).map((s, i) => (
                  <div key={s.step}>
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="min-w-0 text-cream/90">{s.label}</span>
                      <span className="ml-auto tabular-nums font-semibold">{s.users}</span>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground/70" title="of the step before">
                        {i === 0 ? "" : `${s.ofPrev}%`}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full bg-primary/70" style={{ width: `${s.ofTop}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              {usageLines(r.usage).length > 0 && (
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-white/[0.06] px-4 py-3 text-xs">
                  {usageLines(r.usage).map((l) => (
                    <div key={l.label} className="contents">
                      <dt className="text-muted-foreground">{l.label}</dt>
                      <dd className="text-right tabular-nums text-cream/90">{l.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Section>

            <Section title="Do sign-ups come back and use it?" hint="% of each week's sign-ups who opened or joined a room N weeks later">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground/70">
                    <tr>
                      <th className="px-4 py-2">Week of</th>
                      <th className="px-2 py-2 text-right">Joined</th>
                      {[1, 2, 3, 4].map((n) => <th key={n} className="px-2 py-2 text-right">Wk {n}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {r.cohorts.map((c) => (
                      <tr key={c.week_of} className="border-t border-white/[0.06]">
                        <td className="px-4 py-1.5 text-muted-foreground">{day(c.week_of)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{c.signed_up}</td>
                        {c.active_pct.map((pct, i) => (
                          <td key={i} className="px-2 py-1.5 text-right tabular-nums">
                            {pct == null ? (
                              <span className="text-muted-foreground/40">·</span>
                            ) : (
                              <span className="rounded px-1.5 py-0.5" style={{ background: `hsl(var(--primary) / ${Math.min(0.08 + pct / 100, 0.9)})` }}>{pct}%</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Dates per day" hint="both people on the call">
              <div className="px-4 pb-2 pt-3"><RevenueChart points={daily.map((d) => ({ day: d.day, value: d.dates }))} height={160} /></div>
            </Section>
            <Section title="People visiting per day" hint="signed in, whether or not they used a room (an open tab counts)">
              <div className="px-4 pb-2 pt-3"><RevenueChart points={daily.map((d) => ({ day: d.day, value: d.active_users }))} height={160} /></div>
            </Section>
          </div>

          {r.room_types && (
            <Section title="Most-used rooms" hint={`rooms opened in the period, and what happened in them · last ${days} days`}>
              {r.room_types.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground/70">No rooms opened in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="whitespace-nowrap text-left text-[11px] uppercase tracking-wider text-muted-foreground/70">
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
                        <tr key={t.package} className="border-t border-white/[0.06]">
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
            </Section>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Section title="Rooms opened" hint={`by type and how they were paid for · last ${days} days`}>
              {r.rooms_by_package.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground/70">No rooms opened in this period.</p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground/70">
                    <tr><th className="px-4 py-2">Room</th><th className="px-4 py-2">Paid for by</th><th className="px-4 py-2 text-right">Rooms</th></tr>
                  </thead>
                  <tbody>
                    {r.rooms_by_package.map((row) => (
                      <tr key={`${row.package}-${row.paid_via}`} className="border-t border-white/[0.06]">
                        <td className="px-4 py-2 text-cream/90">{PACKAGE_LABELS[row.package] ?? row.package}</td>
                        <td className={cn("px-4 py-2", isRealMoney(row.paid_via) ? "text-emerald-300" : "text-muted-foreground")}>{paidViaLabel(row.paid_via)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{row.rooms}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </Section>
            <Section title="Made permanent, renewed, closed" hint={`last ${days} days`}>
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
                          <dt className="pl-3 text-xs text-muted-foreground/70">{paidViaLabel(k)}</dt>
                          <dd className="text-right text-xs tabular-nums text-muted-foreground/70">{v}</dd>
                        </div>
                      ))}
                    </div>
                  );
                })}
                <dt className="text-muted-foreground">Closed</dt>
                <dd className="text-right tabular-nums">{Object.values(r.closed_reasons).reduce((a, b) => a + b, 0)}</dd>
                {Object.entries(r.closed_reasons).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="pl-3 text-xs text-muted-foreground/70">{CLOSED_LABELS[k] ?? k}</dt>
                    <dd className="text-right text-xs tabular-nums text-muted-foreground/70">{v}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          </div>

          {r.revenue && (
            <Section title="Revenue by product" hint={`real money only, gifts and store tests left out · last ${days} days`}>
              {r.revenue.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground/70">No real-money sales in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead className="whitespace-nowrap text-left text-[11px] uppercase tracking-wider text-muted-foreground/70">
                      <tr>
                        <th className="px-4 py-2">Product</th>
                        <th className="px-2 py-2 text-right">Sales</th>
                        <th className="px-2 py-2 text-right">Buyers</th>
                        <th className="px-4 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.revenue.map((v) => (
                        <tr key={`${v.product}-${v.currency}`} className="border-t border-white/[0.06]">
                          <td className="px-4 py-1.5 text-cream/90">{PRODUCT_LABELS[v.product] ?? v.product}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{v.sales}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{v.buyers}</td>
                          <td className="px-4 py-1.5 text-right tabular-nums text-emerald-300">{formatMoney(v.amount, v.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(r.team_revenue?.length ?? 0) > 0 && (
                <div className="border-t border-white/[0.06] px-4 py-3">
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
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-white/[0.06] px-4 py-3 text-sm">
                  <span className="font-semibold text-cream">Total received</span>
                  <span className="text-xs text-muted-foreground">everyone, matches your statements</span>
                  <span className="ml-auto flex flex-wrap gap-x-4 tabular-nums text-emerald-300">
                    {r.received_total!.map((t) => (
                      <span key={t.currency ?? "none"}>{formatMoney(t.amount, t.currency)}</span>
                    ))}
                  </span>
                </div>
              )}
              <p className="border-t border-white/[0.06] px-4 py-2 text-[11px] text-muted-foreground/70">
                Amounts are per currency and never converted. Google Play doesn't report prices, so Play sales show "—".
              </p>
            </Section>
          )}

          {r.purchases && (
            <Section title="What's being paid for" hint={`every purchase and gift · last ${days} days · store country is the store or card, not the person`}>
              {r.purchases.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground/70">No purchases or gifts in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="whitespace-nowrap text-left text-[11px] uppercase tracking-wider text-muted-foreground/70">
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
                        <tr key={i} className="border-t border-white/[0.06]">
                          <td className="px-4 py-1.5 text-cream/90">{PRODUCT_LABELS[g.product] ?? g.product}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{PROVIDER_LABELS[g.provider] ?? g.provider}</td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">
                            {g.store_country ? `${flag(g.store_country)} ${countryName(g.store_country)}` : "—"}
                          </td>
                          <td className={cn("px-2 py-1.5", g.source === "real" ? "text-emerald-300" : "text-muted-foreground")}>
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
            </Section>
          )}

          <Section
            title="Permanent rooms nobody is paying for"
            hint="no end date and the host has no live subscription · nothing will ever close these"
            right={r.open_ended_unpaid_rooms.length > 0 ? <span className="rounded-full bg-rose-500/15 px-2 text-[11px] font-semibold text-rose-300">{r.open_ended_unpaid_rooms.length}</span> : undefined}
          >
            {r.open_ended_unpaid_rooms.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground/70">None. Every permanent room has an end date or a paying host.</p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground/70">
                  <tr><th className="px-4 py-2">Code</th><th className="px-4 py-2">Host</th><th className="px-4 py-2">Created</th><th className="px-4 py-2">State</th></tr>
                </thead>
                <tbody>
                  {r.open_ended_unpaid_rooms.map((room) => (
                    <tr key={room.room_id} className="border-t border-white/[0.06]">
                      <td className="px-4 py-2 font-mono text-cream/90">{room.code}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{room.host_email ?? "—"}{room.team ? " · team" : ""}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{day(room.created_at)}</td>
                      <td className="px-4 py-2"><span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] uppercase">{room.state}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </Section>

          <ActivityFeed includeTeam={includeTeam} />

          <AdminTools />
        </>
      )}
    </div>
  );
}
