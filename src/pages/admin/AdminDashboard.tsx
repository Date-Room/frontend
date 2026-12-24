/**
 * The dashboard answers three questions: what changed, where people are,
 * and what needs me. Every tile carries its prior-period value; the Needs
 * action list is real checks with a link, and a button only where a route
 * exists; one chart, one series.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  getAdminNeedsAction,
  getAdminStatsDeltas,
  getAdminTimeseries,
  listAdminRooms,
  postBetaEndSessions,
  type AdminNeedsActionRow,
} from "@/lib/admin";
import { SkeletonBlock } from "@/components/skeletons/AppSkeletons";
import { ApiError } from "@/lib/api";
import { RevenueChart } from "@/components/admin/RevenueChart";
import { HeadlineTile, PageHeader, Panel, PeriodSwitch, StatTile, StatusChip, TableScroll } from "@/components/admin/AdminUI";
import { WorldPanel } from "@/components/admin/world/WorldPanel";
import { cn } from "@/lib/utils";

/** Pure: "+12%" / "−2 pts" / "flat" and its tone. */
export function trend(current: number | null | undefined, prior: number | null | undefined, mode: "pct" | "pts" | "abs" = "pct"): { text: string; tone: "up" | "down" | "flat" } {
  if (current == null || prior == null) return { text: "", tone: "flat" };
  if (mode === "pct") {
    if (prior === 0) return current === 0 ? { text: "flat", tone: "flat" } : { text: "new", tone: "up" };
    const d = Math.round((100 * (current - prior)) / prior);
    if (d === 0) return { text: "flat", tone: "flat" };
    return { text: `${d > 0 ? "+" : "−"}${Math.abs(d)}%`, tone: d > 0 ? "up" : "down" };
  }
  const d = current - prior;
  if (d === 0) return { text: "flat", tone: "flat" };
  return { text: `${d > 0 ? "+" : "−"}${Math.abs(d)}${mode === "pts" ? " pts" : ""}`, tone: d > 0 ? "up" : "down" };
}

const KES = (n: number) => (n >= 1_000_000 ? `KES ${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `KES ${Math.round(n / 1000)}k` : `KES ${n}`);

export default function AdminDashboard() {
  const qc = useQueryClient();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const stats = useQuery({ queryKey: ["admin-stats-deltas", days], queryFn: () => getAdminStatsDeltas(days), refetchInterval: 60_000 });
  const needs = useQuery({ queryKey: ["admin-needs-action"], queryFn: getAdminNeedsAction, refetchInterval: 30_000 });
  const series = useQuery({ queryKey: ["admin-timeseries", days], queryFn: () => getAdminTimeseries(days), staleTime: 60_000 });
  const rooms = useQuery({ queryKey: ["admin-rooms-live"], queryFn: () => listAdminRooms({ limit: 6 }), refetchInterval: 30_000 });
  const end = useMutation({
    mutationFn: (r: string[]) => postBetaEndSessions(r),
    onSuccess: (r) => { toast.success(`Closed ${r.ended}`); void qc.invalidateQueries({ queryKey: ["admin-needs-action"] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not close"),
  });

  const c = stats.data?.current ?? {};
  const p = stats.data?.prior ?? {};
  const n = stats.data?.now;
  const src = stats.data?.signups_by_source ?? {};
  const srcLine = Object.entries(src).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join(" · ");

  const items = needs.data?.items ?? [];
  const also: [string, number, string?][] = [
    ["Rooms opened", (c.rooms_opened as number) ?? 0, trend(c.rooms_opened as number, p.rooms_opened as number).text],
    ["Codes redeemed", (c.promo_redemptions as number) ?? 0],
    ["Active subscriptions", n?.active_subscriptions ?? 0],
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" actions={<PeriodSwitch value={days} options={[7, 30, 90] as const} onChange={setDays} />}>
        The last {days} days, against the {days} before.
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2">
        <HeadlineTile label="Users" value={(n?.total_users ?? 0).toLocaleString("en")} sub="Everyone with an account, team included">
          <Link to="/admin/growth" className="text-sm font-medium text-primary hover:underline">See growth</Link>
        </HeadlineTile>
        <HeadlineTile label="New users" tone="good" value={`+${((c.new_users as number) ?? 0).toLocaleString("en")}`} trend={trend(c.new_users as number, p.new_users as number)} sub={`against the ${days} days before`}>
          <p className="text-xs text-muted-foreground">{srcLine || "No sign-ups yet"}</p>
        </HeadlineTile>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Settled revenue" value={KES((c.revenue_kes as number) ?? 0)} sub={`${c.mpesa_completed ?? 0} M-Pesa payments`} trend={trend(c.revenue_kes as number, p.revenue_kes as number)} />
        <StatTile label="Live rooms" value={String(n?.live_rooms ?? 0)} sub={`${n?.live_dates ?? 0} dates · ${n?.live_persistent ?? 0} permanent`} />
        <StatTile label="M-Pesa success" value={c.mpesa_success_pct == null ? "—" : `${c.mpesa_success_pct}%`} sub={`${c.mpesa_attempts ?? 0} attempts`} trend={trend(c.mpesa_success_pct as number, p.mpesa_success_pct as number, "pts")} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <WorldPanel />
        <Panel
          title="Needs action"
          right={items.length > 0 ? <StatusChip tone="bad">{items.length}</StatusChip> : undefined}
          className="flex flex-col"
        >
          {needs.isLoading && <SkeletonBlock height={120} className="p-4" />}
          {needs.isError && !needs.data && <p className="px-4 py-6 text-sm text-muted-foreground">Couldn't check just now. It tries again by itself.</p>}
          {needs.data && items.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">Nothing needs you right now.</p>}
          <ul className="flex-1">
            {items.map((row: AdminNeedsActionRow) => (
              <li key={row.id} className="flex items-center gap-3 border-b border-border px-4 py-3">
                <span title={row.severity === "alert" ? "Urgent" : "Worth a look"} className={cn("h-2 w-2 shrink-0 rounded-full", row.severity === "alert" ? "bg-bad" : "bg-warn")} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-cream">{row.title}</p>
                  <p className="text-xs text-muted-foreground">{row.detail}</p>
                </div>
                {row.action === "end_sessions" ? (
                  <button type="button" disabled={end.isPending} onClick={() => end.mutate(row.rooms)} className="admin-btn">
                    {end.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Close
                  </button>
                ) : row.href ? (
                  <Link to={row.href} aria-label={`Open: ${row.title}`} className="admin-btn">Open</Link>
                ) : null}
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-4 py-4 text-sm">
            {also.map(([label, value, change]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium tabular-nums text-cream">
                  {change && <span className="mr-2 text-xs font-normal text-muted-foreground">{change}</span>}
                  {value.toLocaleString("en")}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      <Panel title="Settled revenue" hint="M-Pesa, KES per day">
        <div className="px-4 pb-3 pt-3">
          {series.data ? (
            <RevenueChart points={series.data.points.map((pt) => ({ day: pt.day, value: pt.revenue_kes }))} height={220} />
          ) : (
            <SkeletonBlock height={220} className="py-2" />
          )}
        </div>
      </Panel>

      <Panel title="Newest rooms" right={<Link to="/admin/rooms" className="text-xs font-medium text-primary hover:underline">All rooms</Link>}>
        <TableScroll>
          <table className="w-full min-w-[600px] text-sm">
            <thead className="text-left text-muted-foreground">
              <tr><th className="px-4 py-2">Code</th><th className="px-4 py-2">Host</th><th className="px-4 py-2">Package</th><th className="px-4 py-2 text-right">People</th><th className="px-4 py-2">State</th></tr>
            </thead>
            <tbody>
              {(rooms.data?.items ?? []).map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-4 py-2.5 font-mono text-cream">{r.code}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.host_email ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.package.replace(/_/g, " ")}{r.persistence === "persistent" ? " · permanent" : ""}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{r.participant_count}/{r.max_participants}</td>
                  <td className="px-4 py-2.5"><StatusChip tone={r.state === "live" ? "accent" : "neutral"}>{r.state}</StatusChip></td>
                </tr>
              ))}
              {rooms.data && rooms.data.items.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-muted-foreground">No rooms yet.</td></tr>
              )}
            </tbody>
          </table>
        </TableScroll>
      </Panel>
    </div>
  );
}
