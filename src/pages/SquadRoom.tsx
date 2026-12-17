/**
 * /squad/room/:id: a squad's room between nights. No cameras and nothing
 * used up: who's here now, starting a night (two of you in the room, or
 * the planned time), planning the next one in everyone's clock, the chat,
 * the wall and the trip board, the league and the nights so far, buying
 * nights, and the squad itself (the sheet). The call lives at /room/:id
 * while a night is on.
 *
 * The page joins the room's channel like the call does (presence, chat and
 * boards all ride it), as the signed-in member; squads need an account.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Loader2, Moon, Share2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SkeletonCard, SkeletonList } from "@/components/skeletons/AppSkeletons";
import { Chat } from "@/components/Chat";
import { FridgeNotes } from "@/components/FridgeNotes";
import { PageShell } from "@/components/PageShell";
import { VisionBoard } from "@/components/VisionBoard";
import { SquadBuy } from "@/components/squad/SquadBuy";
import { NightRecapDialog } from "@/components/squad/NightRecap";
import { SquadMembersSheet } from "@/components/squad/SquadMembersSheet";
import { SquadPlanCard } from "@/components/squad/SquadPlanCard";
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
import { ChatProvider, useChatRoom } from "@/context/ChatContext";
import { RoomSessionProvider, useRoomSession, type RoomIdentity } from "@/context/RoomSessionContext";
import { ApiError } from "@/lib/api";
import { authClient } from "@/lib/authClient";
import { listMyRooms, type Room } from "@/lib/rooms";
import {
  getSquadBeta,
  getSquadLeague,
  getSquadMembers,
  getSquadNights,
  getSquadPlan,
  squadIsLive,
  lastTopUpLabel,
  canRunSquad,
  nightSizes,
  nightsAndSpare,
  nightsLeftLabel,
  seatsTakenLabel,
  freeNightNote,
  squadInviteUrl,
  startSquadNight,
  type SquadNights,
} from "@/lib/squad";
import {
  START_MIN_PRESENT,
  hereLine,
  hereNow,
  isAutoStarter,
  nightLine,
  plannedStartDue,
  startBlockedReason,
} from "@/lib/squadRoom";
import { SQUAD_GAMES } from "@/lib/squadGames";
import { cn } from "@/lib/utils";
import { SquadNightSize } from "@/components/squad/SquadNightSize";
import { SeatRequestsBanner } from "@/components/squad/SeatRequestsBanner";
import { JoinRequestsCard } from "@/components/squad/JoinRequests";
import { GuestsAfterTheNight } from "@/components/squad/GuestsAfterTheNight";
import { SOMEONE, personName } from "@/lib/people";
import { ScorePop } from "@/components/ScorePop";
import { PersonLabel } from "@/components/PersonLabel";

/** Broadcast when someone starts a night, so everyone here sees it at once. */
/** What this client shouts when it starts a night, for other web tabs. */
const NIGHT_STARTED = "squad.night_started";
/**
 * What the SERVER broadcasts when any client starts one.
 *
 * The client-side shout above only reaches people whose client did the
 * starting — a night begun on mobile never reached web, and the squad page
 * sat unchanged until a reload. Both are handled: the server event is the
 * one that works across clients, the client one still arrives first for
 * whoever is already on this page.
 */
const SERVER_NIGHT_STARTED = "night_started";

/** Pure: a time as "8:30 PM" in the viewer's own clock. */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

const HOME_LINK_CLASS =
  "focus-ring inline-flex h-11 w-fit items-center gap-2 rounded-full border-2 border-cream/55 bg-black/35 px-5 text-sm font-semibold text-cream hover:border-cream hover:bg-white/[0.08]";

const SHARE_BTN =
  "focus-ring inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-2 text-sm font-semibold text-cream hover:bg-primary/20";

/** Copy and share the invite. The call can't start until someone else is here, so this sits in the header, not inside the squad sheet. */
function ShareRoom({ room }: { room: Room | undefined }) {
  if (!room?.code || !room.pin) return null;
  const url = squadInviteUrl(room.code, room.pin);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied. Send it to your squad.");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it.");
    }
  }

  async function share() {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: room?.greeting_headline?.trim() || "Join our squad", url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy();
  }

  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => void copy()} className={SHARE_BTN}>
        <Copy className="h-3.5 w-3.5 text-primary" aria-hidden /> Copy link
      </button>
      <button type="button" onClick={() => void share()} className={SHARE_BTN}>
        <Share2 className="h-3.5 w-3.5 text-primary" aria-hidden /> Share
      </button>
    </div>
  );
}

export default function SquadRoom() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const session = authClient.getSession();

  useEffect(() => {
    if (!session) navigate(`/auth?next=${encodeURIComponent(`/squad/room/${id}`)}`, { replace: true });
  }, [session, id, navigate]);

  const rooms = useQuery({ queryKey: ["my-rooms"], queryFn: listMyRooms, enabled: Boolean(session) });
  const room = useMemo(() => rooms.data?.find((r) => r.id === id), [rooms.data, id]);
  const nights = useQuery({
    queryKey: ["squad-nights", id],
    queryFn: () => getSquadNights(id),
    refetchInterval: 30_000,
    enabled: Boolean(session),
    retry: (count, e) => !(e instanceof ApiError && e.status === 403) && count < 2,
  });

  const identity = useMemo<RoomIdentity | null>(() => {
    if (!session) return null;
    const u = session.user;
    return {
      senderId: u.id,
      slot: "a", // seats aren't lettered in a squad; nothing between nights reads it
      isHost: room ? room.host_id === u.id : false,
      canPersist: true,
      // Published to the whole room, so never "You": that is a
      // rendering choice for whoever is reading, and as an identity
      // it reached everyone else as the label for a real person.
      displayName: u.display_name || u.email?.split("@")[0] || SOMEONE,
      photoUrl: u.photo_url ?? null,
    };
    // Rebuild only when who I am (or my ownership) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, room?.host_id]);

  if (nights.error instanceof ApiError && nights.error.status === 403) {
    return (
      <PageShell orbs className="px-6 py-6 sm:px-10 lg:px-14">
        <div className="mx-auto w-full max-w-7xl pt-2">
          <Link to="/home" className={HOME_LINK_CLASS}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Home
          </Link>
          <div className="editorial-card mt-10 max-w-lg space-y-4 p-6 sm:p-8">
            <h1 className="font-serif text-2xl text-cream">You&apos;re no longer in this room</h1>
            <p className="text-sm text-muted-foreground">Ask the squad to send you a fresh link, or head home.</p>
          </div>
        </div>
      </PageShell>
    );
  }
  if (!identity || !id) return null;

  return (
    <RoomSessionProvider
      roomId={id}
      identity={identity}
      roomPackage="squad"
      maxParticipants={nights.data?.seats ?? room?.max_participants ?? 5}
    >
      <ChatProvider>
        <SquadRoomBody roomId={id} room={room} nights={nights.data} />
      </ChatProvider>
    </RoomSessionProvider>
  );
}

/** The room's own things, which are places you go into — not a filing
 *  cabinet of five unrelated views. The league and the nights so far are
 *  not "a tab": they are the squad's record, and they now have a band of
 *  their own (see THE STORY SO FAR below). */
type Tab = "chat" | "wall" | "board";
const TABS: { id: Tab; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "wall", label: "Wall" },
  { id: "board", label: "Trip board" },
];

/** A small all-caps label over each band. The page used to be a stack of
 *  identical bordered cards with no hierarchy — every one of them shouting
 *  equally, so the eye had to read all of them to find the one thing you
 *  came for. */
function Band({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-2.5", className)}>
      <h2 className="px-1 text-[11px] uppercase tracking-[0.28em] text-muted-foreground">{label}</h2>
      {children}
    </section>
  );
}

function SquadRoomBody({ roomId, room, nights: n }: { roomId: string; room: Room | undefined; nights: SquadNights | undefined }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const live = useRoomSession();
  const chat = useChatRoom();
  const [params, setParams] = useSearchParams();
  const [confirmStart, setConfirmStart] = useState(false);
  // Seats for the night about to start: the room's size unless not
  // everyone can make it.
  const [startSeats, setStartSeats] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("chat");
  // Which night's recap is open. George: "recaps are only available to
  // squad room owners.. but I think we need to make it available to
  // members as well." Any member can open any night from here.
  const [recapNight, setRecapNight] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const members = useQuery({ queryKey: ["squad-members", roomId], queryFn: () => getSquadMembers(roomId), refetchInterval: 60_000 });
  const beta = useQuery({ queryKey: ["squad-beta"], queryFn: getSquadBeta, staleTime: 60_000 });
  const commerce = squadIsLive(beta.data);
  const outOfNights = Boolean(n && (n.nights_left === 0 || n.seat_nights < 2));
  const plan = useQuery({ queryKey: ["squad-plan", roomId], queryFn: () => getSquadPlan(roomId), refetchInterval: 30_000 });

  const here = useMemo(() => hereNow(live.presence, members.data?.members ?? []), [live.presence, members.data]);
  const hereIds = useMemo(() => new Set(here.map((p) => p.userId)), [here]);
  const me = members.data?.members.find((m) => m.user_id === live.senderId) ?? null;
  const names = useMemo(
    () =>
      Object.fromEntries(
        (members.data?.members ?? []).filter((m) => m.user_id).map((m) => [m.user_id as string, m.display_name]),
      ),
    [members.data],
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["squad-nights", roomId] });
    void qc.invalidateQueries({ queryKey: ["squad-prices", roomId] });
  };

  // Someone new in the room: they may not be on the list yet.
  useEffect(() => {
    if (here.some((p) => !p.member)) void qc.invalidateQueries({ queryKey: ["squad-members", roomId] });
  }, [here, qc, roomId]);

  // Back from a card payment; and tidy what the invite join and the call
  // screen left on the URL (the room doesn't use them).
  useEffect(() => {
    if (params.get("squad_purchased")) {
      toast.success("Payment received. Your nights are being added.");
      refresh();
    }
    const leftovers = ["squad_purchased", "session_id", "live", "participant_id", "slot", "name"];
    if (leftovers.some((k) => params.has(k))) {
      leftovers.forEach((k) => params.delete(k));
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A friend started the night: show it now rather than on the next poll.
  useEffect(
    () =>
      live.channel.onBroadcast((e) => {
        if (e.kind !== NIGHT_STARTED && e.kind !== SERVER_NIGHT_STARTED) return;
        refresh();
        const by = typeof e.payload.by === "string" ? e.payload.by : "Someone";
        // The server event carries number/seats/ends_at, not a name — so
        // "Someone" is the honest fallback rather than a guess.
        toast.success(`${by} started the night`, {
          action: { label: "Join", onClick: () => navigate(`/room/${roomId}`) },
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live.channel, roomId],
  );

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const start = useMutation({
    mutationFn: (seats?: number) => startSquadNight(roomId, seats),
    onSuccess: () => {
      void live.channel.broadcast(NIGHT_STARTED, { by: live.displayName });
      navigate(`/room/${roomId}`);
    },
    onError: (e) => {
      const detail = e instanceof ApiError ? (e.body as { detail?: { error?: string; can_start_for?: number | null } })?.detail : null;
      const code = detail?.error ?? null;
      if (code === "night_in_progress") {
        // Someone beat us to it: it's on, so go in.
        navigate(`/room/${roomId}`);
        return;
      }
      // Not enough for everyone, but enough for a smaller night.
      const smaller = code === "no_nights_left" ? detail?.can_start_for : null;
      if (smaller) {
        toast.message(`Enough seats for ${smaller} tonight.`, {
          action: { label: `Start for ${smaller}`, onClick: () => start.mutate(smaller) },
        });
        refresh();
        return;
      }
      toast.error(
        code === "no_nights_left"
          ? commerce
            ? "No nights left. Buy a night on this page."
            : "No nights left. The team adds nights during beta."
          : code === "squad_cost_cap"
            ? "Squad nights are paused for today. Try again tomorrow."
            : "The night didn't start. Try again.",
      );
      refresh();
    },
  });

  // The planned time: once two of us are in, one browser starts the night.
  const nextAt = plan.data?.next_night_at ?? null;
  const triedFor = useRef<string | null>(null);
  const enough = here.length >= START_MIN_PRESENT;
  // Why the button is dead, in the one place you are looking when it is.
  const startBlocked = (() => {
    const reason = n ? startBlockedReason(n, here.length) : null;
    if (!commerce && outOfNights && reason) return "No nights left. The team adds nights during beta.";
    return reason;
  })();
  useEffect(() => {
    if (!n || n.active_night || n.nights_left === 0 || !nextAt || !enough) return;
    if (!plannedStartDue(nextAt, now) || !isAutoStarter(here, live.senderId)) return;
    if (triedFor.current === nextAt || start.isPending) return;
    triedFor.current = nextAt;
    toast.message("It's time. Starting the night…");
    start.mutate(undefined); // the room's usual size; the server says if it can't

  }, [n, nextAt, enough, now, here, live.senderId, start]);

  const name = room?.greeting_headline?.trim() || "Our squad";
  // "3 of 3 seats taken" before anyone taps Join.
  const taken = n ? seatsTakenLabel(n) : null;

  return (
    <PageShell className="flex min-h-dvh flex-col px-4 py-4 sm:px-6 lg:h-dvh lg:overflow-hidden lg:px-8">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col lg:h-full lg:min-h-0">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <Link to="/home" className={HOME_LINK_CLASS}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Home
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <ShareRoom room={room} />
            <SquadMembersSheet room={room} members={members.data} selfUserId={live.senderId} hereIds={hereIds} />
          </div>
        </div>

        <header className="mt-4 flex shrink-0 flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.28em] text-primary/85">Squad room</p>
            <h1 className="mt-1 truncate font-serif text-3xl font-semibold leading-tight tracking-tight text-cream sm:text-4xl">
              {name}
            </h1>
          </div>
          <p className="flex items-center gap-2 pb-1 text-sm text-cream/90">
            <span
              className={cn("h-2 w-2 rounded-full", here.length > 0 ? "bg-emerald-400" : "bg-muted-foreground/50")}
              aria-hidden
            />
            {here.length > 0 ? hereLine(here, live.senderId) : "Just you for now"}
          </p>
        </header>

        <div className="mt-4 grid items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)] lg:items-stretch">
          <div className="min-w-0 space-y-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1 lg:pb-2">
        <JoinRequestsCard roomId={roomId} />
        <GuestsAfterTheNight roomId={roomId} canRun={canRunSquad(members.data)} />

        <Band label="Tonight">
        {!n ? (
          <SkeletonCard lines={4} />
        ) : n.active_night ? (
          <section className="editorial-card space-y-3 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-primary">
              <Moon className="h-4 w-4" aria-hidden /> Night {n.active_night.number} is on
            </div>
            <p className="text-sm text-muted-foreground">
              Ends at {clockTime(n.active_night.ends_at)} your time · {n.active_night.seats} seats tonight
            </p>
            {taken && (
              <p className={cn("text-sm font-medium", taken.full ? "text-primary" : "text-cream/90")}>
                {taken.text}
                {taken.full && (
                  <span className="font-normal text-muted-foreground"> · you can add a seat when you join</span>
                )}
              </p>
            )}
            <button
              type="button"
              onClick={() => navigate(`/room/${roomId}`)}
              className="btn-primary focus-ring w-full rounded-full py-3.5 font-semibold"
            >
              Join the call
            </button>
          </section>
        ) : (
          <section className="editorial-card space-y-4 p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-2xl text-cream">Start the call</h2>
              {/* Faces only: the "who is here" sentence is in the header
                  now, and saying it twice on one screen made the page
                  feel like two pages. */}
              <div className="flex -space-x-2" aria-hidden>
                {here.slice(0, 5).map((p) => (
                  <span
                    key={p.userId}
                    className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-primary/25 text-xs font-bold text-cream"
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </span>
                ))}
              </div>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {outOfNights
                ? commerce
                  ? "Buy a night on this page, then start the call when two of you are here."
                  : "No nights left. The team adds nights during beta."
                : "Start the call, then send the link so the rest of the squad can join. Two hours, one clock."}
            </p>
            {freeNightNote(n) && (
              <p className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm text-cream">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden /> {freeNightNote(n)}
              </p>
            )}
            <button
              type="button"
              disabled={startBlocked != null || start.isPending}
              onClick={() => {
                setStartSeats(Math.min(n.seats, Math.max(2, n.seat_nights)));
                setConfirmStart(true);
              }}
              className="btn-primary focus-ring flex w-full items-center justify-center gap-2 rounded-full py-3.5 font-semibold disabled:opacity-40"
            >
              {start.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Start the call
            </button>
            {startBlocked && (
              <p className="text-center text-xs text-muted-foreground">{startBlocked}</p>
            )}
          </section>
        )}

        </Band>

        <Band label="Nights">
          <section className="editorial-card space-y-4 p-5">
            {n && (
              <p className="text-sm text-muted-foreground">
                <span className={cn(n.nights_left === 0 && "font-semibold text-primary")}>
                  {nightsLeftLabel(n)}
                </span>{" "}
                · {n.seats} seats
                {canRunSquad(members.data) && (
                  <>
                    {" "}
                    <SquadNightSize roomId={roomId} nights={n} />
                  </>
                )}
                {lastTopUpLabel(n) && (
                  <span className="text-muted-foreground/70"> · Last top-up: {lastTopUpLabel(n)}</span>
                )}
              </p>
            )}
            {commerce && outOfNights && <SquadBuy roomId={roomId} onPaid={refresh} />}
            {!commerce && outOfNights && (
              <p className="text-sm text-muted-foreground">The team adds nights during beta.</p>
            )}
          </section>
        </Band>

        <SquadPlanCard roomId={roomId} selfParticipantId={me?.participant_id ?? null} />

        <Band label="The story so far">
          <div className="editorial-card divide-y divide-white/[0.06]">
            <League roomId={roomId} selfUserId={live.senderId} />
            <NightsLog nights={n} onOpen={setRecapNight} />
          </div>
        </Band>

          </div>

        <section className="editorial-card flex min-h-[420px] flex-col overflow-hidden lg:min-h-0 lg:h-full">
          <div role="tablist" aria-label="The room" className="flex shrink-0 gap-1 overflow-x-auto border-b border-white/[0.06] px-3 pt-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "focus-ring relative shrink-0 rounded-t-xl px-3.5 py-2.5 text-sm transition-colors",
                  tab === t.id ? "bg-white/[0.06] font-semibold text-cream" : "text-muted-foreground hover:text-cream",
                )}
              >
                {t.label}
                {t.id === "chat" && tab !== "chat" && (chat?.unread ?? 0) > 0 && (
                  <span className="ml-1.5 rounded-full bg-fill px-1.5 text-[11px] font-bold text-primary-foreground">
                    {chat?.unread}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {tab === "chat" && <Chat names={names} />}
            {tab === "wall" && (
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <FridgeNotes />
              </div>
            )}
            {tab === "board" && (
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <VisionBoard />
              </div>
            )}
          </div>
        </section>
        </div>
      </div>

      <NightRecapDialog
        roomId={roomId}
        number={recapNight}
        selfName={live.displayName}
        onClose={() => setRecapNight(null)}
      />

      {/* Someone left off tonight's full call asking to borrow a seat. */}
      {n?.active_night && <SeatRequestsBanner roomId={roomId} />}

      <AlertDialog open={confirmStart} onOpenChange={setConfirmStart}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start a night?</AlertDialogTitle>
            <AlertDialogDescription>
              Two hours, one clock for everyone. If everyone leaves in the first 10 minutes, it doesn't count.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {n && startSeats != null && (
            <StartSeats
              nights={n}
              seats={startSeats}
              onChange={setStartSeats}
            />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => start.mutate(startSeats != null && n && startSeats !== n.seats ? startSeats : undefined)}
            >
              {startSeats != null && n && startSeats !== n.seats ? `Start for ${startSeats}` : "Start the night"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
}

const GAME_NAMES: Record<string, string> = Object.fromEntries(
  Object.values(SQUAD_GAMES).map((g) => [g.id, g.label]),
);

function League({ roomId, selfUserId }: { roomId: string; selfUserId: string }) {
  const league = useQuery({ queryKey: ["squad-league", roomId], queryFn: () => getSquadLeague(roomId) });
  if (!league.data) {
    return (
      <div className="p-4">
        <SkeletonList rows={3} />
      </div>
    );
  }
  const rows = [...league.data].sort((a, b) => b.points - a.points);
  if (rows.length === 0 || rows.every((r) => r.points === 0)) {
    return (
      <p className="p-6 text-sm leading-relaxed text-muted-foreground">
        No points yet. Play a game on your next night and the league starts here.
      </p>
    );
  }
  return (
    <ol className="space-y-2 p-4">
      {rows.map((r, i) => {
        const best = Object.entries(r.by_game).sort((a, b) => b[1] - a[1])[0];
        return (
          <li
            key={r.user_id}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5",
              r.user_id === selfUserId ? "bg-primary/15" : "bg-white/[0.03]",
            )}
          >
            <span className="w-6 text-center font-serif text-lg text-primary">{i + 1}</span>
            <span className="min-w-0 flex-1 text-sm text-cream">
              <span className="block truncate">
                <PersonLabel name={r.display_name} isMe={r.user_id === selfUserId} />
              </span>
              {best && best[1] > 0 && (
                <span className="block text-xs text-muted-foreground">Best at {GAME_NAMES[best[0]] ?? best[0]}</span>
              )}
            </span>
            <ScorePop
              value={r.points}
              mine={r.user_id === selfUserId}
              className="text-[15px] font-bold text-cream"
            />
          </li>
        );
      })}
    </ol>
  );
}

/** Every night so far, each one a way into its recap.
 *
 *  George: "recaps are only available to squad room owners.. but I think we
 *  need to make it available to members as well." These were plain rows
 *  with nothing to tap, which is the whole reason nobody but an owner ever
 *  saw a recap: the endpoint allows any member, and no client offered the
 *  door. A refunded night has nothing to tell, so it stays a row. */
function NightsLog({
  nights,
  onOpen,
}: {
  nights: SquadNights | undefined;
  onOpen: (number: number) => void;
}) {
  const list = nights?.nights ?? [];
  if (list.length === 0) {
    return <p className="p-6 text-sm text-muted-foreground">Your first night will show up here.</p>;
  }
  return (
    <ul className="space-y-2 p-4">
      {list.map((night) => {
        const row = (
          <>
            <span className="w-16 shrink-0 font-serif text-sm text-primary">Night {night.number}</span>
            <span className="min-w-0 flex-1 text-left text-sm text-cream">{nightLine(night)}</span>
          </>
        );
        return (
          <li key={night.id}>
            {night.refunded ? (
              <div className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 opacity-60">{row}</div>
            ) : (
              <button
                type="button"
                onClick={() => onOpen(night.number)}
                className="focus-ring flex w-full items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 transition hover:bg-white/[0.06]"
              >
                {row}
                <span className="shrink-0 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Recap</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}


/** In the start dialog: how many tonight. Defaults to the room's size;
 *  fewer when not everyone's free (more, up to the limit, when more are). */
function StartSeats({
  nights,
  seats,
  onChange,
}: {
  nights: SquadNights;
  seats: number;
  onChange: (n: number) => void;
}) {
  const sizes = nightSizes(nights).filter((s) => s <= nights.seat_nights);
  const lo = Math.min(...sizes, seats);
  const hi = Math.max(...sizes, seats);
  const left = nights.seat_nights - seats;
  return (
    <div className="space-y-2 rounded-xl border border-white/[0.08] px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex-1 text-sm text-cream">Seats tonight</span>
        <button
          type="button"
          aria-label="Fewer seats"
          disabled={seats <= lo}
          onClick={() => onChange(seats - 1)}
          className="focus-ring flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.14] text-cream disabled:opacity-30"
        >
          −
        </button>
        <span className="w-6 text-center text-base font-semibold tabular-nums text-cream">{seats}</span>
        <button
          type="button"
          aria-label="More seats"
          disabled={seats >= hi}
          onClick={() => onChange(seats + 1)}
          className="focus-ring flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.14] text-cream disabled:opacity-30"
        >
          +
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Uses {seats} seats. Left after tonight: {nightsAndSpare(left, nights.seats)}.
      </p>
    </div>
  );
}
