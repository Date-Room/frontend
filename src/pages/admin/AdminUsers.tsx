import { PurchaseHistory } from "@/components/billing/PurchaseHistory";
import { getUserPurchaseHistory } from "@/lib/purchases";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCursorPages } from "@/hooks/useCursorPages";
import { Pager } from "@/components/admin/Pager";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  COACH_BETA_MAX_GRANT,
  getAdminUser,
  grantCoachBeta,
  grantProtect,
  grantSquadBeta,
  grantUserProduct,
  listAdminUsers,
  PROTECT_MAX_GRANT,
  revokeUserSubscription,
  setUserAdmin,
  setUserTeam,
  type AdminUserRow,
} from "@/lib/admin";
import { countryName, flag } from "@/components/admin/CountryBars";
import { SkeletonTableRows } from "@/components/skeletons/AppSkeletons";
import { cn } from "@/lib/utils";

const GRANTS = [
  { id: "date_pack", label: "Date Pack" },
  { id: "long_pack", label: "Long Pack" },
  { id: "together", label: "Together +1" },
] as const;

export default function AdminUsers() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [selected, setSelected] = useState<AdminUserRow | null>(null);
  const [coachCalls, setCoachCalls] = useState(1);
  const [protectDates, setProtectDates] = useState(1);

  const pages = useCursorPages({
    queryKey: ["admin-users", search],
    fetchPage: (cursor, limit) => listAdminUsers({ search: search || undefined, cursor, limit }),
  });
  const users = pages.items;
  const isLoading = pages.isLoading;

  // Full inventory for the selected user — plans are additive, so we show
  // every owned plan/credit rather than a single "tier".
  const { data: detail } = useQuery({
    queryKey: ["admin-user", selected?.id],
    queryFn: () => getAdminUser(selected!.id),
    enabled: !!selected,
  });

  function refreshUser() {
    void qc.invalidateQueries({ queryKey: ["admin-users"] });
    void qc.invalidateQueries({ queryKey: ["admin-user", selected?.id] });
  }

  async function grant(product: string) {
    if (!selected) return;
    try {
      await grantUserProduct(selected.id, { product, note: "admin portal grant" });
      toast.success(`Granted ${product} to ${selected.email}`);
      refreshUser();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Grant failed");
    }
  }

  async function grantCoach() {
    if (!selected) return;
    try {
      const res = await grantCoachBeta({ user_id: selected.id, calls: coachCalls });
      toast.success(
        `Granted ${coachCalls} Coach call${coachCalls === 1 ? "" : "s"} to ${selected.email} (now ${res.calls_remaining})`,
      );
      refreshUser();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Grant failed");
    }
  }

  async function grantProtectDates() {
    if (!selected) return;
    try {
      const res = await grantProtect({ user_id: selected.id, dates: protectDates });
      toast.success(
        `Granted ${protectDates} Protect date${protectDates === 1 ? "" : "s"} to ${selected.email} (now ${res.credits_remaining})`,
      );
      refreshUser();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Grant failed");
    }
  }

  async function grantSquad(withGift: boolean) {
    if (!selected) return;
    try {
      const res = await grantSquadBeta({
        user_id: selected.id,
        gift_nights: withGift ? 4 : 0,
      });
      const nights = res.gift_nights
        ? `${res.gift_nights} night${res.gift_nights === 1 ? "" : "s"}`
        : null;
      if (nights && res.gift_room_id) {
        toast.success(`Squad beta for ${selected.email} — ${nights} added to their squad room`);
      } else if (nights) {
        toast.success(`Squad beta for ${selected.email} — ${nights} land in their first squad room`);
      } else {
        toast.success(`${selected.email} can open Squad rooms now`);
      }
      refreshUser();
      void qc.invalidateQueries({ queryKey: ["admin-squad-beta"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Grant failed");
    }
  }

  async function revoke() {
    if (!selected) return;
    try {
      await revokeUserSubscription(selected.id);
      toast.success("Subscription revoked");
      refreshUser();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Revoke failed");
    }
  }

  async function toggleTeam() {
    if (!selected) return;
    const next = !selected.is_team;
    try {
      await setUserTeam(selected.id, next);
      toast.success(next ? "Marked as team / test: left out of Growth" : "Counted as a real user again");
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      void qc.invalidateQueries({ queryKey: ["admin-analytics"] });
      void qc.invalidateQueries({ queryKey: ["admin-activity"] });
      setSelected({ ...selected, is_team: next });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  }

  async function toggleAdmin() {
    if (!selected) return;
    try {
      await setUserAdmin(selected.id, !selected.is_admin);
      toast.success(selected.is_admin ? "Admin removed" : "Admin granted");
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      setSelected({ ...selected, is_admin: !selected.is_admin });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-cream">Users</h2>
        <p className="text-muted-foreground/70 text-sm mt-1">Search, inspect tiers, grant products.</p>
      </div>

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search email or name…"
        className="max-w-md bg-card border-white/[0.14]"
      />

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-white/[0.08] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-card/80 text-muted-foreground/70 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Tier</th>
                <th className="px-4 py-3 font-medium" title="Where Growth places them: signup region, else last visit, else profile">Location</th>
                <th className="px-4 py-3 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && <SkeletonTableRows rows={8} cols={4} />}
              {users.map((u) => (
                <tr
                  key={u.id}
                  onClick={() => setSelected(u)}
                  className={cn(
                    "border-t border-white/[0.08] cursor-pointer hover:bg-card/50",
                    selected?.id === u.id && "bg-fuchsia-500/10",
                  )}
                >
                  <td className="px-4 py-3">
                    <p className="text-cream/90">{u.display_name}</p>
                    <p className="text-xs text-muted-foreground/70">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs">
                      {u.account_tier_label}
                    </span>
                    {u.is_admin && (
                      <span className="ml-1 text-fuchsia-400 text-xs">admin</span>
                    )}
                    {u.is_team && (
                      <span className="ml-1 text-amber-300/80 text-xs">team</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                    {u.location === undefined ? "—" : u.location ? `${flag(u.location)} ${countryName(u.location)}` : "Unknown"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground/70 text-xs">
                    {new Date(u.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
              {!isLoading && users.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground/70">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <Pager
            from={pages.from}
            to={pages.to}
            total={pages.total}
            perPage={pages.perPage}
            onPerPage={pages.setPerPage}
            hasPrev={pages.hasPrev}
            hasNext={pages.hasNext}
            onPrev={pages.prev}
            onNext={pages.next}
            noun="users"
            busy={pages.isFetching}
          />
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-card/40 p-5 space-y-4">
          {selected ? (
            <>
              <div>
                <p className="font-medium text-cream">{selected.display_name}</p>
                <p className="text-sm text-muted-foreground/70">{selected.email}</p>
                <p className="text-xs text-muted-foreground/50 mt-1 font-mono">{selected.id}</p>
              </div>

              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground/70">Owned plans (all additive)</p>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {[
                    { label: "Date Pack", value: `${detail?.date_pack_remaining ?? 0}` },
                    { label: "Long Pack", value: `${detail?.long_pack_remaining ?? 0}` },
                    { label: "Together", value: `${detail?.together_remaining ?? 0}` },
                    { label: "Crew", value: `${detail?.crew_remaining ?? 0}` },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-card/50 px-3 py-2"
                    >
                      <span className="text-muted-foreground">{row.label}</span>
                      <span className="font-semibold tabular-nums text-cream">×{row.value}</span>
                    </div>
                  ))}
                </div>
                {detail?.has_active_subscription && (
                  <p className="text-xs text-emerald-400">Active paid subscription</p>
                )}
              </div>

              <PurchaseHistory
                key={selected.id}
                queryKey={["admin-user-purchases", selected.id]}
                fetcher={() => getUserPurchaseHistory(selected.id)}
                readOnly
              />

              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground/70">Grant plan (stacks — never replaces)</p>
                <div className="grid grid-cols-2 gap-2">
                  {GRANTS.map((g) => (
                    <Button
                      key={g.id}
                      size="sm"
                      variant="outline"
                      className="border-white/[0.14] text-cream/80"
                      onClick={() => void grant(g.id)}
                    >
                      {g.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground/70">
                  Coach beta (grant date sessions)
                </p>
                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-lg border border-white/[0.14] bg-card">
                    <button
                      type="button"
                      aria-label="Fewer calls"
                      disabled={coachCalls <= 1}
                      onClick={() => setCoachCalls((n) => Math.max(1, n - 1))}
                      className="p-2 text-cream/80 transition hover:text-white disabled:opacity-30"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums text-cream">
                      {coachCalls}
                    </span>
                    <button
                      type="button"
                      aria-label="More calls"
                      disabled={coachCalls >= COACH_BETA_MAX_GRANT}
                      onClick={() => setCoachCalls((n) => Math.min(COACH_BETA_MAX_GRANT, n + 1))}
                      className="p-2 text-cream/80 transition hover:text-white disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 border-white/[0.14] text-cream/80"
                    onClick={() => void grantCoach()}
                  >
                    Grant Coach beta
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground/70">
                  Squad beta (friend nights)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-white/[0.14] text-cream/80"
                    onClick={() => void grantSquad(false)}
                  >
                    Let into Squad
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-white/[0.14] text-cream/80"
                    onClick={() => void grantSquad(true)}
                  >
                    Let in + 4 nights
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground/80">
                  Lets them open a squad room on Home — does not add them to someone else&apos;s room.
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-muted-foreground/70">
                  Protect (grant extra dates)
                </p>
                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-lg border border-white/[0.14] bg-card">
                    <button
                      type="button"
                      aria-label="Fewer dates"
                      disabled={protectDates <= 1}
                      onClick={() => setProtectDates((n) => Math.max(1, n - 1))}
                      className="p-2 text-cream/80 transition hover:text-white disabled:opacity-30"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums text-cream">
                      {protectDates}
                    </span>
                    <button
                      type="button"
                      aria-label="More dates"
                      disabled={protectDates >= PROTECT_MAX_GRANT}
                      onClick={() => setProtectDates((n) => Math.min(PROTECT_MAX_GRANT, n + 1))}
                      className="p-2 text-cream/80 transition hover:text-white disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 border-white/[0.14] text-cream/80"
                    onClick={() => void grantProtectDates()}
                  >
                    Grant Protect dates
                  </Button>
                </div>
              </div>

              <Button
                size="sm"
                variant="destructive"
                className="w-full"
                onClick={() => void revoke()}
              >
                Revoke subscription
              </Button>
              <div className="space-y-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full border-white/[0.14]"
                  onClick={() => void toggleTeam()}
                >
                  {selected.is_team ? "Count as a real user" : "Mark as team / test account"}
                </Button>
                <p className="text-[11px] text-muted-foreground/70">
                  Team and test accounts are left out of Growth. Friends we invite to try it are real users: leave them unmarked.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="w-full border-white/[0.14]"
                onClick={() => void toggleAdmin()}
              >
                {selected.is_admin ? "Remove admin" : "Make admin"}
              </Button>
            </>
          ) : (
            <p className="text-muted-foreground/70 text-sm">Select a user to manage.</p>
          )}
        </div>
      </div>
    </div>
  );
}
