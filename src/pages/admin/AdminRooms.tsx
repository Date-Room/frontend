import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAdminStatsDeltas, listAdminRooms, type AdminRoomRow } from "@/lib/admin";
import { useCursorPages } from "@/hooks/useCursorPages";
import { Pager } from "@/components/admin/Pager";
import { SkeletonTableRows } from "@/components/skeletons/AppSkeletons";
import { PageHeader, StatTile, StatusChip, TableScroll, type Tone } from "@/components/admin/AdminUI";

const STATE_TONE: Record<string, Tone> = {
  live: "accent",
  active: "good",
  waiting: "neutral",
  grace: "warn",
  ended: "neutral",
};

export default function AdminRooms() {
  const [state, setState] = useState<string>("");
  const [persistence, setPersistence] = useState<string>("");
  const stats = useQuery({ queryKey: ["admin-stats-deltas", 30], queryFn: () => getAdminStatsDeltas(30), staleTime: 60_000 });
  const pages = useCursorPages<AdminRoomRow>({
    queryKey: ["admin-rooms", state, persistence],
    fetchPage: (cursor, limit) => listAdminRooms({ state: state || undefined, persistence: persistence || undefined, cursor, limit }),
    perPage: 25,
  });
  const n = stats.data?.now;

  return (
    <div className="space-y-6">
      <PageHeader title="Rooms">Every date and permanent room, newest first.</PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Live now" value={n?.live_rooms ?? "—"} />
        <StatTile label="Dates live" value={n?.live_dates ?? "—"} />
        <StatTile label="Permanent live" value={n?.live_persistent ?? "—"} />
        <StatTile label="Opened, 30 days" value={stats.data?.current.rooms_opened ?? "—"} />
      </div>

      <div className="flex flex-wrap gap-2">
        <select aria-label="Room state" value={state} onChange={(e) => setState(e.target.value)} className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
          <option value="">All states</option>
          <option value="live">Live</option>
          <option value="active">Active</option>
          <option value="waiting">Waiting</option>
          <option value="grace">Grace</option>
          <option value="ended">Ended</option>
        </select>
        <select aria-label="Kind of room" value={persistence} onChange={(e) => setPersistence(e.target.value)} className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
          <option value="">Dates and permanent</option>
          <option value="session">Dates only</option>
          <option value="persistent">Permanent only</option>
        </select>
      </div>

      <div className="admin-panel overflow-hidden">
        <TableScroll><table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Host</th>
              <th className="px-4 py-3">Package</th>
              <th className="px-4 py-3">People</th>
              <th className="px-4 py-3">State</th>
              <th className="px-4 py-3">Opened</th>
            </tr>
          </thead>
          <tbody>
            {pages.isLoading && <SkeletonTableRows rows={8} cols={6} />}
            {pages.items.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="px-4 py-3 font-mono text-cream/90">{r.code}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{r.host_email ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {r.package.replace(/_/g, " ")}
                  {r.persistence === "persistent" && <span className="ml-1 text-primary">· permanent</span>}
                </td>
                <td className="px-4 py-3 tabular-nums text-muted-foreground">{r.participant_count}/{r.max_participants}</td>
                <td className="px-4 py-3"><StatusChip tone={STATE_TONE[r.state]}>{r.state}</StatusChip></td>
                <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">{new Date(r.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</td>
              </tr>
            ))}
            {!pages.isLoading && pages.items.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No rooms match.</td></tr>
            )}
          </tbody>
        </table></TableScroll>
        <Pager from={pages.from} to={pages.to} total={pages.total} perPage={pages.perPage} onPerPage={pages.setPerPage} hasPrev={pages.hasPrev} hasNext={pages.hasNext} onPrev={pages.prev} onNext={pages.next} noun="rooms" busy={pages.isFetching} />
      </div>
    </div>
  );
}
