import { PurchaseHistory } from "@/components/billing/PurchaseHistory";
import { getUserPurchaseHistory } from "@/lib/purchases";
import { useEffect, useRef, useState } from "react";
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
import { ConfirmButton, PageHeader, StatusChip, TableScroll } from "@/components/admin/AdminUI";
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

  // Below the table on small screens, so bring it into view when chosen.
  const panel = useRef<HTMLDivElement>(null);
  const chosen = selected?.id;
  useEffect(() => {
    if (chosen && window.innerWidth < 1024) panel.current?.scrollIntoView?.({ block: "start" });
  }, [chosen]);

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
      <PageHeader title="Users">Find someone, see what they own, and give or take away access.</PageHeader>

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search email or name…"
        aria-label="Search users"
        className="max-w-md bg-card border-border"
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="admin-panel min-w-0 overflow-hidden">
          <TableScroll><table className="w-full min-w-[600px] text-sm">
            <thead className="text-left text-muted-foreground">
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
                    "border-t border-border cursor-pointer hover:bg-secondary",
                    selected?.id === u.id && "bg-primary/10",
                  )}
                >
                  <td className="px-4 py-3">
                    <button type="button" aria-pressed={selected?.id === u.id} onClick={(e) => { e.stopPropagation(); setSelected(u); }} className="rounded text-left font-medium text-cream hover:underline">
                      {u.display_name || "No name"}
                    </button>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap gap-1">
                      <StatusChip>{u.account_tier_label}</StatusChip>
                      {u.is_admin && <StatusChip tone="accent">admin</StatusChip>}
                      {u.is_team && <StatusChip tone="warn">team</StatusChip>}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                    {u.location === undefined ? "—" : u.location ? `${flag(u.location)} ${countryName(u.location)}` : "Unknown"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    {new Date(u.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
              {!isLoading && users.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table></TableScroll>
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

        <div ref={panel} key={selected?.id ?? "none"} className="admin-panel scroll-mt-20 space-y-5 p-5 lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)] lg:overflow-y-auto">
          {selected ? (
            <>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-cream">{selected.display_name || "No name"}</h2>
                <p className="break-words text-sm text-muted-foreground">{selected.email}</p>
                {selected.location && <p className="mt-1 text-sm text-muted-foreground">{flag(selected.location)} {countryName(selected.location)}</p>}
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{selected.id}</p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-cream">What they own</p>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {[
                    { label: "Date Pack", value: `${detail?.date_pack_remaining ?? 0}` },
                    { label: "Long Pack", value: `${detail?.long_pack_remaining ?? 0}` },
                    { label: "Together", value: `${detail?.together_remaining ?? 0}` },
                    { label: "Crew", value: `${detail?.crew_remaining ?? 0}` },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2"
                    >
                      <span className="text-muted-foreground">{row.label}</span>
                      <span className="font-semibold tabular-nums text-cream">×{row.value}</span>
                    </div>
                  ))}
                </div>
                {detail?.has_active_subscription && (
                  <p className="text-xs text-good">Active paid subscription</p>
                )}
              </div>

              <PurchaseHistory
                key={selected.id}
                queryKey={["admin-user-purchases", selected.id]}
                fetcher={() => getUserPurchaseHistory(selected.id)}
                readOnly
              />

              <div className="space-y-2">
                <p className="text-xs font-medium text-cream">Give a plan (adds to what they own)</p>
                <div className="grid grid-cols-2 gap-2">
                  {GRANTS.map((g) => (
                    <Button
                      key={g.id}
                      size="sm"
                      variant="outline"
                      className="border-border text-sm text-cream"
                      onClick={() => void grant(g.id)}
                    >
                      {g.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-cream">
                  Coach beta calls
                </p>
                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-lg border border-border bg-card">
                    <button
                      type="button"
                      aria-label="Fewer calls"
                      disabled={coachCalls <= 1}
                      onClick={() => setCoachCalls((n) => Math.max(1, n - 1))}
                      className="p-2 text-cream/80 transition hover:text-foreground disabled:opacity-30"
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
                      className="p-2 text-cream/80 transition hover:text-foreground disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 border-border text-sm text-cream"
                    onClick={() => void grantCoach()}
                  >
                    Grant Coach beta
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-cream">
                  Squad beta
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-border text-sm text-cream"
                    onClick={() => void grantSquad(false)}
                  >
                    Let into Squad
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-border text-sm text-cream"
                    onClick={() => void grantSquad(true)}
                  >
                    Let in + 4 nights
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Lets them open a squad room on Home. It does not add them to someone else&apos;s room.
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-cream">
                  Extra Protect dates
                </p>
                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-lg border border-border bg-card">
                    <button
                      type="button"
                      aria-label="Fewer dates"
                      disabled={protectDates <= 1}
                      onClick={() => setProtectDates((n) => Math.max(1, n - 1))}
                      className="p-2 text-cream/80 transition hover:text-foreground disabled:opacity-30"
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
                      className="p-2 text-cream/80 transition hover:text-foreground disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 border-border text-sm text-cream"
                    onClick={() => void grantProtectDates()}
                  >
                    Grant Protect dates
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full border-border text-sm"
                  onClick={() => void toggleTeam()}
                >
                  {selected.is_team ? "Count as a real user" : "Mark as team / test account"}
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Team and test accounts are left out of Growth. Friends we invite to try it are real users: leave them unmarked.
                </p>
              </div>
              <ConfirmButton
                question={
                  selected.is_admin
                    ? `Remove admin rights from ${selected.email}? They lose this console.`
                    : `Make ${selected.email} an admin? They can see every user, payment and setting here.`
                }
                confirmLabel={selected.is_admin ? "Yes, remove" : "Yes, make admin"}
                onConfirm={() => void toggleAdmin()}
              >
                {selected.is_admin ? "Remove admin" : "Make admin"}
              </ConfirmButton>
              <ConfirmButton
                danger
                question={`Revoke the subscription for ${selected.email}? They lose what it includes.`}
                confirmLabel="Yes, revoke"
                onConfirm={() => void revoke()}
              >
                Revoke subscription
              </ConfirmButton>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">Select a user to manage.</p>
          )}
        </div>
      </div>
    </div>
  );
}
