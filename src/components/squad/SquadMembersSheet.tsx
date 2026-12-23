/**
 * The squad sheet: who's in, where they are, and the room's door. No
 * voting: anyone can leave or lock the room; the owner and co-hosts
 * remove people (quietly, for good) and make a new link; only the owner
 * picks co-hosts. The owner leaving hands the room over (server side).
 */
import { tx, uiLocale, useLang } from "@/i18n/tx";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DoorOpen, Link2, Lock, Mail, MapPin, MoreHorizontal, Users, UsersRound } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { rotateRoomPin, type Room } from "@/lib/rooms";
import {
  browserTimeZone,
  leaveSquad,
  lockSquad,
  removeSquadMember,
  setSquadCohost,
  setSquadNightEmails,
  canRunSquad,
  setSquadSettings,
  setSquadWhere,
  squadErrorText,
  squadInviteUrl,
  type SquadMember,
  type SquadMembers,
} from "@/lib/squad";
import { cn } from "@/lib/utils";
import { InviteGuest } from "@/components/squad/InviteGuest";
import { ShareRoom } from "@/components/squad/ShareRoom";
import { FaceMark } from "@/components/FaceMark";

/** Pure: what the viewer may do to someone else in the list. */
export function memberActions(
  target: SquadMember,
  myRole: SquadMembers["my_role"],
): { cohost: boolean; remove: boolean } {
  if (target.role === "owner") return { cohost: false, remove: false };
  return {
    cohost: myRole === "owner",
    remove: myRole === "owner" || (myRole === "cohost" && target.role === "member"),
  };
}

export function SquadMembersSheet({
  room,
  members,
  selfUserId,
  hereIds,
}: {
  room: Room | undefined;
  members: SquadMembers | undefined;
  selfUserId: string | null;
  hereIds: Set<string>;
}) {
  useLang();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const roomId = room?.id ?? "";
  const list = members?.members ?? [];
  const me = list.find((m) => m.user_id === selfUserId) ?? null;
  const myRole = members?.my_role ?? "member";
  const canManage = myRole === "owner" || myRole === "cohost";
  const locked = Boolean(members?.locked_until);

  const [city, setCity] = useState<string | null>(null);
  const [removing, setRemoving] = useState<SquadMember | null>(null);
  const [leaving, setLeaving] = useState(false);

  const setMembers = (m: SquadMembers) => qc.setQueryData(["squad-members", roomId], m);
  const refreshMembers = () => void qc.invalidateQueries({ queryKey: ["squad-members", roomId] });
  const fail = (fallback: string) => (e: unknown) => toast.error(squadErrorText(e, fallback));

  const where = useMutation({
    mutationFn: () => setSquadWhere(roomId, { city: (city ?? "").trim() || null, tz: browserTimeZone() }),
    onSuccess: () => {
      toast.success(tx("Saved. The squad sees your city and your clock."));
      setCity(null);
      refreshMembers();
      void qc.invalidateQueries({ queryKey: ["squad-plan", roomId] });
    },
    onError: fail(tx("That didn't save.")),
  });
  const cohost = useMutation({
    mutationFn: (v: { pid: string; on: boolean }) => setSquadCohost(roomId, v.pid, v.on),
    onSuccess: setMembers,
    onError: fail(tx("That didn't work.")),
  });
  const remove = useMutation({
    mutationFn: (pid: string) => removeSquadMember(roomId, pid),
    onSuccess: () => {
      toast.success(tx("Removed. They won't be told."));
      refreshMembers();
    },
    onError: fail(tx("They couldn't be removed.")),
  });
  const lock = useMutation({
    mutationFn: (on: boolean) => lockSquad(roomId, on),
    onSuccess: (m) => {
      setMembers(m);
      toast.success(m.locked_until ? tx("Locked. No one new can join for now.") : tx("Unlocked."));
    },
    onError: fail(tx("That didn't work.")),
  });
  // The owner's choices about the squad itself.
  const settings = useMutation({
    mutationFn: (body: { members_manage?: boolean; open_join?: boolean }) => setSquadSettings(roomId, body),
    onSuccess: (m, body) => {
      setMembers(m);
      toast.success(
        body.members_manage !== undefined
          ? body.members_manage
            ? tx("Everyone in the squad can run it now.")
            : tx("Only you and co-hosts run the squad now.")
          : body.open_join
            ? tx("Anyone with the link can join.")
            : tx("New people need your OK to join."),
      );
    },
    onError: fail(tx("That didn't save.")),
  });
  // Approval is only worth a switch when the server asks for it (it can be
  // switched off server-side while the screens are new).
  const approvalOn = Boolean(members?.approval_needed || members?.open_join);
  const nightEmails = members?.my_night_emails ?? true;
  const emails = useMutation({
    mutationFn: (on: boolean) => setSquadNightEmails(roomId, on),
    onSuccess: (_, on) => {
      qc.setQueryData<SquadMembers>(["squad-members", roomId], (m) => (m ? { ...m, my_night_emails: on } : m));
      toast.success(on ? tx("We'll email you about nights.") : tx("No more night emails from this squad."));
    },
    onError: fail(tx("That didn't save.")),
  });
  const newLink = useMutation({
    mutationFn: () => rotateRoomPin(roomId),
    onSuccess: (r) => {
      qc.setQueryData<Room[]>(["my-rooms"], (rooms) => rooms?.map((x) => (x.id === r.id ? r : x)));
      void navigator.clipboard?.writeText(squadInviteUrl(r.code, r.pin));
      toast.success(tx("New link copied. The old one doesn't work anymore."));
    },
    onError: fail(tx("A new link couldn't be made.")),
  });
  const leave = useMutation({
    mutationFn: () => leaveSquad(roomId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-rooms"] });
      toast.success(tx("You've left the squad."));
      navigate("/home", { replace: true });
    },
    onError: fail(tx("You couldn't leave just now.")),
  });

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] px-3 py-1.5 text-sm text-cream hover:bg-white/[0.06]"
        >
          <Users className="h-3.5 w-3.5" aria-hidden /> {" "}{tx("Squad · {{list}}", { list: list.length })}
        </button>
      </SheetTrigger>
      {/* Radix focuses the first field on open: on a phone that threw the
          keyboard up over the list you came to read. Focus the sheet itself. */}
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <SheetHeader>
          <SheetTitle className="font-serif font-medium text-2xl text-cream">{tx("Your squad")}</SheetTitle>
          <SheetDescription>
            {tx("Send the link to add someone. Seats only limit who's on camera on a night.")}
          </SheetDescription>
          <ShareRoom room={room} className="pt-2" />
        </SheetHeader>

        <div className="mt-6 space-y-7">
          <ul className="space-y-2">
            {list.map((m) => {
              const acts = m.user_id === selfUserId ? null : memberActions(m, myRole);
              const here = m.user_id ? hereIds.has(m.user_id) : false;
              return (
                <li key={m.participant_id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-bold text-cream">
                    <FaceMark name={m.display_name} />
                    {here && (
                      <span
                        className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-background bg-emerald-400"
                        aria-label={tx("Here now")}
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-cream">
                    <span className="block truncate">
                      {m.display_name}
                      {m.user_id === selfUserId && <span className="text-muted-foreground"> {" "}{tx("(you)")}</span>}
                    </span>
                    {m.city && <span className="block truncate text-xs text-muted-foreground">{m.city}</span>}
                  </span>
                  {m.role !== "member" && (
                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-primary">
                      {m.role === "cohost" ? tx("Co-host") : tx("Owner")}
                    </span>
                  )}
                  {m.new && <span className="text-[11px] text-muted-foreground">{tx("New")}</span>}
                  {acts && (acts.cohost || acts.remove) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={tx("Options for {{display_name}}", { display_name: m.display_name })}
                          className="focus-ring rounded-full p-1.5 text-muted-foreground hover:text-cream"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {acts.cohost && (
                          <DropdownMenuItem
                            onSelect={() => cohost.mutate({ pid: m.participant_id, on: m.role !== "cohost" })}
                          >
                            {m.role === "cohost" ? tx("Stop being co-host") : tx("Make co-host")}
                          </DropdownMenuItem>
                        )}
                        {acts.remove && (
                          <DropdownMenuItem className="text-rose-300" onSelect={() => setRemoving(m)}>
                            {tx("Remove from the squad")}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              );
            })}
          </ul>

          <section className="space-y-2">
            <label htmlFor="squad-city" className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <MapPin className="h-3 w-3" aria-hidden /> {" "}{tx("Where are you?")}
            </label>
            <div className="flex gap-2">
              <input
                id="squad-city"
                type="text"
                maxLength={80}
                value={city ?? me?.city ?? ""}
                onChange={(e) => setCity(e.target.value)}
                placeholder={tx("Nairobi")}
                className="auth-input focus-ring flex-1"
              />
              <button
                type="button"
                disabled={where.isPending || city === null}
                onClick={() => where.mutate()}
                className="btn-primary focus-ring rounded-full px-4 text-sm font-semibold"
              >
                {tx("Save")}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {tx("Your city shows on your face, and planned times show in your clock for everyone.")}
            </p>
          </section>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.1] px-3 py-3 text-sm text-cream">
            <Mail className="h-4 w-4 text-primary" aria-hidden />
            <span className="flex-1">
              {tx("Email me about nights")}
              <span className="block text-xs text-muted-foreground">
                {tx("When a time is set, 15 minutes before, and if a night starts without you.")}
              </span>
            </span>
            <Switch
              checked={nightEmails}
              disabled={emails.isPending}
              onCheckedChange={(on) => emails.mutate(on)}
              aria-label={tx("Email me about nights")}
            />
          </label>

          <section className="space-y-3">
            <p className="text-[13px] text-muted-foreground">{tx("The door")}</p>
            {canManage && (
              <button
                type="button"
                disabled={newLink.isPending}
                onClick={() => newLink.mutate()}
                className="focus-ring flex w-full items-center gap-2 rounded-xl border border-white/[0.1] px-3 py-3 text-start text-sm text-cream hover:bg-white/[0.04] disabled:opacity-40"
              >
                <Link2 className="h-4 w-4 text-primary" aria-hidden />
                <span className="flex-1">
                  {tx("Make a new link")}
                  <span className="block text-xs text-muted-foreground">{tx("The old link stops working.")}</span>
                </span>
              </button>
            )}
            <InviteGuest roomId={roomId} canRun={canRunSquad(members)} />
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.1] px-3 py-3 text-sm text-cream">
              <Lock className="h-4 w-4 text-primary" aria-hidden />
              <span className="flex-1">
                {tx("Lock the room")}
                <span className="block text-xs text-muted-foreground">
                  {locked && members?.locked_until
                    ? tx("No one new can join until {{toLocaleTimeString}}.", { toLocaleTimeString: new Date(members.locked_until).toLocaleTimeString(uiLocale(), { hour: "numeric", minute: "2-digit" }) })
                    : tx("No one new can join until the night ends (or for 12 hours).")}
                </span>
              </span>
              <Switch checked={locked} disabled={lock.isPending} onCheckedChange={(on) => lock.mutate(on)} />
            </label>
            {myRole === "owner" && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.1] px-3 py-3 text-sm text-cream">
                <UsersRound className="h-4 w-4 text-primary" aria-hidden />
                <span className="flex-1">
                  {tx("Everyone can run the squad")}
                  <span className="block text-xs text-muted-foreground">
                    {members?.members_manage
                      ? tx("Anyone in it can lend seats, change the night size and let people in.")
                      : tx("Only you and co-hosts lend seats, change the night size and let people in.")}
                  </span>
                </span>
                <Switch
                  checked={Boolean(members?.members_manage)}
                  disabled={settings.isPending}
                  onCheckedChange={(on) => settings.mutate({ members_manage: on })}
                />
              </label>
            )}
            {myRole === "owner" && approvalOn && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.1] px-3 py-3 text-sm text-cream">
                <DoorOpen className="h-4 w-4 text-primary" aria-hidden />
                <span className="flex-1">
                  {tx("New people need an OK")}
                  <span className="block text-xs text-muted-foreground">
                    {members?.open_join
                      ? tx("Off: anyone with the link joins straight away.")
                      : tx("Someone new waits until you or a co-host lets them in.")}
                  </span>
                </span>
                <Switch
                  checked={!members?.open_join}
                  disabled={settings.isPending}
                  onCheckedChange={(on) => settings.mutate({ open_join: !on })}
                />
              </label>
            )}
          </section>

          <button
            type="button"
            onClick={() => setLeaving(true)}
            className={cn("focus-ring w-full rounded-full border border-rose-400/30 py-3 text-sm text-rose-300 hover:bg-rose-400/10")}
          >
            {tx("Leave the squad")}
          </button>
        </div>
      </SheetContent>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Remove {{display_name}}?", { display_name: removing?.display_name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {tx("They leave the squad and can't come back with the link. They won't be told.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Keep them")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && remove.mutate(removing.participant_id)}>{tx("Remove")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={leaving} onOpenChange={setLeaving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Leave the squad?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {myRole === "owner"
                ? tx("The room and its nights stay with the squad. A co-host takes over, or whoever's been here longest.")
                : tx("The room and its nights stay with the squad. You can rejoin with the link unless you were removed.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Stay")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => leave.mutate()}>{tx("Leave")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
