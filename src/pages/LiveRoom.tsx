import { tx, txMark, useLang } from "@/i18n/tx";
import { useEffect, useMemo, useState, useCallback, useRef, type ReactNode } from "react";
import { TAB_DEVICE_ID } from "@/lib/deviceId";
import { rememberCall, shouldAutoStartCall, wasOnCall } from "@/lib/callMemory";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { markRoomVisited } from "@/lib/roomList";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AddMoreTimeCheckout } from "@/components/AddMoreTimeCheckout";
import { ROOM_PLAN_CHANGED, announceRoomPlanChanged, type TimeSheetMode } from "@/lib/timeExtensions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useReportTabOpened } from "@/lib/featureOpened";
import { CURATABLE_ACTIVITIES, isTryPackage, getRoomExperience, isActivityEnabled, getRoomPlan, saveRoomPlanFromServer, isSubscriptionPackage, type CuratableActivityId } from "@/lib/roomExperience";
import { isWatchPartyRoom } from "@/lib/watchParty";
import { getRoomExperienceApi, listMyRooms, type Room, type RoomPackage } from "@/lib/rooms";
import { getSquadNights } from "@/lib/squad";
import { LogOut, Clock, Maximize2, Minimize2, Sparkles, ChevronLeft, Home, MessageSquareText } from "lucide-react";
import { AmbientSceneStack } from "@/components/AmbientSceneStack";
import { useLowPowerMode } from "@/hooks/useLowPowerMode";
import type { LobbyMood } from "@/lib/ambiance";
import { ambianceMeta, PLAIN_MOOD } from "@/lib/ambiance";
import { useLiveVideo } from "@/lib/liveVideo";
import { ambianceAccentStyle } from "@/lib/roomAmbiance";
import { RoomAmbianceSheet } from "@/components/RoomAmbianceSheet";
import { PageShell } from "@/components/PageShell";
import { RoomSessionProvider, useRoomSession, type RoomIdentity } from "@/context/RoomSessionContext";
import { ChaperonProvider } from "@/context/ChaperonContext";
import { CallPeersProvider, useCallPeers } from "@/context/CallPeersContext";
import { SquadStageProvider } from "@/context/SquadStageContext";
import { ChaperonAnnounceBadge } from "@/components/ChaperonAnnounceBadge";
import { TellUsSheet } from "@/components/TellUsSheet";
import { ChatProvider } from "@/context/ChatContext";
import type { ChaperonAnnouncement } from "@/lib/rooms";
import { ChaperonMount } from "@/components/ChaperonMount";
import {
  RoomCustomizationProvider,
  roomAccentStyle,
  useRoomCustomization,
} from "@/context/RoomCustomizationContext";
import { RoomStage, type StageItem } from "@/components/RoomStage";
import { ChatWithBoundary } from "@/components/Chat";
import { WatchTogether } from "@/components/WatchTogether";
import { VisionBoard } from "@/components/VisionBoard";
import { FridgeNotes } from "@/components/FridgeNotes";
import { Bookshelf } from "@/components/Bookshelf";
import { WelcomeBackGate } from "@/components/WelcomeBackGate";
import type { PresenceState } from "@/lib/realtime/roomChannel";
import {
  partnerDisplayName,
  partnerLightLabel,
  partnerPresenceEntry,
  presenceSenderId,
} from "@/lib/partnerPresence";
import { ThisOrThat } from "@/components/ThisOrThat";
import { DJ } from "@/components/DJ";
import { MusicLibrary } from "@/components/MusicRoom";
import { RoomSettings } from "@/components/RoomSettings";
import { ActivityLobby } from "@/components/ActivityLobby";
import { GuacamolePanic } from "@/components/GuacamolePanic";
import { SquadGame } from "@/components/squad/SquadGame";
import { SQUAD_GAMES, isSquadGame, type SquadGameId } from "@/lib/squadGames";
import { QuestionDeck } from "@/components/QuestionDeck";
import { Closer } from "@/components/Closer";
import { TwoTruths } from "@/components/TwoTruths";
import { TruthOrDare } from "@/components/TruthOrDare";
import { OneHasToGo } from "@/components/OneHasToGo";
import { PickADoor } from "@/components/PickADoor";
import { RankIt } from "@/components/RankIt";
import { toast } from "sonner";
import { authClient } from "@/lib/authClient";
// (DATE_NAME removed — header shows the brand wordmark)
import { BRAND_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { RoomLifecycleBanner } from "@/components/RoomLifecycleBanner";
import { isResting, restingReason, roomCapabilities } from "@/lib/roomLifecycle";
import { SOMEONE } from "@/lib/people";
import {
  INITIAL_ARRIVAL_STATE,
  PRIVATE_ROOM_STORAGE_KEY,
  decideArrival,
  partnerIsPrivate,
  readPrivateRoom,
  stepArrival,
  writePrivateRoom,
} from "@/lib/togetherArrival";
import { useDocumentVisible } from "@/hooks/useDocumentVisible";
import { ArrivalNoticeBanner, PrivateRoomToggle } from "@/components/PrivateRoom";

function Loading({ label }: { label: string }) {
  return (
    <PageShell className="flex items-center justify-center">
      <div className="text-center relative z-10 animate-fade-in">
        <p className="font-serif font-medium text-cream text-xl">{label}</p>
      </div>
    </PageShell>
  );
}

function KickedListener({ onKicked }: { onKicked: () => void }) {
  const session = useRoomSession();
  useEffect(() => {
    const myPid = session.participantId;
    if (!myPid) return;
    const off = session.channel.onBroadcast((e) => {
      if (e.kind !== "kicked") return;
      const kickedPid = e.payload?.participant_id;
      if (typeof kickedPid !== "string") return;
      if (kickedPid !== myPid) return;
      onKicked();
    });
    return () => off();
  }, [session, onKicked]);
  return null;
}

function LiveRoomAmbianceBackdrop({ preset }: { preset: LobbyMood }) {
  // Phones keep the mood but not its motion: the Ken Burns drift and the
  // breathing blend layer are full-screen per-frame work on top of a live
  // call, and the tile's own beauty gate never covered them.
  const lowPower = useLowPowerMode();
  // Everyone else gets the motion back when the cameras go off. While one is
  // on, a moving layer behind it re-blends the whole window every frame.
  const still = useLiveVideo();
  return (
    <>
      <AmbientSceneStack
        ambiance={preset}
        positionClassName="fixed inset-0 z-[1]"
        kenBurns={!lowPower}
        still={still}
      />
      {preset !== PLAIN_MOOD && (
        <div
          className="live-room-ambient"
          data-live-ambiance={preset}
          data-photo-backdrop="true"
          data-low-power={lowPower ? "true" : undefined}
          data-still={still ? "true" : undefined}
          aria-hidden
        />
      )}
      <div className="live-room-soft-vignette" aria-hidden />
    </>
  );
}

/** Session-room countdown in the top bar. Owns its own 1 Hz tick so the
 *  seconds can change without the room page re-rendering around them;
 *  critical (≤5 min) styling and the add-time button live here too. */
/** When the room starts offering more time, and when it starts insisting.
 *
 *  George: "when it's about 5 minutes or so left (you decide).. maybe 10...
 *  so that the call doesn't just end randomly. The timer indicator should
 *  give a clear indicator to add more time by buying it."
 *
 *  Add-time used to appear with the blink, at five minutes — which is enough
 *  time to notice and not enough to act: paying is a sheet, a card and a
 *  round trip, and nobody wants to spend the last two minutes of a date in a
 *  checkout. The offer comes at ten now; the blink stays at five, because
 *  that is when it stops being information. */
const ADD_TIME_SECONDS = 600;
const CRITICAL_SECONDS = 300;

function SessionCountdown({ expiryMs, onAddTime }: { expiryMs: number; onAddTime: () => void }) {
  useLang();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const remaining = Math.max(0, Math.floor((expiryMs - now) / 1000));
  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");
  const criticalTime = remaining > 0 && remaining <= CRITICAL_SECONDS;
  const offerTime = remaining > 0 && remaining <= ADD_TIME_SECONDS;
  const expired = remaining <= 0;
  return (
    <div className="flex items-center gap-2">
      <div className={cn("flex items-center gap-1.5 text-xs sm:text-xs", expired && "text-destructive")}>
        <Clock className={cn("h-3 w-3 shrink-0", criticalTime ? "text-rose-400" : "text-muted-foreground")} />
        <span
          className={cn(
            "tabular-nums",
            criticalTime
              ? "font-bold text-rose-400 animate-timer-critical-blink"
              : "font-medium text-cream/90",
            expired && "font-bold text-destructive",
          )}
        >
          {mm}:{ss}
        </span>
      </div>
      {offerTime && (
        <button
          type="button"
          onClick={onAddTime}
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-1 text-xs transition",
            criticalTime
              ? "border-rose-400/45 bg-rose-500/15 text-rose-300 hover:border-rose-400/60 hover:bg-rose-500/25"
              : "border-primary/45 bg-primary/15 text-primary hover:border-primary/60 hover:bg-primary/25",
          )}
        >
          {tx("Add time")}
        </button>
      )}
    </div>
  );
}

/* ───────────────── Tab definitions ───────────────── */

type ActivityTabId =
  | "vision_board"
  | "fridge_notes"
  | "bookshelf"
  | "questions"
  | "this_or_that"
  | "the_36"
  | "2_truths"
  | "truth_or_dare"
  | "one_has_to_go"
  | "pick_a_door"
  | "rank_it"
  | "guacamole"
  | SquadGameId
  | "watch"
  | "dj"
  | "chat";

type TabDef = {
  id: ActivityTabId;
  label: string;
  icon: string;
  curatableId: CuratableActivityId | null;
};

const WALL_TABS: TabDef[] = [
  { id: "vision_board", label: txMark("Vision Board"), icon: "✨", curatableId: "vision_board" },
  { id: "fridge_notes", label: txMark("Sticky Notes"), icon: "📝", curatableId: null },
  { id: "bookshelf", label: txMark("Bookshelf"), icon: "📚", curatableId: "fridge" },
];

const ACTIVITY_TABS: TabDef[] = [
  { id: "questions", label: txMark("Open Book"), icon: "📖", curatableId: "questions" },
  { id: "this_or_that", label: txMark("This or That"), icon: "⚖️", curatableId: "this_or_that" },
  { id: "the_36", label: txMark("Closer"), icon: "🫶", curatableId: "the_36" },
  { id: "2_truths", label: txMark("2 Truths"), icon: "🎭", curatableId: "2_truths" },
  { id: "truth_or_dare", label: txMark("Truth or Dare"), icon: "🔥", curatableId: "truth_or_dare" },
  { id: "one_has_to_go", label: txMark("One Has To Go"), icon: "🗑️", curatableId: "one_has_to_go" },
  { id: "pick_a_door", label: txMark("Pick a Door"), icon: "🚪", curatableId: "pick_a_door" },
  { id: "rank_it", label: txMark("Rank It"), icon: "📊", curatableId: "rank_it" },
  { id: "guacamole", label: txMark("Guacamole Panic"), icon: "🥑", curatableId: "guacamole" },
  // Squad games: squad rooms only, and they replace the date games there.
  { id: "most_likely", label: SQUAD_GAMES.most_likely.label, icon: "👉", curatableId: null },
  { id: "who_said_it", label: SQUAD_GAMES.who_said_it.label, icon: "🗣️", curatableId: null },
  { id: "imposter", label: SQUAD_GAMES.imposter.label, icon: "🕵️", curatableId: null },
  { id: "spill_tea", label: SQUAD_GAMES.spill_tea.label, icon: "🫖", curatableId: null },
  { id: "heads_up", label: SQUAD_GAMES.heads_up.label, icon: "🤔", curatableId: null },
  { id: "watch", label: txMark("Watch"), icon: "📺", curatableId: "watch" },
  { id: "dj", label: txMark("Music"), icon: "🎵", curatableId: "dj" },
];

const ALL_TABS: TabDef[] = [...WALL_TABS, ...ACTIVITY_TABS];
/** The two-person date games, hidden in squad rooms. */
const DATE_GAME_IDS = new Set<ActivityTabId>(
  CURATABLE_ACTIVITIES.filter((a) => a.category === "games").map((a) => a.id as ActivityTabId),
);
const WALL_TAB_IDS = new Set<ActivityTabId>(WALL_TABS.map((t) => t.id));

/* ───────────────── RoomShell ───────────────── */

function RoomShell({
  expiresAt,
  onExpiresAtChange,
  isHost,
  roomId,
  roomPackage,
  curatedActivityIds,
}: {
  expiresAt: string | null;
  onExpiresAtChange: (expiresAt: string) => void;
  isHost: boolean;
  roomId: string;
  roomPackage: RoomPackage | null;
  curatedActivityIds: CuratableActivityId[];
}) {
  useLang();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const customization = useRoomCustomization();
  const session = useRoomSession();

  const { data: rooms } = useQuery({
    queryKey: ["my-rooms"],
    queryFn: listMyRooms,
    staleTime: 5_000,
    enabled: session.canPersist,
  });
  const room: Room | undefined = rooms?.find((r) => r.id === roomId);
  const isPersistent = room?.persistence === "persistent";
  // Squad nights get the group call (and squads always have an account, so
  // the rooms list is there to read this from).
  const isSquad = room?.room_kind === "squad";
  // The menu can't wait on the rooms list: the package comes with the room.
  //
  // Nor can the LAYOUT, which is what the rooms list arriving late looked
  // like. George: "Even how it loads up when I refresh the page, it's
  // first a split layout, then it becomes a grid layout with the game at
  // the middle and the people around it... Loading animations should flow
  // nicely.. instead of glitching and then trying to regularise."
  //
  // `room` comes from the my-rooms query, so `isSquad` is false for the
  // first frames of every reload. The stage read that as "a two-person
  // room on a call", drew the split pane, and then had to undo the whole
  // arrangement a moment later when the list landed. The package arrives
  // with the room session, so this is the same answer a few hundred
  // milliseconds earlier — which is the difference between a layout and
  // a correction.
  const squadRoom = isSquad || roomPackage === "squad";
  const leaveTo = squadRoom ? `/squad/room/${roomId}` : "/home";
  const squadNames = useMemo(
    () =>
      squadRoom
        ? session.presence
            .filter((p) => {
              const sid = presenceSenderId(p);
              return Boolean(sid) && sid !== session.senderId;
            })
            .map((p) => partnerDisplayName(p))
            .filter((name, i, all) => all.indexOf(name) === i)
        : [],
    [squadRoom, session.presence, session.senderId],
  );
  // A resting Together room takes things away in stages; the server
  // computes these and refuses anything they forbid, so the UI only
  // hides or dims to match.
  const caps = roomCapabilities(room);

  const [tab, setTab] = useState<ActivityTabId>("questions");
  useReportTabOpened(roomId, tab, session.participantId);
  const wallRoom = isSubscriptionPackage(roomPackage);
  const isPermanentRoom = isPersistent || wallRoom;

  // `?live=1` is this tab's own flag; the remembered value is what
  // survives closing the browser. Either one means "put me back" —
  // and `wasOnCall` only says `true` while the record is still recent
  // enough to be about this sitting (see callMemory). A `true` left
  // behind by a tab closed mid-call used to mean every later visit to
  // that room opened straight into a call.
  const [liveMode, setLiveMode] = useState(
    () => searchParams.get("live") === "1" || wasOnCall(roomId) === true,
  );
  const userPrefersAtHomeRef = useRef(false);

  const partnerStatus = useMemo(
    () => partnerLightLabel(partnerPresenceEntry(session.presence, session.senderId)),
    [session.presence, session.senderId, i18n.language],
  );
  // "In the call" comes from LiveKit (ground truth), OR'd with presence for
  // the moment before the media connects. The name falls back to LiveKit's
  // participant name when presence has none (the mobile presence schema).
  const callPeers = useCallPeers();
  const partnerInfo = useMemo(() => {
    const p = partnerPresenceEntry(session.presence, session.senderId);
    const peer = callPeers[0];
    const fallback = t("room.yourPartner");
    const presenceName = p ? partnerDisplayName(p) : "";
    const name =
      (presenceName && presenceName !== fallback ? presenceName : "") ||
      peer?.name ||
      presenceName ||
      tx("Your partner");
    return {
      name,
      photoUrl: typeof p?.photo_url === "string" && p.photo_url ? p.photo_url : null,
      inRoom: Boolean(p) || callPeers.length > 0,
      inCall: p?.is_in_call === true || callPeers.length > 0,
    };
  }, [session.presence, session.senderId, callPeers, t]);
  const partnerPresent = partnerInfo.inRoom;
  const partnerNamed = partnerInfo.name !== t("room.yourPartner") && partnerInfo.name !== "Your partner";
  const roomTitle = squadRoom
    ? room?.greeting_headline?.trim() || null
    : partnerNamed
      ? t("room.youAnd", { name: partnerInfo.name })
      : null;

  // ── Arrival + private room (issue #4; rules in lib/togetherArrival) ──
  //
  // My private-room switch, remembered in this browser per person per
  // room, and carried to the partner on presence as `is_private`.
  const [myPrivate, setMyPrivate] = useState(() => readPrivateRoom(roomId, session.senderId));
  useEffect(() => {
    setMyPrivate(readPrivateRoom(roomId, session.senderId));
    // Another tab of mine flipped it: follow, so my tabs agree.
    const onStorage = (e: StorageEvent) => {
      if (e.key === PRIVATE_ROOM_STORAGE_KEY) setMyPrivate(readPrivateRoom(roomId, session.senderId));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [roomId, session.senderId]);
  const toggleMyPrivate = useCallback(() => {
    setMyPrivate((was) => {
      writePrivateRoom(roomId, session.senderId, !was);
      return !was;
    });
  }, [roomId, session.senderId]);
  const { setPresence: patchMyPresence } = session;
  useEffect(() => {
    patchMyPresence({ is_private: myPrivate });
  }, [patchMyPresence, myPrivate]);

  const tabVisible = useDocumentVisible();
  const arrival = useMemo(
    () =>
      decideArrival({
        permanentRoom: isPermanentRoom,
        groupRoom: squadRoom,
        participantCount: session.maxParticipants,
        callsAllowed: caps.can_call,
        myPrivate,
        partnerPrivate: partnerIsPrivate(session.presence, session.senderId),
        // Presence, not LiveKit: arrival means walking into the room.
        partnerPresent: Boolean(partnerPresenceEntry(session.presence, session.senderId)),
        tabVisible,
      }),
    [
      isPermanentRoom,
      squadRoom,
      session.maxParticipants,
      caps.can_call,
      myPrivate,
      session.presence,
      session.senderId,
      tabVisible,
    ],
  );
  // This call was started by an arrival: mic joins published-but-muted,
  // the camera joins on, and the PiP offers "Say hi".
  const [arrivalCall, setArrivalCall] = useState(false);

  const enterLiveMode = useCallback(
    (nextTab?: ActivityTabId, opts?: { arrival?: boolean }) => {
      userPrefersAtHomeRef.current = false;
      if (nextTab) setTab(nextTab);
      setArrivalCall(opts?.arrival === true);
      setLiveMode(true);
      rememberCall(roomId, true);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("live", "1");
        return next;
      }, { replace: true });
      // `setPresence`, not `channel.track`.
      //
      // The wire REPLACES a presence record rather than merging into
      // it, so a hand-written object is a list of everything you are
      // claiming to be — and everything left out is wiped. This one
      // left out `activity_id`, so joining or leaving the call
      // published "I am in no activity" over a tab that had a game
      // open, and the phones' "who is where" went blank for that
      // person until they opened something else. Exactly the bug fixed
      // in RoomSessionContext, through a door outside the file whose
      // test guards it. Patching leaves the rest of the record alone.
      session.setPresence({ is_ready: true, is_in_call: true });
      // An arrival needs no invitation: the partner's side goes live on
      // its own, so a "started the call / Join" toast would only be noise.
      if (opts?.arrival) return;
      void session.channel.broadcast("call_started", {
        from: session.senderId,
        at: new Date().toISOString(),
      });
    },
    [session, setSearchParams, roomId],
  );

  const exitLiveMode = useCallback(() => {
    userPrefersAtHomeRef.current = true;
    setArrivalCall(false);
    setLiveMode(false);
    rememberCall(roomId, false);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("live");
      return next;
    }, { replace: true });
    // `setPresence`, not `channel.track`.
    //
    // The wire REPLACES a presence record rather than merging into
    // it, so a hand-written object is a list of everything you are
    // claiming to be — and everything left out is wiped. This one
    // left out `activity_id`, so joining or leaving the call
    // published "I am in no activity" over a tab that had a game
    // open, and the phones' "who is where" went blank for that
    // person until they opened something else. Exactly the bug fixed
    // in RoomSessionContext, through a door outside the file whose
    // test guards it. Patching leaves the rest of the record alone.
    session.setPresence({ is_ready: true, is_in_call: false });
  }, [session, setSearchParams, roomId]);

  // Note: we intentionally do NOT auto-join the call when the partner starts
  // one — a call is never forced. They see the "Join the call" invite (and the
  // notifier) and choose to join.

  useEffect(() => {
    if (!isPermanentRoom) return;
    return session.channel.onBroadcast((e) => {
      if (e.kind !== "call_started") return;
      if (e.payload.from === session.senderId) return;
      // Never force a call on the other party — just invite them. They also see
      // the persistent "Join the call" CTA on the stage.
      const who = partnerDisplayName(partnerPresenceEntry(session.presence, session.senderId)) || tx("Your partner");
      toast(tx("{{who}} started the call", { who }), {
        action: {
          label: tx("Join"),
          onClick: () => {
            if (privateHoldRef.current) {
              toast.message(t("room.privateBlocksCall"));
              return;
            }
            setLiveMode(true);
          },
        },
        duration: 8000,
      });
    });
  }, [isPermanentRoom, session.channel, session.senderId, session.presence, t]);

  // Read by the long-lived listeners above.
  const privateHoldRef = useRef(arrival.privateHold);
  privateHoldRef.current = arrival.privateHold;

  // A reload straight after deliberately leaving the call (see callMemory)
  // must not be read as "walked in and found them here". Only the first
  // presence snapshot counts as walking in; a later arrival is an arrival.
  const suppressEntryRef = useRef(wasOnCall(roomId) === false);
  const arrivalStateRef = useRef(INITIAL_ARRIVAL_STATE);
  useEffect(() => {
    const out = stepArrival(arrivalStateRef.current, arrival, {
      live: liveMode,
      suppressRise: suppressEntryRef.current,
    });
    arrivalStateRef.current = out.state;
    if (session.presence.length > 0) suppressEntryRef.current = false;
    if (out.action === "enter") enterLiveMode(undefined, { arrival: true });
    else if (out.action === "leave") exitLiveMode();
    // `session.presence` is read only to close the entry window; the
    // decision already carries everything that matters about it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival, liveMode]);


  const partnerJoinBaselineRef = useRef<{ hadPartner: boolean; partnerInCall: boolean } | null>(
    null,
  );
  const arrivalEligibleRef = useRef(arrival.eligible);
  arrivalEligibleRef.current = arrival.eligible;
  const liveModeRef = useRef(liveMode);
  liveModeRef.current = liveMode;
  const knownOthersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const partner = partnerPresenceEntry(session.presence, session.senderId);
    const hadPartner = Boolean(partner);
    const partnerInCall = partner?.is_in_call === true;
    const onWatch = tab === "watch";

    const others = new Set(
      session.presence
        .map((p) => presenceSenderId(p))
        .filter((id) => id && id !== session.senderId),
    );
    if (knownOthersRef.current.size === 0) {
      knownOthersRef.current = others;
    } else if (onWatch && isWatchPartyRoom(session.maxParticipants)) {
      for (const id of others) {
        if (!knownOthersRef.current.has(id)) {
          const entry = session.presence.find((p) => presenceSenderId(p) === id);
          const name = partnerDisplayName(entry);
          toast(t("room.partnerJoinedWatch", { name }), {
            description: t("room.partnerJoinedWatchDesc"),
            duration: 4000,
            position: "top-left",
            className: "perm-partner-join-toast",
          });
        }
      }
    }
    knownOthersRef.current = others;

    if (partnerJoinBaselineRef.current === null) {
      partnerJoinBaselineRef.current = { hadPartner, partnerInCall };
      return;
    }

    const prev = partnerJoinBaselineRef.current;
    const name = partnerDisplayName(partner);

    if (!prev.hadPartner && hadPartner) {
      toast(t(onWatch ? "room.partnerJoinedWatch" : "room.partnerJoinedRoom", { name }), {
        description: t(onWatch ? "room.partnerJoinedWatchDesc" : "room.partnerJoinedRoomDesc"),
        duration: onWatch ? 4000 : 5000,
        position: "top-left",
        className: "perm-partner-join-toast",
      });
    } else if (
      prev.hadPartner &&
      hadPartner &&
      !prev.partnerInCall &&
      partnerInCall &&
      // In a Together room you're both already on video when they join:
      // the PiP says it, a toast would only repeat it.
      !(arrivalEligibleRef.current && liveModeRef.current)
    ) {
      toast(t(onWatch ? "room.partnerJoinedWatch" : "room.partnerJoinedCall", { name }), {
        description: t(onWatch ? "room.partnerJoinedWatchDesc" : "room.partnerJoinedCallDesc"),
        duration: onWatch ? 4000 : 5000,
        position: "top-left",
        className: "perm-partner-join-toast",
      });
    }

    partnerJoinBaselineRef.current = { hadPartner, partnerInCall };
  }, [session.presence, session.senderId, session.maxParticipants, tab, t]);

  useEffect(() => {
    if (wallRoom) {
      setTab((current) => (current === "questions" ? "vision_board" : current));
    }
  }, [wallRoom]);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [tellUsOpen, setTellUsOpen] = useState(false);
  const [ambianceOpen, setAmbianceOpen] = useState(false);
  const [ambianceOverride, setAmbianceOverride] = useState<LobbyMood | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<TimeSheetMode>("time");
  const openSheet = (mode: TimeSheetMode) => {
    setSheetMode(mode);
    setUpgradeOpen(true);
  };
  const tryRoom = roomPackage != null && isTryPackage(roomPackage);

  // The server says the room was upgraded (paid time or a pack): reload
  // the plan so everyone's menu opens up at once.
  useEffect(
    () =>
      session.channel.onBroadcast((e) => {
        if ((e as { kind?: string }).kind === "room_upgraded") announceRoomPlanChanged();
      }),
    [session.channel],
  );

  // Expiry is a moment, not a clock: one timeout armed at that moment rather
  // than a once-a-second tick. The tick used to re-render this whole page
  // (and RoomStage under it) every second in every room, Together rooms
  // included, where there is no countdown at all. The visible mm:ss lives
  // in <SessionCountdown>, which ticks on its own.
  const expiryMs = useMemo(() => {
    if (isPersistent || !expiresAt) return null;
    const ms = new Date(expiresAt).getTime();
    // An unparseable stamp never expired under the old tick; keep that.
    return Number.isNaN(ms) ? null : ms;
  }, [isPersistent, expiresAt]);
  const [expired, setExpired] = useState(() => expiryMs != null && Date.now() >= expiryMs);
  useEffect(() => {
    if (expiryMs == null) {
      setExpired(false);
      return;
    }
    const wait = expiryMs - Date.now();
    if (wait <= 0) {
      setExpired(true);
      return;
    }
    setExpired(false);
    // setTimeout overflows past ~24.8 days; nothing time-limited runs that long.
    const t = window.setTimeout(() => setExpired(true), Math.min(wait, 2_147_000_000));
    return () => window.clearTimeout(t);
  }, [expiryMs]);

  // Session (time-limited) rooms auto-start the call on ENTRY — the date is the
  // point and the window is short. Permanent rooms never force a call.
  //
  // "Entry" used to mean every page load, which cannot tell a first
  // arrival from a refresh: leaving the call and reloading put you
  // straight back on it, camera and all, having just said you did not
  // want to be. Now a room that remembers this person obeys the
  // memory, and only a room with no memory of them at all — a real
  // first entry — starts the call by itself.
  const autoCallStartedRef = useRef(false);
  useEffect(() => {
    if (autoCallStartedRef.current) return;
    if (!shouldAutoStartCall({
      isPermanentRoom,
      isGroupRoom: squadRoom,
      expired,
      liveMode,
      remembered: wasOnCall(roomId),
    })) {
      return;
    }
    autoCallStartedRef.current = true;
    enterLiveMode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPermanentRoom, squadRoom, expired, roomId]);

  const activeAmbiance = ambianceOverride ?? customization.ambiancePreset;
  const moodLabel = activeAmbiance === PLAIN_MOOD ? "Plain" : ambianceMeta(activeAmbiance).label;

  const planLabel = useMemo(() => {
    if (isPersistent) return "Together";
    if (roomPackage && isTryPackage(roomPackage)) return "Try";
    if (roomPackage === "date_pack") return tx("Date Pack");
    if (roomPackage === "long_pack") return tx("Long Pack");
    return "Try";
  }, [isPersistent, roomPackage]);

  // Filter tabs by curation
  const curated = useMemo(
    () =>
      curatedActivityIds.length
        ? curatedActivityIds
        : getRoomExperience(roomId),
    [curatedActivityIds, roomId],
  );
  const visibleTabs = useMemo(
    () => ALL_TABS.filter((t) => {
      // Resting rooms: games and shared media rest from Quiet onward;
      // the wall and chat stay so people can look back and write.
      if (!caps.can_play && !WALL_TAB_IDS.has(t.id) && t.id !== "chat") return false;
      // A squad plays its own games; the date games are made for two.
      if (isSquadGame(t.id)) return squadRoom;
      if (squadRoom && DATE_GAME_IDS.has(t.id)) return false;
      if (t.id === "fridge_notes") return wallRoom;
      if (t.id === "bookshelf" || t.curatableId === "vision_board" || t.curatableId === "fridge") {
        if (!wallRoom) return false;
        if (t.curatableId === null) return true;
        return isActivityEnabled(t.curatableId, curated, roomPackage);
      }
      return t.curatableId === null || isActivityEnabled(t.curatableId, curated, roomPackage);
    }),
    [curated, roomPackage, wallRoom, caps.can_play, squadRoom],
  );

  const tabBarDividerBefore = useMemo(() => {
    if (!wallRoom) return null;
    const wallIds = new Set(WALL_TABS.map((t) => t.id));
    return visibleTabs.find((t) => !wallIds.has(t.id))?.id ?? null;
  }, [visibleTabs, wallRoom]);

  // If current tab was hidden, fall back
  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === tab)) {
      setTab(visibleTabs[0]?.id ?? "chat");
    }
  }, [visibleTabs, tab]);

  const shellStyle: React.CSSProperties = {
    ...roomAccentStyle(customization.theme),
    // When a background is chosen, tint the room accent to match it; plain
    // rooms keep the theme/brand accent.
    ...ambianceAccentStyle(activeAmbiance),
    background: customization.backgroundCss,
  };

  // Together-room stage — one big surface that mounts the chosen activity.
  const canvasItems: StageItem[] = [
    // The lobby is the neutral default stage: choose, don't presume.
    { id: "lobby", title: tx("Lobby"), icon: "🏛️", isWall: false },
    ...visibleTabs.map((tb) => ({
      id: tb.id,
      title: tb.label,
      icon: tb.icon,
      isWall: WALL_TABS.some((w) => w.id === tb.id),
    })),
    // Room info + customization, reachable from the Room menu.
    { id: "room_details", title: tx("Room info"), icon: "⚙️", isWall: false },
  ];
  const renderRoomActivity = (id: string, launch: (id: string) => void): ReactNode => {
    if (id === "lobby") return <ActivityLobby tabs={visibleTabs} onPick={launch} wallRoom={wallRoom} />;
    if (id === "room_details") return <RoomSettings />;
    switch (id as ActivityTabId) {
      case "vision_board":
        return <VisionBoard />;
      case "fridge_notes":
        return <FridgeNotes active />;
      case "bookshelf":
        return <Bookshelf />;
      case "questions":
        return <QuestionDeck />;
      case "this_or_that":
        return <ThisOrThat />;
      case "the_36":
        return <Closer />;
      case "2_truths":
        return <TwoTruths />;
      case "truth_or_dare":
        return <TruthOrDare />;
      case "one_has_to_go":
        return <OneHasToGo />;
      case "pick_a_door":
        return <PickADoor />;
      case "rank_it":
        return <RankIt />;
      case "guacamole":
        return <GuacamolePanic />;
      case "most_likely":
      case "who_said_it":
      case "imposter":
      case "spill_tea":
      case "heads_up":
        return <SquadGame game={id as SquadGameId} />;
      case "watch":
        return <WatchTogether />;
      case "dj":
        // Persistent room: the stage is the library; the player lives in the
        // bottom bar (MusicRoomProvider in RoomStage owns the engine).
        return <MusicLibrary />;
      case "chat":
        return <ChatWithBoundary />;
      default:
        return null;
    }
  };

  // One unified room layout for every room type — the Together-room stage,
  // tray, walls and call PiP. Session (time-limited) rooms differ only in that
  // the call auto-starts (above) and they keep their countdown + expiry (below).
  return (
      <PageShell
        ownBackdrop
        data-room-scope
        className="min-h-0 h-[100dvh] flex flex-col overflow-hidden"
        style={shellStyle}
      >
        <LiveRoomAmbianceBackdrop preset={activeAmbiance} />
        <div className="page-grain" aria-hidden />

        <WelcomeBackGate enabled={wallRoom} />

        <KickedListener
          onKicked={() => {
            toast.message(t("errors.removedFromRoom"));
            void queryClient.invalidateQueries({ queryKey: ["recap", roomId] });
            void queryClient.invalidateQueries({ queryKey: ["my-rooms"] });
            navigate(leaveTo);
          }}
        />

        <header className="relative z-30 flex shrink-0 items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h1 className="font-serif font-medium text-2xl text-cream sm:text-3xl">{BRAND_NAME}</h1>
          </div>
          {/* Whose room this is. A phone has no width for it; the bar under
              the header names them there. */}
          {roomTitle && (
            <p className="me-auto ms-4 hidden min-w-0 truncate border-s border-primary/30 ps-4 text-[15px] text-cream/85 sm:block">
              {roomTitle}
            </p>
          )}
          <div className="flex items-center gap-3 sm:gap-4">
            {/* Session (time-limited) rooms keep their countdown + add-time. */}
            {expiryMs != null && (
              <SessionCountdown expiryMs={expiryMs} onAddTime={() => openSheet("time")} />
            )}
            {/* Try rooms can upgrade at any time, not only when time runs out. */}
            {expiryMs != null && tryRoom && (
              <button
                type="button"
                onClick={() => openSheet("upgrade")}
                className="shrink-0 rounded-full border border-primary/45 bg-primary/15 px-2.5 py-1 text-xs text-primary transition hover:bg-primary/25"
              >
                {tx("Upgrade")}
              </button>
            )}
            {/* Desktop call layout — in the top bar so it is reachable in
                every mode and every stage state. */}
            {arrival.eligible && <PrivateRoomToggle on={myPrivate} onToggle={toggleMyPrivate} />}
            <button
              type="button"
              onClick={() => setTellUsOpen(true)}
              aria-label={tx("Send feedback")}
              title={tx("Send feedback")}
              className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-cream/80 transition hover:border-primary/40 hover:bg-primary/10 hover:text-cream"
            >
              <MessageSquareText className="h-3.5 w-3.5 text-primary" aria-hidden />
              <span className="hidden sm:inline">{tx("Feedback")}</span>
            </button>
            <button
              onClick={() => setShowLeaveConfirm(true)}
              className="text-xs text-muted-foreground transition hover:text-cream"
            >
              {t("common.leave")}
            </button>
          </div>
        </header>
        <TellUsSheet
          open={tellUsOpen}
          onClose={() => setTellUsOpen(false)}
          surface="room"
          activityId={String(tab)}
          roomId={roomId}
        />

        {room && isResting(room) && (
          <RoomLifecycleBanner
            room={room}
            meId={session.senderId}
            partnerName={partnerInfo.name}
            variant="compact"
            className="mx-3 mt-2 sm:mx-4"
          />
        )}

        <ArrivalNoticeBanner
          notice={arrival.notice}
          partnerName={partnerInfo.name}
          className="mx-3 mt-2 sm:mx-4"
        />

        <ChatProvider>
        <RoomStage
          roomId={roomId}
          items={canvasItems}
          renderContent={renderRoomActivity}
          partnerStatus={partnerStatus}
          partnerName={partnerInfo.name}
          partnerPhotoUrl={partnerInfo.photoUrl}
          partnerInRoom={partnerInfo.inRoom}
          partnerInCall={partnerInfo.inCall}
          partnerPresent={partnerPresent}
          callActive={liveMode}
          arrival={arrivalCall}
          squad={squadRoom}
          squadNames={squadNames}
          onCallIn={() => {
            if (!caps.can_call) {
              toast.message(restingReason("can_call", room));
              return;
            }
            if (arrival.privateHold) {
              toast.message(t("room.privateBlocksCall"));
              return;
            }
            enterLiveMode("vision_board");
          }}
          onLeaveCall={() => {
            if (squadRoom) {
              navigate(leaveTo);
              return;
            }
            exitLiveMode();
          }}
        />
        </ChatProvider>

        {showLeaveConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm animate-fade-in pointer-events-auto">
            <div className="w-full max-w-sm mx-4 editorial-card p-8 text-center animate-scale-in">
              <h2 className="font-serif font-medium text-cream text-xl mb-3">{t("room.leaveConfirmTitle")}</h2>
              <p className="text-sm text-muted-foreground mb-6">{t("room.leaveConfirmBody")}</p>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className="btn-primary w-full py-3 rounded-full"
                  onClick={() => navigate(leaveTo)}
                >
                  {t("common.leave")}
                </button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-cream transition py-2"
                  onClick={() => setShowLeaveConfirm(false)}
                >
                  {t("room.stay")}
                </button>
              </div>
            </div>
          </div>
        )}

        <RoomAmbianceSheet
          open={ambianceOpen}
          onOpenChange={setAmbianceOpen}
          current={activeAmbiance}
          onPick={(id) => setAmbianceOverride(id)}
        />

        {/* Session-room "add more time" — unique to time-limited rooms. */}
        {!isPersistent && (
          <Dialog open={upgradeOpen} onOpenChange={setUpgradeOpen}>
            <DialogContent className="max-h-[85vh] overflow-y-auto border-white/10 bg-card/95 text-cream sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="font-serif font-medium text-xl">
                  {sheetMode === "upgrade" ? tx("Upgrade this date") : tx("Add more time")}
                </DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                {sheetMode === "upgrade"
                  ? tx("Every game opens the moment you pay: The 36, Truth or Dare, Guacamole Panic and the rest.")
                  : tryRoom
                    ? tx("Keep the evening going. Any time you add also unlocks every game.")
                    : tx("Keep the evening going: add more minutes.")}
              </p>
              <AddMoreTimeCheckout
                mode={sheetMode}
                roomId={roomId}
                participantId={session.participantId}
                canPay={session.canPersist}
                onTimeAdded={(next) => {
                  onExpiresAtChange(next);
                  setUpgradeOpen(false);
                }}
              />
            </DialogContent>
          </Dialog>
        )}

        {/* Session-room expiry — unique to time-limited rooms. */}
        {expired && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/90 backdrop-blur-md animate-fade-in pointer-events-auto">
            <div className="w-full max-w-md mx-4 editorial-card p-8 text-center animate-scale-in">
              <Sparkles className="w-8 h-8 text-primary mx-auto mb-4 opacity-90" aria-hidden />
              <h2 className="font-serif font-medium text-cream text-2xl mb-3">{tx("Your window closed")}</h2>
              <p className="text-sm text-muted-foreground mb-8 leading-relaxed">
                {tx("Time's up — add more minutes to keep the date going.")}
              </p>
              <div className="flex flex-col gap-3">
                {tryRoom && (
                  <button type="button" className="btn-primary w-full py-3 rounded-full" onClick={() => openSheet("upgrade")}>
                    {tx("Upgrade this date")}
                  </button>
                )}
                <button type="button" className="btn-primary w-full py-3 rounded-full" onClick={() => openSheet("time")}>
                  {tx("Add more time")}
                </button>
                <button type="button" className="btn-primary w-full py-3 rounded-full" onClick={() => navigate(`/room/${roomId}/recap`)}>
                  {tx("View recap")}
                </button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-cream transition py-2"
                  onClick={() => navigate(leaveTo)}
                >
                  {tx("Back to rooms")}
                </button>
              </div>
            </div>
          </div>
        )}
      </PageShell>
    );
}

export default function LiveRoom() {
  useLang();
  const { id: roomId } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  // Stamp "you were here" on ENTERING the room, not on tapping a tile.
  // The stamp used to be written by the rooms list, so it only recorded the
  // one way in: arrive by invite link, by the pre-room's Rejoin, or by the
  // continue card, and the room you just spent an hour in left no trace and
  // did not come back to the top of your list.
  useEffect(() => {
    if (roomId) markRoomVisited(roomId);
  }, [roomId]);
  const [identity, setIdentity] = useState<RoomIdentity | null>(null);
  const [resolving, setResolving] = useState(true);
  const [roomPackage, setRoomPackage] = useState<RoomPackage | null>(null);
  // The package the page last showed, so a refresh can tell "just unlocked".
  const packageRef = useRef<RoomPackage | null>(null);
  useEffect(() => {
    packageRef.current = roomPackage;
  }, [roomPackage]);
  const [curatedActivityIds, setCuratedActivityIds] = useState<CuratableActivityId[]>([]);
  const [maxParticipants, setMaxParticipants] = useState(2);
  const [chaperonEnabled, setChaperonEnabled] = useState(false);
  const [chaperonAnnouncements, setChaperonAnnouncements] = useState<ChaperonAnnouncement[]>([]);

  const slot = params.get("slot") || "a";
  const participantId = params.get("participant_id") || undefined;
  const urlName = params.get("name") || undefined;
  const urlExpiresAt = params.get("expires_at") || null;
  const timePurchased = params.get("time_purchased") === "1";
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(urlExpiresAt);

  useEffect(() => {
    setSessionExpiresAt(urlExpiresAt);
  }, [urlExpiresAt]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const session = authClient.getSession();
      if (cancelled) return;

      if (session) {
        const u = session.user;
        // Published to the whole room, so never "You": that is a
        // rendering choice for whoever is reading, and as an identity
        // it reached everyone else as the label for a real person.
        const name = urlName || u.display_name || u.email?.split("@")[0] || SOMEONE;
        // Signed-in users authorise LiveKit + durable writes via their token,
        // so no participant_id is needed; the host is slot "a".
        setIdentity({
          senderId: u.id,
          slot,
          participantId: undefined,
          isHost: !participantId,
          canPersist: true,
          displayName: name,
          photoUrl: u.photo_url ?? null,
        });
      } else if (participantId) {
        // Anonymous guest from the lobby join.
        setIdentity({
          senderId: `guest-${participantId}`,
          slot,
          participantId,
          isHost: false,
          canPersist: false,
          displayName: urlName || "Guest",
          photoUrl: null,
        });
      } else {
        navigate(`/auth?next=${encodeURIComponent(`/room/${roomId ?? ""}`)}`, { replace: true });
        return;
      }
      setResolving(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId, slot, participantId, urlName, navigate]);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;

    const cached = getRoomPlan(roomId);
    if (cached) {
      setRoomPackage(cached.package);
      setCuratedActivityIds(cached.curatedActivityIds);
      if (cached.maxParticipants) {
        setMaxParticipants(cached.maxParticipants);
      }
    }

    void (async () => {
      try {
        const exp = await getRoomExperienceApi(roomId, participantId);
        if (cancelled) return;
        if (exp.room_kind === "squad") {
          // Between nights a squad room has no call: send people to the
          // room's own page (keeping ?squad_purchased from a card payment).
          const nights = await getSquadNights(roomId).catch(() => null);
          if (!cancelled && nights && !nights.active_night) {
            navigate(`/squad/room/${roomId}${window.location.search}`, { replace: true });
            return;
          }
        }
        const plan = saveRoomPlanFromServer(roomId, exp);
        setRoomPackage(plan.package);
        setCuratedActivityIds(plan.curatedActivityIds);
        setChaperonEnabled(exp.chaperon_enabled === true);
        setChaperonAnnouncements(exp.chaperon_announcements ?? []);
        if (plan.maxParticipants) {
          setMaxParticipants(plan.maxParticipants);
        }
        if (exp.expires_at) {
          setSessionExpiresAt(exp.expires_at);
        }
      } catch {
        /* fall back to cached plan or empty until host data loads */
      }
    })();

    // Keep timer, menu and package in step with the server. A Try room
    // that someone paid for opens up for everyone here, with a word on it.
    const refresh = () => {
      void getRoomExperienceApi(roomId, participantId)
        .then((exp) => {
          if (cancelled) return;
          if (exp.expires_at) {
            setSessionExpiresAt(exp.expires_at);
          }
          setChaperonAnnouncements(exp.chaperon_announcements ?? []);
          const plan = saveRoomPlanFromServer(roomId, exp);
          const was = packageRef.current;
          if (was && isTryPackage(was) && !isTryPackage(plan.package)) {
            toast.success(tx("You've unlocked the full room. Every game is open."));
          }
          packageRef.current = plan.package;
          setRoomPackage(plan.package);
          setCuratedActivityIds(plan.curatedActivityIds);
        })
        .catch(() => undefined);
    };
    const poll = window.setInterval(refresh, 15_000);
    window.addEventListener(ROOM_PLAN_CHANGED, refresh);

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.removeEventListener(ROOM_PLAN_CHANGED, refresh);
    };
  }, [roomId, participantId, navigate]);

  useEffect(() => {
    if (!roomId || !timePurchased) return;
    let cancelled = false;
    void (async () => {
      try {
        const exp = await getRoomExperienceApi(roomId, participantId);
        if (cancelled) return;
        if (exp.expires_at) {
          setSessionExpiresAt(exp.expires_at);
          toast.success(tx("Extra time added — enjoy your date."));
        }
      } catch {
        /* webhook may still be processing */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId, participantId, timePurchased]);

  if (!roomId) return <Loading label={tx("Reconnecting…")} />;
  if (resolving || !identity) return <Loading label={tx("Opening the door…")} />;

  return (
    <RoomSessionProvider
      roomId={roomId}
      identity={identity}
      roomPackage={roomPackage}
      curatedActivityIds={curatedActivityIds}
      maxParticipants={maxParticipants}
    >
      <RoomCustomizationProvider>
        <ChaperonProvider enabled={chaperonEnabled}>
         <CallPeersProvider>
          <SquadStageProvider>
          <RoomShell
            expiresAt={sessionExpiresAt}
            onExpiresAtChange={setSessionExpiresAt}
            isHost={identity.isHost}
            roomId={roomId}
            roomPackage={roomPackage}
            curatedActivityIds={curatedActivityIds}
          />
          <ChaperonMount />
          <ChaperonAnnounceBadge initial={chaperonAnnouncements} />
          </SquadStageProvider>
         </CallPeersProvider>
        </ChaperonProvider>
      </RoomCustomizationProvider>
    </RoomSessionProvider>
  );
}
