/**
 * Squad admin. The beta queue: who asked, where they are, how many, what
 * for. Pick a spread of groups (the country counts help), then let them in
 * (optionally with a 4-night pack that lands in their first room) or
 * decline. Below it, the squad rooms: find one and add nights for free.
 * Everything is audited server-side.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import {
  declineSquadBeta,
  getSquadLaunchMode,
  giftSquadNights,
  grantSquadBeta,
  listAdminSquadCards,
  listAdminSquadRooms,
  listSquadBetaApplications,
  setSquadLaunchMode,
  type AdminSquadCard,
  type AdminSquadRoom,
  type SquadBetaApplication,
  type SquadBetaDeclineReason,
  type SquadBetaGrantResult,
  type SquadLaunchMode,
} from "@/lib/admin";
import { SQUAD_GAMES } from "@/lib/squadGames";
import { AdminFilterTabs } from "@/components/admin/AdminTabs";
import { SkeletonList } from "@/components/skeletons/AppSkeletons";
import { PageHeader, StatTile, StatusChip } from "@/components/admin/AdminUI";
import { cn } from "@/lib/utils";

const LAUNCH_MODES: { id: SquadLaunchMode; label: string }[] = [
  { id: "beta", label: "Beta" },
  { id: "live", label: "Live" },
];

const PLAN_LABELS: Record<string, string> = {
  films: "Films",
  games: "Games",
  catch_up: "Catching up",
  trip: "Trip",
  other: "Other",
};

const DECLINE_REASONS: { id: SquadBetaDeclineReason; label: string }[] = [
  { id: "not_yet", label: "Not yet" },
  { id: "full", label: "Beta full" },
  { id: "other", label: "Other" },
];

type Filter = "pending" | "granted" | "declined" | "all";

/** The pack an admin can gift with access, or later to someone let in. */
const GIFT_PACK_NIGHTS = 4;
const GIFT_NIGHT_CHOICES = [1, 2, 4, 8];

/** Pure: what happened to a gift, for the toast. */
export function giftLine(name: string, r: SquadBetaGrantResult): string {
  if (!r.gift_nights) return `${name} is in`;
  const nights = `${r.gift_nights} night${r.gift_nights === 1 ? "" : "s"}`;
  return r.gift_room_id
    ? `${name} got ${nights}, added to their squad room`
    : `${name} got ${nights}. They land in their first squad room`;
}

/** Pure: "KE 3 · NG 2 · ?? 1", biggest first. */
export function countryLine(byCountry: Record<string, number>): string {
  return Object.entries(byCountry)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([c, n]) => `${c} ${n}`)
    .join(" · ");
}

function LaunchModeSwitch() {
  const qc = useQueryClient();
  const mode = useQuery({ queryKey: ["admin-squad-mode"], queryFn: getSquadLaunchMode });
  const setMode = useMutation({
    mutationFn: (next: SquadLaunchMode) => setSquadLaunchMode(next),
    onSuccess: (data) => {
      qc.setQueryData(["admin-squad-mode"], data);
      void qc.invalidateQueries({ queryKey: ["squad-beta"] });
      toast.success(data.mode === "live" ? "Squad is live. Anyone can open a room and buy nights." : "Squad is in beta. Checkout is off.");
    },
    onError: (e) => toast.error(e instanceof ApiError ? "Couldn't change Squad mode." : "Couldn't change Squad mode."),
  });
  const current = mode.data?.mode ?? "beta";

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium text-cream">Squad mode</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {current === "live"
            ? "Live. Anyone signed in can open a room and buy nights."
            : "Beta. Invite-only, no checkout. You add nights."}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <div
          className="inline-flex rounded-full border border-border bg-muted/40 p-1"
          role="group"
          aria-label="Squad mode"
        >
          {LAUNCH_MODES.map(({ id, label }) => {
            const on = current === id;
            return (
              <button
                key={id}
                type="button"
                disabled={mode.isLoading || setMode.isPending}
                aria-pressed={on}
                onClick={() => {
                  if (!on) setMode.mutate(id);
                }}
                className={cn(
                  "min-w-[5rem] rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50",
                  on
                    ? "bg-fill text-fill-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        {setMode.isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
      </div>
    </div>
  );
}

export default function AdminSquad() {
  const [filter, setFilter] = useState<Filter>("pending");
  const q = useQuery({
    queryKey: ["admin-squad-beta", filter],
    queryFn: () => listSquadBetaApplications(filter),
  });
  const counts = q.data?.counts;

  return (
    <div className="space-y-6">
      <PageHeader title="Squad beta">Requests for Squad, friend nights for 2 to 6 people. Oldest first.</PageHeader>

      <LaunchModeSwitch />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Waiting" value={counts?.pending ?? "—"} />
        <StatTile label="Let in" value={counts?.with_access ?? "—"} />
        <StatTile label="Declined" value={counts?.declined ?? "—"} />
        <div className="admin-tile">
          <p className="text-xs text-muted-foreground">Waiting by country</p>
          <p className="mt-2 text-sm text-cream">{counts ? countryLine(counts.pending_by_country) || "None" : "—"}</p>
        </div>
      </div>

      <AdminFilterTabs
        aria-label="Filter requests"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "pending", label: "Pending" },
          { value: "granted", label: "Granted" },
          { value: "declined", label: "Declined" },
          { value: "all", label: "All" },
        ]}
      />

      {q.isLoading && <SkeletonList rows={3} />}
      {q.data && q.data.items.length === 0 && (
        <p className="admin-panel px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing here.
        </p>
      )}
      <div className="space-y-3">
        {q.data?.items.map((app) => <RequestCard key={app.id} app={app} />)}
      </div>

      <SquadRooms />
      <SkippedCards />
    </div>
  );
}

/* ───────────────── Squad rooms: find one, add nights ───────────────── */

function SquadRooms() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const rooms = useQuery({
    queryKey: ["admin-squad-rooms", query],
    queryFn: () => listAdminSquadRooms(query),
  });

  return (
    <section className="space-y-3 pt-6" aria-labelledby="squad-rooms-h">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h2 id="squad-rooms-h" className="text-base font-semibold text-cream">Squad rooms</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Newest first. Add nights for free: they&rsquo;re sized to the room&rsquo;s seats and never expire.
          </p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search);
          }}
        >
          <input
            id="squad-room-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Code, room name, owner email"
            className="admin-input w-64 rounded-lg px-3 py-1.5 text-sm"
            aria-label="Search squad rooms"
          />
          <button type="submit" className="rounded-lg border border-border px-3 py-1.5 text-sm text-cream hover:bg-secondary">
            Search
          </button>
        </form>
      </div>
      {rooms.isLoading && <SkeletonList rows={3} />}
      {rooms.data && rooms.data.items.length === 0 && (
        <p className="admin-panel px-4 py-6 text-center text-sm text-muted-foreground">
          {query ? "No squad rooms match." : "No squad rooms yet."}
        </p>
      )}
      <div className="space-y-2">
        {rooms.data?.items.map((room) => <RoomRow key={room.id} room={room} />)}
      </div>
    </section>
  );
}

function RoomRow({ room }: { room: AdminSquadRoom }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [nights, setNights] = useState(GIFT_PACK_NIGHTS);
  const [note, setNote] = useState("");
  const gift = useMutation({
    mutationFn: () => giftSquadNights(room.id, { nights, note: note.trim() || undefined }),
    onSuccess: (r) => {
      toast.success(`Added ${nights} night${nights === 1 ? "" : "s"}. ${r.nights_left} left in ${room.name || room.code}`);
      setOpen(false);
      setNote("");
      void qc.invalidateQueries({ queryKey: ["admin-squad-rooms"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Couldn't add nights"),
  });

  return (
    <div className="admin-panel">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {room.name || "Unnamed squad"} <span className="font-mono text-xs text-muted-foreground">{room.code}</span>
            {room.night_on && (
              <span className="ml-2"><StatusChip tone="accent">night on</StatusChip></span>
            )}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {room.owner_name || room.owner_email} · {room.owner_email}
          </p>
        </div>
        <Mini label="Seats" value={room.seats} />
        <Mini label="Nights left" value={room.nights_left} />
        <Mini label="Played" value={room.nights_played} />
        <Mini label="Members" value={room.members} />
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="admin-btn admin-btn-primary"
          >
            Add nights
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
          <span className="text-xs text-muted-foreground">Nights</span>
          {GIFT_NIGHT_CHOICES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={nights === n}
              onClick={() => setNights(n)}
              className={cn(
                "rounded-full border px-3 py-0.5 text-sm tabular-nums",
                nights === n ? "border-primary/60 bg-primary/15 text-cream" : "border-border text-cream/80",
              )}
            >
              {n}
            </button>
          ))}
          <input
            id={`gift-note-${room.id}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Note for the audit log (optional)"
            className="admin-input min-w-[12rem] flex-1 rounded-lg px-3 py-1.5 text-sm"
            aria-label="Note"
          />
          <button
            type="button"
            disabled={gift.isPending}
            onClick={() => gift.mutate()}
            className="admin-btn admin-btn-primary"
          >
            {gift.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Add {nights} night{nights === 1 ? "" : "s"} free
          </button>
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted-foreground hover:text-cream">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-right">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function RequestCard({ app }: { app: SquadBetaApplication }) {
  const qc = useQueryClient();
  const [declineOpen, setDeclineOpen] = useState(false);
  const [reason, setReason] = useState<SquadBetaDeclineReason>("not_yet");
  const [withPack, setWithPack] = useState(false);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-squad-beta"] });
    void qc.invalidateQueries({ queryKey: ["admin-squad-rooms"] });
  };
  const name = app.display_name || app.email;
  const grant = useMutation({
    mutationFn: (gift: number) => grantSquadBeta({ user_id: app.user_id, gift_nights: gift }),
    onSuccess: (r) => { toast.success(giftLine(name, r)); refresh(); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Grant failed"),
  });
  const decline = useMutation({
    mutationFn: () => declineSquadBeta({ user_id: app.user_id, reason }),
    onSuccess: () => { toast.success("Declined"); setDeclineOpen(false); refresh(); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Decline failed"),
  });

  return (
    <div className="admin-panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <p className="font-semibold">{app.display_name || app.email}</p>
        {app.is_team && <StatusChip>team</StatusChip>}
        <span className="text-xs text-muted-foreground">{app.email}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          {new Date(app.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
          {app.status !== "pending" && ` · ${app.status}${app.decline_reason ? ` (${app.decline_reason.replace("_", " ")})` : ""}`}
        </span>
      </div>
      <div className="grid gap-3 px-4 py-4 sm:grid-cols-3">
        <Field label="Where" value={`${app.city}${app.country ? `, ${app.country}` : ""}`} />
        <Field label="How many" value={`${app.group_size} people`} />
        <Field label="For" value={app.plans.map((p) => PLAN_LABELS[p] ?? p).join(", ")} />
        {app.note && (
          <div className="sm:col-span-3">
            <p className="text-[11px] text-muted-foreground">Note</p>
            <p className="mt-1 text-cream">&ldquo;{app.note}&rdquo;</p>
          </div>
        )}
      </div>
      {app.status === "pending" && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3">
          <button
            type="button"
            disabled={grant.isPending}
            onClick={() => grant.mutate(withPack ? GIFT_PACK_NIGHTS : 0)}
            className="admin-btn admin-btn-primary"
          >
            {grant.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Let them in
          </button>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-cream/90">
            <input
              id={`gift-pack-${app.id}`}
              type="checkbox"
              checked={withPack}
              onChange={(e) => setWithPack(e.target.checked)}
              className="h-4 w-4 accent-[hsl(var(--primary))]"
            />
            Include a {GIFT_PACK_NIGHTS}-night pack
          </label>
          {!declineOpen ? (
            <button type="button" onClick={() => setDeclineOpen(true)} className="rounded-lg border border-bad/40 bg-bad/[0.06] px-4 py-2 text-sm text-bad hover:bg-bad/10">
              Decline
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {DECLINE_REASONS.map((r) => (
                <button key={r.id} type="button" onClick={() => setReason(r.id)} className={cn("rounded-full border px-2.5 py-0.5 text-xs", reason === r.id ? "border-bad/60 bg-bad/15 text-bad" : "border-border bg-card text-cream/80")}>
                  {r.label}
                </button>
              ))}
              <button type="button" disabled={decline.isPending} onClick={() => decline.mutate()} className="rounded-lg bg-destructive px-3 py-1.5 text-xs font-semibold text-white hover:bg-destructive/90 disabled:opacity-40">
                Confirm decline
              </button>
              <button type="button" onClick={() => setDeclineOpen(false)} className="text-xs text-muted-foreground hover:text-cream">
                Cancel
              </button>
            </div>
          )}
          <span className="text-xs text-muted-foreground">They only ever see &ldquo;not this round&rdquo;.</span>
        </div>
      )}
      {app.status === "granted" && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3">
          <button
            type="button"
            disabled={grant.isPending}
            onClick={() => grant.mutate(GIFT_PACK_NIGHTS)}
            className="inline-flex items-center gap-2 rounded-lg border border-primary/40 px-3 py-1.5 text-sm text-cream hover:bg-primary/10 disabled:opacity-40"
          >
            {grant.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Gift a {GIFT_PACK_NIGHTS}-night pack
          </button>
          <span className="text-xs text-muted-foreground">
            Goes to their newest squad room, or their first one when they open it.
          </span>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-cream">{value}</p>
    </div>
  );
}

const GAME_LABELS: Record<string, string> = Object.fromEntries(
  Object.values(SQUAD_GAMES).map((g) => [g.id, g.label]),
);

/** Pure: "40%" of the times a card was dealt that someone skipped it. */
export function skipRate(card: Pick<AdminSquadCard, "dealt" | "skipped">): string {
  return card.dealt ? `${Math.round((100 * card.skipped) / card.dealt)}%` : "0%";
}

/* ───────────────── Cards the beta skips ───────────────── */

function SkippedCards() {
  const cards = useQuery({ queryKey: ["admin-squad-cards"], queryFn: listAdminSquadCards });
  const items = cards.data?.items ?? [];
  const skipped = items.filter((c) => c.skipped > 0);
  return (
    <section className="space-y-3 pt-6" aria-labelledby="squad-cards-h">
      <div>
        <h2 id="squad-cards-h" className="text-base font-semibold text-cream">Cards the beta skips</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Squads can skip a card before anyone plays it. The most skipped are the ones to cut.
          {items.length > 0 && ` ${items.length} cards dealt so far, ${skipped.length} skipped at least once.`}
        </p>
      </div>
      {cards.isLoading && <SkeletonList rows={4} />}
      {cards.data && skipped.length === 0 && (
        <p className="admin-panel px-4 py-6 text-center text-sm text-muted-foreground">
          No skips yet.
        </p>
      )}
      {skipped.length > 0 && (
        <div className="admin-panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-card text-left text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Card</th>
                <th className="px-3 py-2 font-medium">Game</th>
                <th className="px-3 py-2 text-right font-medium">Skipped</th>
                <th className="px-3 py-2 text-right font-medium">Dealt</th>
                <th className="px-3 py-2 text-right font-medium">Rate</th>
              </tr>
            </thead>
            <tbody>
              {skipped.slice(0, 50).map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <td className="max-w-[28rem] px-3 py-2">
                    <span className="block text-cream">{c.text}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {c.id} · {c.deck}
                      {c.region !== "all" && ` · ${c.region.toUpperCase()}`}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{GAME_LABELS[c.game] ?? c.game}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{c.skipped}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{c.dealt}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{skipRate(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
