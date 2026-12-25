/**
 * The dashboard answers what changed and where people are. Every tile
 * carries its prior-period value; one chart, one series.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { getAdminStatsDeltas, getAdminTimeseries, listAdminRooms } from "@/lib/admin";
import { SkeletonBlock } from "@/components/skeletons/AppSkeletons";
import { RevenueChart } from "@/components/admin/RevenueChart";
import { HeadlineTile, PageHeader, Panel, PeriodSwitch, StatTile, StatusChip, TableScroll } from "@/components/admin/AdminUI";
import { WorldPanel } from "@/components/admin/world/WorldPanel";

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
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const stats = useQuery({ queryKey: ["admin-stats-deltas", days], queryFn: () => getAdminStatsDeltas(days), refetchInterval: 60_000 });
  const series = useQuery({ queryKey: ["admin-timeseries", days], queryFn: () => getAdminTimeseries(days), staleTime: 60_000 });
  const rooms = useQuery({ queryKey: ["admin-rooms-live"], queryFn: () => listAdminRooms({ limit: 6 }), refetchInterval: 30_000 });

  const c = stats.data?.current ?? {};
  const p = stats.data?.prior ?? {};
  const n = stats.data?.now;
  const src = stats.data?.signups_by_source ?? {};
  const srcLine = Object.entries(src).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join(" · ");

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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatTile label="Settled revenue" value={KES((c.revenue_kes as number) ?? 0)} sub={`${c.mpesa_completed ?? 0} M-Pesa payments`} trend={trend(c.revenue_kes as number, p.revenue_kes as number)} />
        <StatTile label="Live rooms" value={String(n?.live_rooms ?? 0)} sub={`${n?.live_dates ?? 0} dates · ${n?.live_persistent ?? 0} permanent`} />
        <StatTile label="M-Pesa success" value={c.mpesa_success_pct == null ? "—" : `${c.mpesa_success_pct}%`} sub={`${c.mpesa_attempts ?? 0} attempts`} trend={trend(c.mpesa_success_pct as number, p.mpesa_success_pct as number, "pts")} />
        <StatTile label="Rooms opened" value={String((c.rooms_opened as number) ?? 0)} sub={`in the last ${days} days`} trend={trend(c.rooms_opened as number, p.rooms_opened as number)} />
        <StatTile label="Codes redeemed" value={String((c.promo_redemptions as number) ?? 0)} sub={`in the last ${days} days`} />
        <StatTile label="Active subscriptions" value={String(n?.active_subscriptions ?? 0)} sub="Right now" />
      </div>

      <WorldPanel />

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
