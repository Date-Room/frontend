import { tx, txMark, useLang } from "@/i18n/tx";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RoomContext } from "@livekit/components-react";
import { CameraDropup, MicDropup, SquadLayoutMenu } from "@/components/DeviceMenu";
import { SeatRequestsBanner } from "@/components/squad/SeatRequestsBanner";
import { JoinRequestsAlert } from "@/components/squad/JoinRequests";
import { GUEST_HIDDEN_ACTIVITIES, isSquadGuest } from "@/lib/squadGuests";
import { createPortal } from "react-dom";
import {
  RotateCw,
  LayoutGrid,
  X,
  Columns2,
  PictureInPicture2,
  Video,
  Sparkles,
  StickyNote,
  BookOpen,
  HelpCircle,
  ArrowLeftRight,
  Heart,
  Lightbulb,
  Dice5,
  Trash2,
  BarChart3,
  PlayCircle,
  Headphones,
  MessageCircle,
  DoorOpen,
  Gamepad2,
  ChevronLeft,
  ChevronRight,
  Pin,
  Settings,
  Salad,
  Pointer,
  MessageSquareQuote,
  VenetianMask,
  Coffee,
  Timer,
  Mic,
  MicOff,
  VideoOff,
  Phone,
  PhoneOff,
  type LucideIcon,
  Loader2,
  Check,
  ShieldCheck,
} from "lucide-react";
import { RoomVideo } from "@/components/RoomVideo";
import type { GroupLayout } from "@/components/squad/GroupStage";
import {
  TABLE_BIG_QUERY,
  TABLE_CENTRE,
  TABLE_CENTRE_BIG,
  TABLE_QUERY,
  squadHereLine,
  tableFaceShare,
} from "@/lib/squadCall";
import { SQUAD_GAMES, SQUAD_GAME_IDS, isSquadGame } from "@/lib/squadGames";
import { useSquadStage } from "@/context/SquadStageContext";
import {
  callVariant,
  isSidePane,
  useCallLayout,
} from "@/lib/callLayout";
import {
  ActivityHelp,
  GameIntro,
  hasActivityHelp,
  hasSeenGameIntro,
  markGameIntroSeen,
  shouldShowGameIntro,
} from "@/components/ActivityHelp";
import { RoomAmbianceSheet } from "@/components/RoomAmbianceSheet";
import { useRoomThemePicker } from "@/hooks/useRoomThemePicker";
import { useHelpNow } from "@/lib/activityHelpNow";
import { MusicPlayerBar, MusicRoomProvider } from "@/components/MusicRoom";
import { ActivityBoundary } from "@/components/RoomErrorBoundary";
import { useRoomSession } from "@/context/RoomSessionContext";
import { ACTIVITY_TILES } from "@/lib/activityTiles";
import { useBottomBarHeight } from "@/lib/bottomBar";
import { useVideoOrientation } from "@/lib/videoOrientation";
import { useMediaQuery, useWideViewport } from "@/lib/viewport";
import { SquadClock } from "@/components/squad/SquadClock";
import { PartyRow } from "@/components/ActivityParties";
import { activeActivityIds, amIn, partiesFrom } from "@/lib/activityParties";
import { useChaperonController } from "@/context/ChaperonContext";
import { ChaperonSeam } from "@/components/ChaperonSeam";
import { CHAT_OPEN_EVENT, ChatDrawer } from "@/components/ChatDrawer";
import { ActivityInvite, inviteChime } from "@/components/ActivityInvite";
import { ChatToast } from "@/components/ChatToast";
import { ChatTicker, tickerLines, usePresenceNames } from "@/components/squad/ChatTicker";
import { useChatRoom } from "@/context/ChatContext";
import {
  INITIAL_INVITE_STATE,
  inviteHeadline,
  niceActivityName,
  inviteReducer,
  isInvitable,
  pendingInvite,
  starterStatus,
} from "@/lib/activityInvite";
import { useActivitySession } from "@/hooks/useActivitySession";
import { useFridgeNoteClock } from "@/hooks/useFridgeNoteClock";
import { PinnedVisionCard } from "@/components/PinnedVisionCard";
import { VisionLightbox } from "@/components/VisionLightbox";
import { backgroundMoodLabel } from "@/lib/roomAmbiance";
import {
  parseFridgeNotes,
  liveFridgeNotes,
  parseVisionBoard,
  pickVisionGradient,
  visionMediaType,
  type FridgeNote,
  type VisionBoardItem,
} from "@/lib/roomWalls";
import { partnerLine } from "@/lib/partnerLine";
import { cn } from "@/lib/utils";

/** Two-level launcher categories — mirrors the mobile activity menu.
 *  Single-item categories stage directly (see pickCategory); multi-item
 *  ones drill in. */
const CATEGORIES: { id: string; label: string; icon: LucideIcon; itemIds: string[] }[] = [
  {
    id: "room",
    label: txMark("Room"),
    icon: DoorOpen,
    itemIds: ["vision_board", "fridge_notes", "bookshelf", "room_details"],
  },
  {
    id: "games",
    label: txMark("Games"),
    icon: Gamepad2,
    itemIds: ["questions", "this_or_that", "the_36", "2_truths", "truth_or_dare", "one_has_to_go", "pick_a_door", "rank_it", "guacamole", ...SQUAD_GAME_IDS],
  },
  { id: "watch", label: txMark("Watch"), icon: PlayCircle, itemIds: ["watch"] },
  { id: "music", label: txMark("Music"), icon: Headphones, itemIds: ["dj"] },
];

/** Games made for two. A squad room doesn't offer them: "5 picks left
 *  between you" makes no sense to a table of five. */
const DATE_GAME_IDS = new Set(["questions", "this_or_that", "the_36", "2_truths", "truth_or_dare", "one_has_to_go", "pick_a_door", "rank_it", "guacamole"]);

/** Partner-action → notifier copy + which stage item to open. Maps the raw
 *  activity_id (as broadcast) to a friendly line and the stage target. */
const NOTIF: Record<string, { verb: string; target: string }> = {
  dj: { verb: txMark("played a song"), target: "dj" },
  watch: { verb: txMark("started a video"), target: "watch" },
  vision_board: { verb: txMark("added a dream"), target: "vision_board" },
  pinned_note: { verb: txMark("left a note"), target: "fridge_notes" },
  bookshelf: { verb: txMark("added to the shelf"), target: "bookshelf" },
  // Bookshelf persists under the legacy activity_id "fridge".
  fridge: { verb: txMark("added to the shelf"), target: "bookshelf" },
  questions: { verb: txMark("is playing Questions"), target: "questions" },
  this_or_that: { verb: txMark("is playing This or That"), target: "this_or_that" },
  guacamole: { verb: txMark("fired up Guacamole Panic"), target: "guacamole" },
  the_36: { verb: txMark("is playing The 36"), target: "the_36" },
  "2_truths": { verb: txMark("is playing Two Truths"), target: "2_truths" },
  truth_or_dare: { verb: txMark("is playing Truth or Dare"), target: "truth_or_dare" },
  one_has_to_go: { verb: txMark("is playing One Has To Go"), target: "one_has_to_go" },
  pick_a_door: { verb: txMark("is playing Pick a Door"), target: "pick_a_door" },
  rank_it: { verb: txMark("is playing Rank It"), target: "rank_it" },
};
/** Chatty sync events that shouldn't pop a notification. */
const NOTIF_NOISY = new Set(["tick", "seek", "cursor", "typing", "presence", "pause", "sync", "sync_request"]);

/** Lucide equivalents of the mobile activity-menu icons (Material) — keeps
 *  the two clients visually consistent (no ad-hoc emojis). */
const ITEM_ICONS: Record<string, LucideIcon> = {
  vision_board: Sparkles,
  fridge_notes: StickyNote,
  bookshelf: BookOpen,
  questions: HelpCircle,
  this_or_that: ArrowLeftRight,
  the_36: Heart,
  "2_truths": Lightbulb,
  truth_or_dare: Dice5,
  one_has_to_go: Trash2,
  pick_a_door: DoorOpen,
  rank_it: BarChart3,
  guacamole: Salad,
  most_likely: Pointer,
  who_said_it: MessageSquareQuote,
  imposter: VenetianMask,
  spill_tea: Coffee,
  heads_up: Timer,
  watch: PlayCircle,
  dj: Headphones,
  chat: MessageCircle,
  room_details: Settings,
};




/** One-line taglines for the drilled-in list rows — mirror the mobile menu. */
const ITEM_TAGLINES: Record<string, string> = {
  vision_board: txMark("The life you're building."),
  fridge_notes: txMark("Sticky notes for you two."),
  bookshelf: txMark("Books, links, things to watch."),
  questions: txMark("Draft topics. The night escalates."),
  this_or_that: txMark("Pick fast. Call theirs."),
  the_36: txMark("The 36 questions, without the homework."),
  "2_truths": txMark("Press one. Stake your call."),
  truth_or_dare: txMark("They deal. You deliver. Warm to Bare."),
  one_has_to_go: txMark("Cut one. Guess theirs. Defend it."),
  pick_a_door: txMark("Choose blind. Answer what's behind it."),
  rank_it: txMark("Order five things. Compare priorities."),
  guacamole: txMark("Fast fingers, hidden bowls, loud sabotage."),
  watch: txMark("Sync up something to watch."),
  dj: txMark("Take turns picking the soundtrack."),
  chat: txMark("Side chat while you play."),
  room_details: txMark("Invite, theme & background."),
};

function itemTagline(id: string): string | undefined {
  const squad = SQUAD_GAMES[id as keyof typeof SQUAD_GAMES];
  if (!squad) return tx(ITEM_TAGLINES[id]);
  return tx("{{mood}}. {{line}} {{min}}+ players.", { mood: tx(squad.mood), line: tx(squad.line), min: squad.min });
}

export type StageItem = {
  id: string;
  title: string;
  icon: string;
  /** Walls (Vision Board / Fridge / Bookshelf) group first in the launcher. */
  isWall?: boolean;
};

/** How much wider than tall the stage group sits, before the ceiling. */
const STAGE_WIDTH_RATIO = 1.32;

/** Gap between the detached bar and the card (Tailwind `gap-2`). */
const STAGE_GAP = 8;

const EDGE = 12;
const TOP_PAD = 68;
const BOTTOM_PAD = 96;
// Desktop call window: large, freely resizable/draggable.
const PORTRAIT = { w: 336, h: 576 };
const LANDSCAPE = { w: 576, h: 336 };
// Phone default: a compact corner window so the activity stays usable; the
// call enlarges to (near) full-width only when the user taps expand. Sized
// to hold the control row without covering the whole stage.
const COMPACT_PORTRAIT = { w: 168, h: 252 };
const COMPACT_LANDSCAPE = { w: 252, h: 168 };
// Phone + an activity on the stage: the call tucks into a small bubble in
// the TOP corner. Live-tested complaint — "the video is too large and
// blocks activity" — because the compact window docked bottom-right, which
// is exactly where every game puts its controls (the four cook buttons,
// the This-or-That halves, every Next round).
const COMPACT_BUBBLE = { w: 96, h: 96 };
// Desktop pair bubble: their face as a 128px circle, yours as a small one
// on its lower-right shoulder — the box is wide enough for the overhang.
const PAIR_BUBBLE = { w: 156, h: 128 };
// Watch fullscreen, opened from the bubble: a small 16:9 tile over the film.
const FS_TILE = { w: 384, h: 216 };
// Fullscreen insets: no app header above, and the player's control bar
// lives along the bottom.
const FS_EDGE = 16;
const FS_BOTTOM_PAD = 88;
// Below this pane width the two faces stack instead of sitting side by side.
// Desktop call layout (side by side with a draggable divider, or the pair
// bubble) lives in lib/callLayout so the top-bar switcher shares it.
/** Default size is the biggest; drag-resize shrinks down to 2/3 of it. */
const MIN_SCALE = 2 / 3;
/** A call that couldn't start: one line and a button, clear of the cards. */
const TROUBLE = { w: 188, h: 92 };
type Corner = "nw" | "ne" | "sw" | "se";

/** True on phone-width / touch viewports — drives the compact call layout. */
function useCompactViewport(): boolean {
  const [compact, setCompact] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const on = () => setCompact(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return compact;
}

/**
 * The Our Room "stage" — a Vision-Board-sized card that mounts the chosen
 * activity/wall, an app dock below the card (Room / Games / Watch / Music / Chat),
 * and call video (desktop: a resizable side pane or a floating pair bubble,
 * the person's choice; smaller screens: draggable PiP; phones: bubble).
 * The last thing staged persists per room.
 */
/** Staged things you watch or listen to: a squad gets the couch row of
 *  faces under them. Games get bubbles instead. */
const WATCHING_IDS = new Set(["watch", "music", "dj"]);

export function RoomStage({
  roomId,
  items,
  renderContent,
  partnerStatus,
  partnerName = tx("Your partner"),
  partnerPhotoUrl = null,
  partnerInRoom = false,
  partnerInCall = false,
  partnerPresent = false,
  callActive,
  arrival = false,
  onCallIn,
  onLeaveCall,
  squad = false,
  squadNames = [],
}: {
  roomId: string;
  items: StageItem[];
  renderContent: (id: string, launch: (id: string) => void) => ReactNode;
  partnerStatus: string;
  partnerName?: string;
  partnerPhotoUrl?: string | null;
  partnerInRoom?: boolean;
  partnerInCall?: boolean;
  partnerPresent?: boolean;
  callActive: boolean;
  /** The call was started by the partner arriving (Together rooms): the
   *  window eases in and the video offers "Say hi" (mic joins muted). */
  arrival?: boolean;
  onCallIn: () => void;
  onLeaveCall: () => void;
  /** Squad night: group call; with nothing on stage the call IS the stage. */
  squad?: boolean;
  /** Squad: names of the others here right now (for the top bar). */
  squadNames?: string[];
}) {
  useLang();
  // The lobby is the neutral default: nothing preloaded, nothing presumed.
  const fallback =
    items.find((i) => i.id === "lobby")?.id ?? items.find((i) => i.isWall)?.id ?? items[0]?.id ?? "";
  const [staged, setStaged] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(`dr:stage2:${roomId}`);
      return saved && items.some((i) => i.id === saved) ? saved : fallback;
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`dr:stage2:${roomId}`, staged);
    } catch {
      /* ignore */
    }
  }, [roomId, staged]);

  // Each person browses activities on their own — the staged item is local
  // (cached per room in localStorage), NOT shared. Partner actions surface via
  // the notifier on the Activities button instead.
  const commitStage = useCallback((id: string) => setStaged(id), []);


  const [helpOpen, setHelpOpen] = useState(false);
  /** Pre-game intro — shown the FIRST time you open an activity. After that
   *  the ? in the stage header is the way back to it. */
  const [introOpen, setIntroOpen] = useState(false);
  // The ? button pulses briefly when the game's "right now" step changes —
  // a reminder of where help lives at exactly the moments its answer is new.
  const helpSnap = useHelpNow(staged);
  const [helpPulse, setHelpPulse] = useState(false);
  const prevStepRef = useRef<number | null>(null);
  useEffect(() => {
    const step = helpSnap?.step ?? null;
    if (step != null && prevStepRef.current != null && step !== prevStepRef.current) {
      setHelpPulse(true);
      const t = window.setTimeout(() => setHelpPulse(false), 2600);
      prevStepRef.current = step;
      return () => window.clearTimeout(t);
    }
    prevStepRef.current = step;
  }, [helpSnap?.step]);
  // Pre-game intro: learn the flow before your first go at a game. Once it
  // has been read and dismissed, opening the game drops you straight in —
  // the ? button in the stage header reopens the same card any time.
  useEffect(() => {
    setHelpOpen(false);
    setIntroOpen(shouldShowGameIntro(staged) && !hasSeenGameIntro(staged));
  }, [staged]);

  /** Close the intro and don't open it for this game again. Both exits count:
   *  reading the card is what "seen" means, whether you then start or step
   *  back out. */
  const dismissIntro = useCallback(() => {
    if (staged) markGameIntroSeen(staged);
    setIntroOpen(false);
  }, [staged]);
  // Two-level launcher (mirrors mobile): null = category list, else drilled in.
  const [catId, setCatId] = useState<string | null>(null);

  // Dynamic-island notifier: partner actions expand the Activities button into
  // a tappable notice for ~3s, then it settles back. (Activities are per-user,
  // so this is how you learn your partner did something.)
  const room = useRoomSession();

  // Tell the room what I have open.
  //
  // Browsing is private, but WHERE SOMEONE IS is not: a room is not one
  // thing everybody does together, and two people in a game while a
  // third puts a film on could not see any of that. Mobile reads this
  // off presence to list what is going on; without web publishing it
  // too, anyone on a laptop shows up as idle in the room while they
  // are plainly in the middle of something.
  /** What this tab has open — the lobby is the room itself, not an
   *  activity. Published as my presence, and also the local truth that
   *  stops the room inviting me into something I am already in before
   *  my own echo has come back. */
  const openHere = staged && staged !== "lobby" ? staged : null;
  const setPresence = room.setPresence;
  useEffect(() => {
    // The lobby is "in the room itself", which is not an activity.
    setPresence({ activity_id: openHere });
  }, [openHere, setPresence]);
  // Somebody opened something: a notice, then a mark that stays.
  //
  // A toast you miss is the same as no toast at all, and a room where
  // people take sides needs the opposite of that — the invitation is
  // worth ten seconds, and after it goes the fact that something is
  // still going on has to remain visible, or the only way to find out
  // is to go looking.
  const parties = useMemo(
    () => partiesFrom(room.presence, room.senderId),
    [room.presence, room.senderId],
  );
  const joinable = useMemo(
    () =>
      parties.filter(
        (party) => !amIn(room.presence, party.activityId, room.senderId, openHere),
      ),
    [parties, room.presence, room.senderId, openHere],
  );
  /** Something is going on that I am not in: the mark that lingers. */
  const somethingOn = joinable.length > 0;

  /** Activities this tab has already seen begin. Keyed on the activity
   *  RUNNING, never on it being joinable by me — see below. */
  const announced = useRef<Set<string>>(new Set());
  const running = useMemo(() => activeActivityIds(room.presence), [room.presence]);
  useEffect(() => {
    // Only a fresh start is news.
    //
    // "Fresh" means nobody had this open and now somebody does — not
    // "it became joinable for me", which is what this used to track.
    // Those come apart constantly: somebody steps out of a game for a
    // second and back; I join and leave; the last other player drops
    // while the game carries on. Each of those flipped joinability and
    // re-armed the notice for a game that had been running all along,
    // so the room kept announcing the same game over and over.
    //
    // So the set forgets an activity only when it is genuinely empty,
    // and a party still gets filtered for whether I am in it before
    // anything is shown.
    for (const id of [...announced.current]) if (!running.has(id)) announced.current.delete(id);
    const fresh = joinable.find((party) => !announced.current.has(party.activityId));
    if (!fresh) return;
    announced.current.add(fresh.activityId);
    const who = fresh.people[0]?.displayName?.split(" ")[0] ?? "Someone";
    const what =
      items.find((i) => i.id === fresh.activityId)?.title ?? fresh.activityId;
    setNotif({
      id: Date.now(),
      text: tx("{{who}} is in {{what}} — join in", { who, what }),
      target: fresh.activityId,
    });
    window.clearTimeout(notifTimer.current);
    // Ten seconds: long enough to notice and act on, short enough that
    // it is not sitting over the room.
    notifTimer.current = window.setTimeout(() => setNotif(null), 10_000);
  }, [joinable, running, items]);

  const chaperon = useChaperonController();
  // Tell the chaperon what is on stage, so each whisper is stored with the
  // activity it landed in.
  const noteChaperonActivity = chaperon?.noteActivity;
  useEffect(() => {
    noteChaperonActivity?.(staged || null);
  }, [noteChaperonActivity, staged]);

  // Game-channel connection state — NOT the video call, which is a separate
  // LiveKit connection that survives networks this WebSocket doesn't. Shown
  // after a short grace so quick blips don't flicker, and followed by a
  // brief "caught up" so the player knows the game re-synced (live-tested
  // gap: taps into a void with no indication why).
  const [channelStatus, setChannelStatus] = useState(room.channel.status);
  useEffect(() => room.channel.onStatus(setChannelStatus), [room.channel]);
  const [linkDown, setLinkDown] = useState(false);
  const [caughtUp, setCaughtUp] = useState(false);
  useEffect(() => {
    if (channelStatus === "subscribed") {
      setLinkDown((was) => {
        if (was) {
          setCaughtUp(true);
          window.setTimeout(() => setCaughtUp(false), 2200);
        }
        return false;
      });
      return;
    }
    const t = window.setTimeout(() => setLinkDown(true), 1500);
    return () => window.clearTimeout(t);
  }, [channelStatus]);
  const { current: themeMood, open: themeOpen, setOpen: setThemeOpen, pick: pickTheme, busy: themeBusy } =
    useRoomThemePicker();
  // Room theming used to sit permanently on top of the stage. It belongs
  // with the room's settings, not over every activity, so Room info opens it.
  useEffect(() => {
    const open = () => setThemeOpen(true);
    window.addEventListener("dr:room:open-theme", open);
    return () => window.removeEventListener("dr:room:open-theme", open);
  }, [setThemeOpen]);

  const [notif, setNotif] = useState<{ id: number; text: string; target: string } | null>(null);

  const stagedRef = useRef(staged);
  stagedRef.current = staged;

  // ── "JJ started X, join them?" ─────────────────────────────────────────
  // Where the partner is (from their `stage` broadcasts, or their activity
  // events as a fallback for clients that don't send `stage`), reduced into
  // one actionable invite. See lib/activityInvite.ts for the rules.
  const [invite, dispatchInvite] = useReducer(inviteReducer, INITIAL_INVITE_STATE);
  const openedAtRef = useRef<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // Tell the partner what I opened (null = a wall, the lobby, or settings).
  // Re-sent on reconnect and when the partner arrives, so a late joiner
  // still gets invited into a game I'm already sitting in.
  const partnerPresentRef = useRef(partnerPresent);
  useEffect(() => {
    openedAtRef.current = isInvitable(staged) ? Date.now() : null;
    setNowTick(Date.now());
    void room.channel.broadcast("stage", {
      activity_id: isInvitable(staged) ? staged : null,
      from: room.senderId,
      name: room.displayName,
      at: new Date().toISOString(),
    });
  }, [staged, room.channel, room.senderId, room.displayName]);
  useEffect(() => {
    const rose = partnerPresent && !partnerPresentRef.current;
    partnerPresentRef.current = partnerPresent;
    if (!partnerPresent) {
      dispatchInvite({ type: "partner_left" });
      return;
    }
    if (rose && isInvitable(stagedRef.current)) {
      void room.channel.broadcast("stage", {
        activity_id: stagedRef.current,
        from: room.senderId,
        name: room.displayName,
        at: new Date().toISOString(),
      });
    }
  }, [partnerPresent, room.channel, room.senderId, room.displayName]);
  useEffect(() => {
    if (channelStatus !== "subscribed" || !isInvitable(stagedRef.current)) return;
    void room.channel.broadcast("stage", {
      activity_id: stagedRef.current,
      from: room.senderId,
      name: room.displayName,
      at: new Date().toISOString(),
    });
  }, [channelStatus, room.channel, room.senderId, room.displayName]);
  // The "Inviting JJ…" chip on the starter's side times out on its own.
  useEffect(() => {
    if (openedAtRef.current == null) return;
    const t = window.setTimeout(() => setNowTick(Date.now()), 46_000);
    return () => window.clearTimeout(t);
  }, [staged, nowTick]);
  const inviteId = pendingInvite(invite, staged);
  const lastChimedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!inviteId) {
      lastChimedRef.current = null;
      return;
    }
    if (lastChimedRef.current === inviteId) return;
    lastChimedRef.current = inviteId;
    inviteChime();
  }, [inviteId]);
  const declineInvite = useCallback(() => dispatchInvite({ type: "decline" }), []);

  // ── Chat: a drawer over the room, not a stage activity ────────────────
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setChatOpen(true);
    window.addEventListener(CHAT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(CHAT_OPEN_EVENT, onOpen);
  }, []);
  const chat = useChatRoom();
  const chatUnread = chat?.unread ?? 0;
  const [inviterName, setInviterName] = useState<string | null>(null);
  const [chatToast, setChatToast] = useState<{ id: string; text: string; from: string } | null>(null);
  const lastIncomingId = chat?.lastIncoming?.id ?? null;
  // Squads: who said it (a date only has the one partner).
  const presenceName = usePresenceNames(room.presence);
  // Set below, once the layout is known: the ticker under the film already
  // shows the line, so no toast (or chime) over the film.
  const chatTickerRef = useRef(false);
  useEffect(() => {
    const m = chat?.lastIncoming;
    if (!m || !lastIncomingId) return;
    if (chatOpenRef.current || chatTickerRef.current) return;
    setChatToast({ id: m.id, text: m.text, from: m.from_user_id });
    // Chat is how you reach someone when the mic or speakers are gone, so
    // the arrival is audible whenever the panel isn't open (not only in a
    // background tab).
    inviteChime(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastIncomingId]);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  useEffect(() => {
    if (chatOpen) setChatToast(null);
  }, [chatOpen]);
  const dismissChatToast = useCallback(() => setChatToast(null), []);

  const notifTimer = useRef<number | undefined>(undefined);
  // Ids removed via the delete broadcast — dropped from pinned cards instantly.
  const [removedVisionIds, setRemovedVisionIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const off = room.channel.onBroadcast((e) => {
      if (e.kind === "vision_removed") {
        const id = (e.payload as { id?: string }).id;
        if (id) setRemovedVisionIds((prev) => new Set(prev).add(id));
        return;
      }
      if (e.kind === "customize") {
        // Partner changed the room's look — announce it so a background
        // swap reads as a deliberate gesture, not a glitch.
        const d = e.payload as { background_id?: string; from?: string; by?: string };
        if (d.from === room.senderId) return; // don't notify my own change
        const label = backgroundMoodLabel(d.background_id ?? null);
        const who = d.by?.trim() || partnerName;
        setNotif({ id: Date.now(), text: tx("{{who}} set the room to {{label}}", { who, label }), target: "room_details" });
        window.clearTimeout(notifTimer.current);
        notifTimer.current = window.setTimeout(() => setNotif(null), 3400);
        return;
      }
      if (e.kind === "stage") {
        const d = e.payload as { activity_id?: string | null; from?: string; name?: string; at?: string };
        if (d.from === room.senderId) return;
        const at = d.at ? Date.parse(d.at) || Date.now() : Date.now();
        // A squad has more than one "partner": the invite names whoever opened it.
        if (d.activity_id && d.name?.trim()) setInviterName(d.name.trim());
        dispatchInvite({ type: "stage", id: d.activity_id ?? null, at });
        return;
      }
      if (e.kind !== "activity") return;
      const d = e.payload as { activity_id?: string; type?: string; user_id?: string };
      if (!d.activity_id || d.user_id === room.senderId) return;
      if (d.type && NOTIF_NOISY.has(d.type)) return;
      const meta = NOTIF[d.activity_id];
      if (!meta) return;
      // Joinable activities get the invite card instead of the dock pill.
      if (isInvitable(meta.target)) {
        dispatchInvite({ type: "activity", id: meta.target, eventType: d.type, at: Date.now() });
        return;
      }
      // Already viewing that activity — no need to nudge me to open it.
      if (meta.target === stagedRef.current) return;
      setNotif({ id: Date.now(), text: `${partnerName} ${tx(meta.verb)}`, target: meta.target });
      window.clearTimeout(notifTimer.current);
      notifTimer.current = window.setTimeout(() => setNotif(null), 3400);
    });
    return () => {
      off();
      window.clearTimeout(notifTimer.current);
    };
  }, [room.channel, room.senderId, partnerName]);
  const compact = useCompactViewport();
  const wide = useWideViewport();
  const [callLayout, chooseCallLayout] = useCallLayout();
  // Watch's native fullscreen only paints its own subtree, so while it is
  // up the call must float over it regardless of the chosen desktop mode.
  const [watchFullscreen, setWatchFullscreen] = useState(false);
  /** Desktop fullscreen override: pair bubble by default, one tap for a tile. */
  const fsOverlay = wide && watchFullscreen;
  const [fsExpanded, setFsExpanded] = useState(false);
  // An activity (not the lobby or room settings) owns the stage.
  const activityStaged = Boolean(staged) && staged !== "lobby" && staged !== "room_details";
  /** Squad night, nothing on stage: the call fills the stage (the hang-out grid). */
  const squadHangout = squad && callActive && !activityStaged && !watchFullscreen;
  /** Squad night with something on stage: the call becomes a row of faces
   *  under it (the couch for films and music, bubbles for games). */
  const squadCouch = squad && callActive && activityStaged && !watchFullscreen;
  /** A squad game on stage: the stage splits into the game and the faces,
   *  and the faces follow the game's cue (SquadStageContext). */
  const squadStage = useSquadStage();
  const squadGameStaged = squadCouch && isSquadGame(staged);
  const cueMode = squadGameStaged ? (squadStage?.cue?.mode ?? "reading") : null;
  /** Laptops: a squad game is a table. The game sits in a middle column and
   *  the call puts everyone's seat down both sides (GroupStage). */
  const tableWide = useMediaQuery(TABLE_QUERY);
  const bigCentre = useMediaQuery(TABLE_BIG_QUERY);
  const table = squadGameStaged && tableWide;
  const tableCentre = bigCentre ? TABLE_CENTRE_BIG : TABLE_CENTRE;
  const tableShare = tableFaceShare(cueMode, Boolean(squadStage?.cue?.focus));

  /**
   * Somebody is on the call and I am not: a notice, once.
   *
   * George: "The notice on web that someone has joined the call, it
   * should be swipe-to-dismiss like any other toast. Instead it stays
   * there and asks me to join. It doesn't even auto-dismiss."
   *
   * The stage's call button is a CONTROL and stays put — that is how
   * you join whenever you like. What was missing was the notice: the
   * thing that says somebody just picked up, gets out of the way on
   * its own, and can be pushed away sooner. Raised once per call: when
   * the call empties the latch resets, so the next one is announced
   * again and a dismissed notice does not come straight back.
   */
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const toldOfCall = useRef(false);
  const callerName = squad
    ? (squadStage?.inCall ?? []).filter((id) => id !== room.senderId).map(presenceName)[0] ?? null
    : partnerInCall
      ? partnerName
      : null;
  useEffect(() => {
    if (!callerName) {
      toldOfCall.current = false;
      setCallNotice(null);
      return;
    }
    // I'm in it, so there is nothing to tell me.
    if (callActive) {
      toldOfCall.current = true;
      setCallNotice(null);
      return;
    }
    if (toldOfCall.current) return;
    toldOfCall.current = true;
    setCallNotice(callerName);
    inviteChime(true);
  }, [callerName, callActive]);
  /** The squad's bar: mute and camera from the call beside Activities and chat. */
  const squadBar = squad && callActive && !watchFullscreen ? (squadStage?.controls ?? null) : null;
  const squadCaret =
    "focus-ring flex h-9 w-7 items-center justify-center rounded-full text-cream/70 hover:bg-white/10 hover:text-cream";
  /** The right-hand call pane is rendered — `side` and `side-pip` both use it. */
  const splitCallLayout =
    callActive && wide && isSidePane(callLayout) && !squadHangout && !squadCouch;
  /** The call renders as the floating window rather than in the pane. */
  const floatingCall = (!splitCallLayout && !squadHangout && !squadCouch) || watchFullscreen;
  /** Squad full-screen film: faces as a column of bubbles down the side. */
  const squadStrip = squad && callActive && watchFullscreen;
  /** Phone, squad night, watching: chat lines run under the film. */
  const squadTicker = squadCouch && WATCHING_IDS.has(staged) && !wide;
  chatTickerRef.current = squadTicker;
  /** Tonight's guest in a squad: the call and games, not the squad's chat
   *  history, fridge or vision board (the server refuses those anyway). */
  const squadGuest = squad && isSquadGuest(roomId);
  const squadGroupLayout: GroupLayout | undefined = squadStrip
    ? "strip"
    : squadGameStaged
      ? "game"
      : squadCouch
      ? WATCHING_IDS.has(staged) && wide
        ? "row-tiles"
        : "row-bubbles"
      : undefined;

  // Orientation drives the capture shape, so the window's frame matches the
  // stream inside it — and so the partner receives the framing you chose.
  // Not part of the layout preference: that is upstream's, above.
  const [orientation, chooseOrientation] = useVideoOrientation();
  const portrait = orientation === "portrait";
  const setPortrait = useCallback(
    (fn: (v: boolean) => boolean) =>
      chooseOrientation(fn(portrait) ? "portrait" : "landscape"),
    [chooseOrientation, portrait],
  );
  // A tablet has the freeform window but not the room for it at full size: it
  // covered half the lobby. It opens at its smallest there.
  const [scale, setScale] = useState(() =>
    typeof window !== "undefined" && window.matchMedia?.("(max-width: 1023px)").matches ? MIN_SCALE : 1,
  );
  // Phones start as a small bubble; expand toggles a large (near-fullscreen)
  // call. Desktop keeps the large window and freeform corner-resize. Lazy
  // init off the viewport so desktop paints large immediately (no flicker).
  const [expanded, setExpanded] = useState(
    () => typeof window === "undefined" || !window.matchMedia("(max-width: 640px)").matches,
  );
  useEffect(() => {
    setExpanded(!compact);
  }, [compact]);
  // Tapping the bubble opens the call properly; staging something else
  // tucks it away again.
  const [callOpen, setCallOpen] = useState(false);
  // Shrunk by hand on a view that doesn't auto-tuck (the lobby, room
  // settings) — phones had no way down from 168x252 at all, which is why
  // "it can only be minimized so much".
  const [manualBubble, setManualBubble] = useState(false);
  useEffect(() => {
    setCallOpen(false);
    setManualBubble(false);
  }, [staged]);
  // On desktop, `float` means the draggable picture-in-picture window — big
  // feed with the other inset in it — not a pair of small round tiles. The
  // bubble is a phone affordance (and the Watch-fullscreen overlay); it was
  // never what "floating" meant on a large screen.
  const bubble = fsOverlay
    ? !fsExpanded
    : wide || squadHangout || squadCouch
      ? false
      : compact && (activityStaged ? !callOpen : manualBubble);
  const pairBubble = bubble && wide;
  const base = fsOverlay
    ? fsExpanded
      ? FS_TILE
      : PAIR_BUBBLE
    : bubble
      ? wide
        ? PAIR_BUBBLE
        : COMPACT_BUBBLE
      : expanded
      ? portrait
        ? PORTRAIT
        : LANDSCAPE
      : portrait
        ? COMPACT_PORTRAIT
        : COMPACT_LANDSCAPE;
  const effScale = compact ? 1 : scale;
  const size = base;
  // A small screen has no room to spare for a picture that isn't there.
  const [callFailed, setCallFailed] = useState(false);
  const troubleOnly = callFailed && !wide && !bubble && !fsOverlay;
  const curW = troubleOnly ? TROUBLE.w : Math.round(size.w * effScale);
  const curH = troubleOnly ? TROUBLE.h : Math.round(size.h * effScale);
  // The squad strip is a column of face bubbles, sized by its contents
  // rather than by `base` — so there is no w×h to keep it on screen with
  // until it has been measured. Measure it and the ordinary drag applies:
  // the strip used to be pinned `end-3 top-3` while still advertising
  // `cursor-grab` and firing `startDrag`, so a drag moved `pos` and the
  // style block then threw it away. A corner that holds the call has to be
  // movable, because the whole reason to put the call in a corner is to see
  // what is underneath it.
  const [stripEl, setStripEl] = useState<HTMLDivElement | null>(null);
  const [stripSize, setStripSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!squadStrip || !stripEl) {
      setStripSize(null);
      return;
    }
    const read = () => setStripSize({ w: stripEl.offsetWidth, h: stripEl.offsetHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(stripEl);
    return () => ro.disconnect();
  }, [squadStrip, stripEl]);
  /** The dragged box: the window's size, or the strip's measured one. */
  const boxW = stripSize?.w ?? curW;
  const boxH = stripSize?.h ?? curH;

  // Categories that actually have staged items available, each carrying its
  // resolved StageItem[] — mirrors the mobile activity menu groupings.
  const availCats = useMemo(
    () =>
      CATEGORIES.map((c) => ({
        ...c,
        items: c.itemIds
          .filter((id) => !(squad && DATE_GAME_IDS.has(id)))
          .filter((id) => !(squadGuest && GUEST_HIDDEN_ACTIVITIES.has(id)))
          .map((id) => items.find((i) => i.id === id))
          .filter((i): i is StageItem => Boolean(i)),
      })).filter((c) => c.items.length > 0),
    [items, squad, squadGuest],
  );
  const activeCat = catId ? availCats.find((c) => c.id === catId) ?? null : null;
  /** The launcher is a floating dropup again, not a resident dock: the stage
   *  keeps the full canvas and the menu is summoned over it. `menuOpen` is
   *  the dropup; `activeCat` is which level it is showing. */
  const [menuOpen, setMenuOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelH, setPanelH] = useState(0);
  useLayoutEffect(() => {
    if (menuOpen && panelRef.current) setPanelH(panelRef.current.scrollHeight);
  }, [menuOpen, catId, availCats]);
  /** Dock category used to open the current activity — powers “back to Games” etc. */
  const [lastCatId, setLastCatId] = useState<string | null>(null);

  function openMenu() {
    setCatId(null);
    setMenuOpen((v) => !v);
  }
  function pickCategory(c: (typeof availCats)[number]) {
    // One thing inside (Watch, Music, Chat): open it. The drill-in list is
    // for choosing between things, and a list of one is just a second tap.
    if (c.items.length === 1) {
      // No list to return to either — Back goes to the lobby, not to a
      // drill-in of one tile.
      setLastCatId(null);
      commitStage(c.items[0].id);
      setCatId(null);
      setMenuOpen(false);
      return;
    }
    setCatId(c.id);
  }
  function pickItem(id: string) {
    if (activeCat) setLastCatId(activeCat.id);
    commitStage(id);
    setMenuOpen(false);
    setCatId(null);
  }

  /** Back always means "out of this activity", since the menu is no longer
   *  part of the layout — closing it is what the pill and the scrim do. */
  function goBack() {
    if (staged === "lobby") return;
    commitStage("lobby");
    setCatId(null);
  }

  const backLabel = useMemo(() => {
    if (staged !== "lobby" && lastCatId) {
      return availCats.find((c) => c.id === lastCatId)?.label ?? "Lobby";
    }
    return "Lobby";
  }, [staged, lastCatId, availCats]);


  const stageBarRef = useRef<HTMLDivElement>(null);

  // ── Call PiP drag ──
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  // In fullscreen there is no app header above and the player's controls
  // sit along the bottom, so the safe band moves.
  //
  // Keyed on `watchFullscreen`, not `fsOverlay`. `fsOverlay` is
  // `wide && watchFullscreen` — it answers "is the call a pair bubble",
  // which is a different question from "is there a header above us".
  // The squad strip has no `wide` requirement, so on a narrow window it
  // was held off a header that is not there and docked 76px down
  // instead of the 12px it used to sit at: it had visibly dropped.
  const overFullscreenVideo = watchFullscreen;
  const padTop = overFullscreenVideo ? FS_EDGE : TOP_PAD;
  const padBottom = overFullscreenVideo ? FS_BOTTOM_PAD : BOTTOM_PAD;
  const clamp = useCallback(
    (x: number, y: number, w: number, h: number) => ({
      x: Math.min(Math.max(x, EDGE), Math.max(EDGE, window.innerWidth - w - EDGE)),
      y: Math.min(Math.max(y, padTop), Math.max(padTop, window.innerHeight - h - padBottom)),
    }),
    [padTop, padBottom],
  );
  const dockTopRight = useCallback(
    (w: number) => ({
      // An open activity keeps its help button in this corner; on a small
      // screen the call sits beside it, not on it.
      x: Math.max(EDGE, window.innerWidth - w - EDGE - (!wide && activityStaged && !overFullscreenVideo ? 48 : 0)),
      // The extra 8 clears the app header's shadow; over fullscreen
      // video there is no header to clear.
      //
      // Below `lg` the bar under the header holds the message button, right
      // where this window used to land, so it starts under the bar.
      y: overFullscreenVideo
        ? padTop
        : Math.max(padTop, wide ? 0 : (stageBarRef.current?.getBoundingClientRect().bottom ?? 0)) + 8,
    }),
    [padTop, overFullscreenVideo, wide, activityStaged],
  );
  useEffect(() => {
    if (pos !== null || !callActive) return;
    // Top-right on every viewport: the bottom of the stage belongs to the
    // activity's controls, so the call never starts on top of them.
    setPos(dockTopRight(boxW));
  }, [pos, callActive, boxW, boxH, dockTopRight]);

  // Re-dock when the call changes mode (bubble ↔ open), so it can't be left
  // sitting over the controls it just grew past.
  // Opening an activity moves the corner it docks to (the help button is
  // there), so that counts as a change of shape on small screens.
  const callShape = `${bubble ? "bubble" : troubleOnly ? "trouble" : "open"}${!wide && activityStaged ? "-staged" : ""}`;
  const prevShape = useRef(callShape);
  useEffect(() => {
    if (prevShape.current === callShape) return;
    prevShape.current = callShape;
    if (!callActive) return;
    setPos(dockTopRight(boxW));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callShape, callActive]);

  // Fullscreen is an exception, not a continuation: on the way in, park the
  // room position and start as a pair bubble top-right (clear of the film's
  // controls); on the way out, put the call back exactly where it was.
  const roomPosRef = useRef<{ x: number; y: number } | null>(null);
  const prevFs = useRef(fsOverlay);
  useEffect(() => {
    if (prevFs.current === fsOverlay) return;
    prevFs.current = fsOverlay;
    if (fsOverlay) {
      roomPosRef.current = pos;
      setFsExpanded(false);
      setPos(dockTopRight(PAIR_BUBBLE.w));
    } else {
      setPos(roomPosRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fsOverlay]);

  // Keep the window on-screen when its size changes (expand/collapse/rotate).
  useEffect(() => {
    setPos((p) => (p ? clamp(p.x, p.y, boxW, boxH) : p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxW, boxH]);
  // And when the screen's does: turning a tablet left it half off the edge.
  useEffect(() => {
    const fit = () => setPos((p) => (p ? clamp(p.x, p.y, boxW, boxH) : p));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [clamp, boxW, boxH]);

  // ── Call PiP ↔ Watch-fullscreen bridge ──
  // When Watch enters native fullscreen, the browser only paints the fullscreen
  // element's own subtree — so the call PiP would disappear. We re-parent the
  // live PiP into the fullscreen element (marked `data-dr-watch-fs`) so it
  // floats on top of the fullscreen video, and move it back on exit. The PiP is
  // portalled into a persistent, hand-managed host node (NOT reconciled by
  // React), so moving that node never remounts LiveKit — the <video> tracks
  // keep playing across the move (unlike an <iframe>, a <video> survives
  // re-parenting).
  const pipHostRef = useRef<HTMLDivElement | null>(null);
  if (!pipHostRef.current && typeof document !== "undefined") {
    pipHostRef.current = document.createElement("div");
    pipHostRef.current.style.display = "contents";
  }
  /**
   * The staged activity lives in a host of its own, for the same reason
   * the call does.
   *
   * George: "When a question is already selected on the web, and a call
   * is started, it deselects the option selected.. is this because those
   * components are being rebuilt? If that's the case would it be better
   * performance to simply move the same activity back and forth between
   * calls? As opposed to rebuilding... This includes game activities,
   * music, watch, etc."
   *
   * Right on both counts. Starting a call changes which layout branch
   * the stage takes — split pane, the squad table, the game-and-faces
   * split — and each branch rendered the activity at a different place
   * in the React tree. A component that moves position is a component
   * that unmounts and mounts again, so every activity was rebuilt from
   * scratch: a half-answered question lost its selection, a film lost
   * its position and re-buffered, the music stopped and started, a game
   * threw away the pick you had not sent yet.
   *
   * The call has never had this problem because it is portalled into a
   * hand-managed node that React does not reconcile — moving the NODE
   * keeps the subtree mounted, which is also how its <video> elements
   * survive. The activity gets the same treatment: one host, rendered
   * once, moved between slots. `ActivityBoundary`'s `resetKey` still
   * rebuilds when you switch to a DIFFERENT activity, which is the one
   * time a rebuild is the right answer.
   */
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  if (!stageHostRef.current && typeof document !== "undefined") {
    stageHostRef.current = document.createElement("div");
    // `contents`: the slot's own flex/height rules reach the activity,
    // exactly as they did when it was a direct child.
    stageHostRef.current.style.display = "contents";
  }
  /** The activity's homes: the table's centre panel, a squad game's half
   *  of the stage, and the plain full-stage slot every other room uses. */
  const tableStageSlotRef = useRef<HTMLDivElement>(null);
  const gameStageSlotRef = useRef<HTMLDivElement>(null);
  const plainStageSlotRef = useRef<HTMLDivElement>(null);
  const pipAnchorRef = useRef<HTMLDivElement>(null);
  // The split pane's video slot — the host's third home (desktop side by
  // side). One <RoomVideo> lives in the host for the whole call; switching
  // layouts moves the node, so LiveKit never disconnects.
  const splitSlotRef = useRef<HTMLDivElement>(null);
  // Squad nights: the call's fourth home, filling the stage when nothing
  // else is on it (the hang-out grid).
  const hangoutSlotRef = useRef<HTMLDivElement>(null);
  // ...and its fifth: the couch row under a film or game.
  const couchSlotRef = useRef<HTMLDivElement>(null);
  // ...and its sixth: the faces half of a squad game's stage.
  const gameFacesSlotRef = useRef<HTMLDivElement>(null);
  // Layout effect, not effect: React has just detached the pane (and the
  // host with it) when leaving split mode. A <video> removed from the
  // document pauses once the task yields, so re-home it in the same task.
  useLayoutEffect(() => {
    const host = pipHostRef.current;
    if (!host) return;
    const place = () => {
      const fsEl = document.fullscreenElement as HTMLElement | null;
      const inWatchFs = fsEl?.getAttribute("data-dr-watch-fs") === "1";
      setWatchFullscreen(Boolean(inWatchFs));
      const hangout = squadHangout && !inWatchFs;
      const target = inWatchFs
        ? fsEl
        : hangout
          ? hangoutSlotRef.current
          : squadGameStaged
            ? gameFacesSlotRef.current
          : squadCouch
            ? couchSlotRef.current
            : splitCallLayout
            ? splitSlotRef.current
            : pipAnchorRef.current;
      // `display: contents` lets a floating window sit in the page flow.
      // Docked in the stage it collapses the face grid to nothing, so the
      // activity picker (still in the tree) is all you see.
      if (hangout || squadGameStaged || squadCouch || splitCallLayout) {
        host.style.display = "flex";
        host.style.flexDirection = "column";
        host.style.height = "100%";
        host.style.width = "100%";
        host.style.minHeight = "0";
      } else {
        host.style.display = "contents";
        host.style.flexDirection = "";
        host.style.height = "";
        host.style.width = "";
        host.style.minHeight = "";
      }
      if (!target || host.parentElement === target) return;
      target.appendChild(host);
      host.querySelectorAll("video").forEach((v) => {
        if (v.paused) void v.play().catch(() => {});
      });
    };
    place();
    document.addEventListener("fullscreenchange", place);
    return () => document.removeEventListener("fullscreenchange", place);
    // `staged`: the couch row is rebuilt when one activity replaces another,
    // so the call must be moved into the new row even though the layout
    // type (couch) didn't change.
  }, [splitCallLayout, squadHangout, squadCouch, squadGameStaged, staged, table]);
  useEffect(() => {
    const host = pipHostRef.current;
    return () => host?.remove();
  }, []);
  // Layout effect for the same reason as the call's: re-home in the same
  // task that detached the old slot, so nothing in there sees a frame
  // outside the document.
  useLayoutEffect(() => {
    const host = stageHostRef.current;
    if (!host) return;
    // The call owns this card. The lobby host uses `display: contents`,
    // so pulling it out of the document is what actually takes the
    // activity picker off the stage — otherwise those cards stay painted
    // over the faces.
    if (squadHangout) {
      if (host.isConnected) host.remove();
      return;
    }
    const target = table
      ? tableStageSlotRef.current
      : squadGameStaged
        ? gameStageSlotRef.current
        : plainStageSlotRef.current;
    if (!target || host.parentElement === target) return;
    target.appendChild(host);
  }, [table, squadGameStaged, staged, splitCallLayout, squadHangout, squadCouch, cueMode]);
  useEffect(() => {
    const host = stageHostRef.current;
    return () => host?.remove();
  }, []);
  const onMove = useCallback(
    (e: PointerEvent) => {
      if (!drag.current) return;
      draggedRef.current = true;
      setPos(clamp(e.clientX - drag.current.dx, e.clientY - drag.current.dy, boxW, boxH));
    },
    [clamp, boxW, boxH],
  );
  const onUp = useCallback(() => {
    drag.current = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  }, [onMove]);
  const draggedRef = useRef(false);
  function startDrag(e: React.PointerEvent) {
    if (!pos) return;
    draggedRef.current = false;
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }
  useEffect(
    () => () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    },
    [onMove, onUp],
  );

  // ── Call PiP resize (aspect-locked; the opposite corner stays anchored) ──
  const resize = useRef<{ corner: Corner; fixedX: number; fixedY: number } | null>(null);
  const onResizeMove = useCallback(
    (e: PointerEvent) => {
      const r = resize.current;
      if (!r) return;
      // Width the pointer implies, measured from the anchored corner.
      const wantW = r.corner === "ne" || r.corner === "se" ? e.clientX - r.fixedX : r.fixedX - e.clientX;
      const nextScale = Math.min(1, Math.max(MIN_SCALE, wantW / size.w));
      const w = Math.round(size.w * nextScale);
      const h = Math.round(size.h * nextScale);
      const left = r.corner === "nw" || r.corner === "sw" ? r.fixedX - w : r.fixedX;
      const top = r.corner === "nw" || r.corner === "ne" ? r.fixedY - h : r.fixedY;
      setScale(nextScale);
      setPos(clamp(left, top, w, h));
    },
    [clamp, size.w, size.h],
  );
  const onResizeUp = useCallback(() => {
    resize.current = null;
    window.removeEventListener("pointermove", onResizeMove);
    window.removeEventListener("pointerup", onResizeUp);
  }, [onResizeMove]);
  function startResize(corner: Corner) {
    return (e: React.PointerEvent) => {
      e.stopPropagation();
      if (!pos) return;
      // Anchor the diagonally-opposite corner so it holds still while dragging.
      resize.current = {
        corner,
        fixedX: corner === "nw" || corner === "sw" ? pos.x + curW : pos.x,
        fixedY: corner === "nw" || corner === "ne" ? pos.y + curH : pos.y,
      };
      window.addEventListener("pointermove", onResizeMove);
      window.addEventListener("pointerup", onResizeUp);
    };
  }
  useEffect(
    () => () => {
      window.removeEventListener("pointermove", onResizeMove);
      window.removeEventListener("pointerup", onResizeUp);
    },
    [onResizeMove, onResizeUp],
  );

  const stagedItem = items.find((i) => i.id === staged);

  // Vision items & fridge notes pinned to the room "pop out" of the stage as
  // draggable cards that float free of it.
  const { state: visionState } = useActivitySession("vision_board");
  const pinnedVisions = useMemo(
    () => parseVisionBoard(visionState).items.filter((i) => i.pinned && !removedVisionIds.has(i.id)),
    [visionState, removedVisionIds],
  );
  // A tap (not a drag) on a pinned card opens it full-screen.
  const [viewingVisionId, setViewingVisionId] = useState<string | null>(null);
  const viewingVision = viewingVisionId
    ? pinnedVisions.find((i) => i.id === viewingVisionId) ?? null
    : null;
  const { state: fridgeState } = useActivitySession("pinned_note");
  const fridgeNotes = useMemo(() => parseFridgeNotes(fridgeState).notes, [fridgeState]);
  const fridgeNow = useFridgeNoteClock(fridgeNotes);
  const pinnedNotes = useMemo(
    () => liveFridgeNotes(fridgeNotes, fridgeNow).filter((n) => n.stage_pinned),
    [fridgeNotes, fridgeNow],
  );


  // The launcher sits in the gutter between the stage and whatever is pinned
  // to the bottom of the screen, with the SAME gap above and below it. Both
  // heights are measured rather than assumed: the player bar's height is
  // content-driven (it grows with its controls), and the old hardcoded
  // `bottom-[80px]` guess is what let the pill drift up over the stage.
  const GUTTER = 14;
  const launcherRef = useRef<HTMLDivElement>(null);
  const barH = useBottomBarHeight();
  const [pillH, setPillH] = useState(44);
  useLayoutEffect(() => {
    const el = launcherRef.current;
    if (!el) return;
    const read = () => setPillH(el.offsetHeight || 44);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Roughly square where the screen allows, without locking a ratio: the
  // width is capped to the height of the bar-and-stage group. Measuring the
  // GROUP rather than the stage alone matters — once the bar was lifted out
  // into its own card, measuring only the stage cut the width by the bar's
  // height and left the card thin. Measured rather than derived from viewport
  // maths, so it stays right when the chrome around it changes (the launcher
  // gutter grows with the music bar). A little wider than tall reads better
  // than a true square now the bar is its own card above it, so the height is
  // scaled before it becomes the cap; the 54rem ceiling still keeps room
  // around the card on a wide screen.
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageH, setStageH] = useState(0);
  const [stageW, setStageW] = useState(0);
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      setStageH(r.height);
      setStageW(r.width);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The card is a fixed height — everything under the detached bar. The lobby
  // fills it by growing its own cards rather than by the card shrinking.
  const [stageBarH, setStageBarH] = useState(0);
  useLayoutEffect(() => {
    const el = stageBarRef.current;
    if (!el) return;
    const read = () => setStageBarH(el.getBoundingClientRect().height);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** The card's height: everything under the bar. */
  const stageCardH = Math.max(0, stageH - stageBarH - STAGE_GAP) || undefined;

  /** Where the launcher floats, and how much room the stage gives up for it. */
  const launcherBottom = barH + GUTTER;
  const stagePadBottom = barH + GUTTER + pillH + GUTTER;

  return (
    <MusicRoomProvider watchActive={staged === "watch"}>
    <main
      className={cn(
        "relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-1 transition-[padding-bottom] duration-300 ease-out sm:px-6",
        splitCallLayout ? "lg:px-5" : "lg:px-8",
      )}
      style={{ paddingBottom: stagePadBottom }}
    >
      <div
        className={cn(
          "flex h-full min-h-0 w-full gap-2 sm:gap-2.5",
          splitCallLayout
            ? "max-w-none flex-col lg:flex-row lg:items-stretch lg:gap-0"
            : table
              ? "max-w-none flex-col"
              : "mx-auto max-w-[57.6rem] flex-col",
        )}
      >
        {/* Left — stage + app dock. Takes whatever the call pane leaves. */}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col gap-2 sm:gap-2.5",
            splitCallLayout ? "flex-1" : "h-full flex-1",
          )}
        >
        {/* Call initiator — full-width on mobile; on desktop it sits in the
            stage header so the lobby card can use the full canvas. */}
        {callActive && !splitCallLayout ? null : (
          (() => {
            const title = partnerInCall
              ? tx("Join the call")
              : partnerInRoom
                ? tx("Invite them to the call")
                : tx("Start the call");
            const sub = squad && squadNames.length
              ? squadHereLine(squadNames)
              : partnerInCall
              ? tx("{{partnerName}} is in the call", { partnerName })
              : partnerInRoom
                ? tx("{{partnerName}} is in the room", { partnerName })
                : tx("{{partnerName}} isn't in yet", { partnerName });
            return (
              <button
                type="button"
                onClick={onCallIn}
                className="group flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-start text-cream backdrop-blur-md transition hover:border-primary/30 hover:bg-white/[0.07] active:scale-[0.99] lg:hidden"
              >
                {/* A phone, in green, always.
                    George: "we can use the phone call emoji instead of
                    video, and make it fixed green. Calls need to be
                    obvious IMO." A camera icon promised video, which a
                    call no longer starts with; and the accent is the
                    room's — it changes with the theme, so the one
                    control that has to be unmistakable was a different
                    colour in every room. Green is what answering is
                    everywhere, and it does not move. */}
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Phone className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold leading-tight">{title}</span>
                  <span className="block truncate text-label leading-tight text-muted-foreground">{sub}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
              </button>
            );
          })()
        )}

        {/* The bar hangs above the stage as its own surface — same width, same
            centre, but a separate card with a gap between them. */}
        <div
          ref={stageRef}
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-2",
            // `self-center` is what lets the cap bite: a flex column stretches
            // its children across the cross axis, which would override any
            // max-width.
            !splitCallLayout && "w-full self-center",
          )}
          style={
            !splitCallLayout && !table && stageH > 0
              ? { maxWidth: `min(60rem, ${Math.round(stageH * STAGE_WIDTH_RATIO)}px)` }
              : undefined
          }
        >
            <div
              ref={stageBarRef}
              className={cn(
                "perm-wall-frame flex shrink-0 items-center gap-2 !px-3 !py-2 sm:!px-4",
                // The table says who's here beside the game's name instead.
                table && "hidden",
              )}
            >
              {squad && (
                // Squads: who's here, on every screen size (chat and the call
                // controls live in the bar at the bottom).
                <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-label text-emerald-100">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span className="truncate">{squadHereLine(squadNames)}</span>
                </span>
              )}
              {!squad && (() => {
                // Starter's side: did my date follow me in?
                const st = starterStatus(invite, staged, partnerPresent, nowTick, 45_000, openedAtRef.current);
                // Opening something they aren't in yet is the news; otherwise
                // it is simply where they are.
                const inviting = st === "inviting";
                const near = partnerInRoom || partnerInCall;
                return (
                  <span
                    data-testid="stage-partner-status"
                    className={cn(
                      "inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-label",
                      near && !inviting
                        ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100"
                        : "border-white/[0.1] bg-white/[0.04] text-cream/75",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0 rounded-full",
                        inviting ? "bg-fill motion-safe:animate-pulse" : near ? "bg-emerald-400" : "bg-cream/40",
                      )}
                    />
                    <span className="truncate">
                      {inviting
                        ? tx("Inviting {{partnerName}}…", { partnerName })
                        : partnerLine({
                            name: partnerName,
                            inRoom: partnerInRoom,
                            inCall: partnerInCall,
                            // Side by side, the call's own header says it.
                            calling: callActive && !splitCallLayout,
                          })}
                    </span>
                  </span>
                );
              })()}
              <div className="ms-auto flex min-w-0 items-center gap-2">
                {/* Chat sits with the call, not with the games: it is how you
                    reach someone while everything else carries on. Same pill
                    as the call so the two read as a pair — inverted, so you
                    can tell them apart without reading either. */}
                {!squad && (() => {
                  const unread = chatUnread > 0;
                  const title = unread
                    ? chatUnread === 1
                      ? tx("1 new message")
                      : tx("{{count}} new messages", { count: chatUnread })
                    : tx("Send a message");
                  const sub = unread
                    ? tx("From {{partnerName}}", { partnerName })
                    : partnerInRoom
                      ? tx("{{partnerName}} sees it right away", { partnerName })
                      : tx("They'll see it when they arrive");
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => setChatOpen(true)}
                        className={cn(
                          "group hidden max-w-md items-center gap-2.5 rounded-full border py-1.5 ps-1.5 pe-3 text-start text-cream transition lg:flex",
                          unread
                            ? "border-primary/40 bg-primary/[0.10] hover:bg-primary/[0.16]"
                            : "border-white/10 bg-white/[0.04] hover:border-primary/30 hover:bg-white/[0.07]",
                        )}
                      >
                        {/* Tinted circle, accent glyph — the call carries the
                            solid fill, so the pair stays distinguishable at a
                            glance. */}
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                          <MessageCircle className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-label font-semibold leading-tight">{title}</span>
                          <span className="block truncate text-label leading-tight text-muted-foreground">
                            {sub}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                      </button>

                      {/* Below the pill's breakpoint the call CTA is a
                          full-width row elsewhere, so chat keeps a compact
                          control here rather than crowding the bar. */}
                      <button
                        type="button"
                        onClick={() => setChatOpen(true)}
                        aria-label={unread ? tx("Chat, {{chatUnread}} unread", { chatUnread }) : tx("Chat")}
                        title={tx("Chat")}
                        className="focus-ring relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-primary/15 text-primary transition hover:bg-primary/25 lg:hidden"
                      >
                        <MessageCircle className="h-4 w-4" />
                        {unread && (
                          <span
                            data-testid="unread-badge"
                            className="absolute -end-0.5 -top-0.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full border border-card bg-rose-500 px-1 text-[9px] font-bold text-white shadow-[0_0_12px_rgba(244,63,94,0.55)]"
                          >
                            {chatUnread > 99 ? "99+" : chatUnread}
                          </span>
                        )}
                      </button>
                    </>
                  );
                })()}
                {!callActive ? (
                  (() => {
                    const title = partnerInCall
                      ? tx("Join the call")
                      : partnerInRoom
                        ? tx("Invite them to the call")
                        : tx("Start the call");
                    const sub = squad && squadNames.length
                      ? squadHereLine(squadNames)
                      : partnerInCall
                      ? tx("{{partnerName}} is in the call", { partnerName })
                      : partnerInRoom
                        ? tx("{{partnerName}} is in the room", { partnerName })
                        : tx("{{partnerName}} isn't in yet", { partnerName });
                    return (
                      <button
                        type="button"
                        onClick={onCallIn}
                        className="group hidden max-w-md items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] py-1.5 ps-1.5 pe-3 text-start text-cream transition hover:border-primary/30 hover:bg-white/[0.07] lg:flex"
                      >
                        {/* Green, and a phone — see the note on the
                            narrow-screen CTA above. */}
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[#06100c]">
                          <Phone className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-label font-semibold leading-tight">{title}</span>
                          <span className="block truncate text-label leading-tight text-muted-foreground">{sub}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                      </button>
                    );
                  })()
                ) : null}
              </div>
            </div>

        {/* Stage — owns the canvas. The launcher floats over it. */}
        <section
          className={cn(
            "perm-wall-frame flex min-h-0 shrink-0 flex-col overflow-hidden !p-0",
            "transition-[height] duration-[420ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]",
            "motion-reduce:transition-none",
          )}
          style={stageCardH ? { height: stageCardH } : undefined}
        >
          <div
            key={staged}
            className={cn(
              "animate-stage-swell relative min-h-0 flex-1 overflow-hidden",
              // Clear the back/title and help controls in one place rather
              // than teaching fifteen activities where the chrome sits.
              staged !== "lobby" && "pt-12",
            )}
          >
            {/* An activity's own controls sit on it, not in a bar above
                everything: back and the name on the left, help on the right. */}
            {staged !== "lobby" && !introOpen && (
              <>
                <div className="absolute start-3 top-3 z-30 flex animate-in items-center gap-2 fade-in slide-in-from-left-3 duration-300">
                  <button
                    type="button"
                    onClick={() => commitStage("lobby")}
                    aria-label={tx("Back to the lobby")}
                    title={tx("Back")}
                    className="focus-ring flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.14] bg-black/35 text-ondark/80 backdrop-blur-md transition hover:bg-black/55 hover:text-ondark"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {stagedItem && (
                    <span className="truncate text-label font-medium text-cream/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">
                      {tx(stagedItem.title)}
                    </span>
                  )}
                  {table && (
                    <>
                      <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-label text-emerald-100">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                        <span className="truncate">{squadHereLine(squadNames)}</span>
                      </span>
                      <SquadClock roomId={roomId} />
                    </>
                  )}
                </div>
                {hasActivityHelp(staged) && (
                  <button
                    type="button"
                    onClick={() => setHelpOpen(true)}
                    aria-label={tx("How this works")}
                    title={tx("How this works")}
                    className={cn(
                      "focus-ring absolute end-3 top-3 z-30 flex h-8 w-8 animate-in items-center justify-center rounded-full border border-white/[0.14] bg-black/35 text-ondark/80 backdrop-blur-md transition fade-in slide-in-from-right-3 duration-300 hover:bg-black/55 hover:text-ondark",
                      helpPulse && "dr-help-pulse",
                    )}
                  >
                    <HelpCircle className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
            {squadHangout ? (
              // The live call is re-homed into this slot (see hangoutSlotRef).
              // Absolute so it covers the card even if a previous lobby
              // node is still in the parent.
              <div ref={hangoutSlotRef} className="absolute inset-0 z-20 min-h-0 overflow-hidden rounded-2xl bg-black" />
            ) : table ? (
              // The table: the call covers the stage and seats everyone down
              // both sides; the game sits in the middle column over it. At a
              // reveal (or for Clue Me In's guesser) a face takes the top of
              // the middle and the game drops below it.
              <div className="relative h-full min-h-0 w-full">
                {/* The live call is re-homed into this slot (see gameFacesSlotRef). */}
                <div ref={gameFacesSlotRef} className="absolute inset-0" />
                <div
                  // A flex column, and it does NOT scroll.
                  //
                  // George: "in that grid layout, sometimes the game
                  // pushes down below the screen, and you can't see it."
                  // This panel has a definite height (top and bottom are
                  // both set), but it was a plain block — so the game
                  // inside it, which pins its question to the top and its
                  // button to the bottom of whatever it is given, had
                  // nothing to pin against: `flex-1` in a non-flex parent
                  // collapses to content height. The bands then stacked to
                  // their natural size, overflowed the panel, and the
                  // button went below the fold with `overflow-y-auto`
                  // quietly making that look intentional. The game owns its
                  // own scrolling now (GameLayout's middle band), so this
                  // only has to be a column of the right height.
                  className="absolute bottom-0 z-10 flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-card/95 shadow-[0_20px_60px_rgba(0,0,0,0.45)] transition-[top,width] duration-300 ease-out"
                  style={{
                    width: tableCentre,
                    left: `calc(50% - ${tableCentre / 2}px)`,
                    top: tableShare > 0 ? `calc(${tableShare * 100}% + 8px)` : 0,
                  }}
                >
                  {/* The activity is re-homed into this slot — see
                      stageHostRef. */}
                  <div ref={tableStageSlotRef} className="flex min-h-0 flex-1 flex-col" />
                </div>
              </div>
            ) : squadGameStaged ? (
              // A squad game: the game and the faces share the stage, sized
              // by what the moment is (see SquadStageContext).
              <div className={cn("flex h-full min-h-0 gap-2", wide ? "flex-row" : "flex-col")}>
                <div
                  className={cn(
                    // A column that does not scroll, for the same reason
                    // as the table's centre panel above: the game pins its
                    // question and its button to the ends of what it is
                    // given, and `flex-1` against a plain block collapses
                    // to content height — which put the button off the
                    // bottom and left scrolling to cover for it.
                    "flex min-h-0 min-w-0 flex-col overflow-hidden transition-[flex-basis,max-height] duration-300 ease-out",
                    wide
                      ? cueMode === "reading"
                        ? "basis-[58%]"
                        : "basis-[42%]"
                      : cueMode === "reading"
                        ? "flex-1"
                        : cueMode === "hero"
                          ? "max-h-[46%] shrink-0"
                          : "max-h-[52%] shrink-0",
                  )}
                >
                  {/* The activity is re-homed into this slot — see
                      stageHostRef. */}
                  <div ref={gameStageSlotRef} className="flex min-h-0 flex-1 flex-col" />
                </div>
                {/* The live call is re-homed into this slot (see gameFacesSlotRef). */}
                <div
                  ref={gameFacesSlotRef}
                  className={cn(
                    "relative min-h-0 min-w-0 overflow-hidden rounded-2xl",
                    wide
                      ? "flex-1"
                      : cueMode === "reading"
                        ? "h-[92px] shrink-0"
                        : "min-h-[220px] flex-1",
                  )}
                />
              </div>
            ) : staged ? (
              /* The activity is re-homed into this slot — see stageHostRef.
                 The intro's dimming rides on the slot, so it applies
                 wherever the activity currently lives. */
              <div
                ref={plainStageSlotRef}
                className={[
                  "flex h-full min-h-0 flex-col transition duration-300",
                  introOpen ? "pointer-events-none scale-[0.98] opacity-40 blur-[2px]" : "",
                ].join(" ")}
                aria-hidden={introOpen}
              />
            ) : null}
          </div>
          {squadTicker && !squadGuest && (
            <ChatTicker
              lines={tickerLines(chat?.messages ?? [], room.senderId, presenceName)}
              onOpen={() => setChatOpen(true)}
            />
          )}
          {squadCouch && !squadGameStaged && (
            // The live call is re-homed into this row (see couchSlotRef).
            <div
              ref={couchSlotRef}
              className={cn(
                "relative shrink-0 overflow-hidden border-t border-white/[0.06]",
                squadGroupLayout === "row-tiles" ? "h-[132px]" : "h-[92px]",
              )}
            />
          )}
        </section>
        </div>

        {splitCallLayout && <MusicPlayerBar onOpenList={() => commitStage("dj")} />}
        </div>

        {/* Right — call video fills half the canvas on desktop. */}
        {splitCallLayout && (
          <>
          <aside className="dr-call-pane hidden min-h-0 w-full shrink-0 flex-col lg:flex lg:w-1/2">
            <section className="perm-wall-frame flex min-h-0 flex-1 flex-col overflow-hidden !p-0">
              <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] px-3 py-2 sm:px-4">
                <Video className="h-3.5 w-3.5 text-primary" aria-hidden />
                <span className="text-label font-medium text-cream/80">
                  {tx("Call")}
                </span>
                <div className="ms-auto flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "h-2 w-2 shrink-0 rounded-full",
                      partnerInCall
                        ? "bg-fill shadow-[0_0_10px_hsl(var(--primary)/0.65)]"
                        : "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)] animate-pulse",
                    )}
                  />
                  <p className="truncate text-label text-cream/80">
                    {squad
                      ? squadHereLine(squadNames)
                      : partnerLine({ name: partnerName, inRoom: partnerInRoom, inCall: partnerInCall, calling: true })}
                  </p>
                </div>
              </div>
              {/* The live call is re-homed into this slot (see splitSlotRef). */}
              <div ref={splitSlotRef} className="relative min-h-0 flex-1 overflow-hidden bg-black/40" />
            </section>
          </aside>
          </>
        )}
      </div>

      {/* Launcher — one pill at the bottom of the screen with an animated
          dropup. It floats over the stage instead of occupying a row of it,
          which is the whole point: the activity gets the canvas, the menu is
          summoned and dismissed. */}
      {menuOpen && (
        <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} aria-hidden />
      )}
      <div
        className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 transition-[bottom] duration-300 ease-out"
        style={{ bottom: launcherBottom }}
      >
        <div ref={launcherRef} className="relative">
          <div
            className={cn(
              "absolute bottom-full left-1/2 mb-3 -translate-x-1/2 overflow-hidden rounded-3xl border border-white/10 bg-card/90 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl transition-all duration-300 ease-out",
              activeCat ? "w-[min(29rem,94vw)]" : "w-max max-w-[94vw]",
              menuOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
            )}
            style={{ height: menuOpen ? panelH : 0 }}
          >
            {/* Content scales up from the bottom as the tray grows, so the
                whole menu (icons included) opens as one motion. */}
            <div
              ref={panelRef}
              className={cn(
                "origin-bottom px-6 py-5 transition-transform duration-300 ease-out",
                menuOpen ? "scale-100" : "scale-90",
              )}
            >
              {activeCat ? (
                /* Level 2 — the category's activities as a list. */
                <>
                  <button
                    type="button"
                    onClick={() => setCatId(null)}
                    className="mb-2.5 -ms-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-label font-semibold text-muted-foreground transition hover:text-cream"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    {tx(activeCat.label)}
                  </button>
                  <div className="flex max-h-[min(28rem,56vh)] flex-col gap-2.5 overflow-y-auto">
                    {activeCat.items.map((it) => (
                      <MenuListRow
                        key={it.id}
                        Icon={ITEM_ICONS[it.id] ?? LayoutGrid}
                        label={tx(it.title)}
                        tagline={itemTagline(it.id)}
                        active={staged === it.id}
                        onClick={() => pickItem(it.id)}
                      />
                    ))}
                  </div>
                </>
              ) : (
                /* Level 1 — categories (Room / Games / Watch / DJ / Chat),
                   centered squircle tiles. Chaperon sits alongside them so it
                   stays reachable mid-activity. */
                <div className="flex flex-col gap-4">
                  {/* What is already happening comes before what you
                      could start. Without it the only way to find out
                      whether anyone was in a game was to open the game,
                      and two people on different sides of a room were
                      invisible to each other. */}
                  {parties.length > 0 && (
                    <div className="flex w-[min(24rem,88vw)] flex-col gap-2">
                      {parties.map((party) => {
                        const home = availCats.find((c) =>
                          c.items.some((i) => i.id === party.activityId),
                        );
                        return (
                          <PartyRow
                            key={party.activityId}
                            party={party}
                            Icon={ITEM_ICONS[party.activityId] ?? home?.icon ?? LayoutGrid}
                            label={
                              tx(items.find((i) => i.id === party.activityId)?.title) ??
                              party.activityId
                            }
                            amIn={amIn(room.presence, party.activityId, room.senderId, openHere)}
                            onJoin={() => {
                              commitStage(party.activityId);
                              setMenuOpen(false);
                            }}
                          />
                        );
                      })}
                      <div className="mt-1 h-px bg-white/[0.08]" />
                    </div>
                  )}
                <div className="flex flex-wrap items-start justify-center gap-4">
                  {availCats.map((c) => (
                    <MenuTile
                      key={c.id}
                      Icon={c.icon}
                      label={tx(c.label)}
                      active={c.items.some((i) => i.id === staged)}
                      badge={c.items.length > 1 ? c.items.length : undefined}
                      onClick={() => pickCategory(c)}
                    />
                  ))}
                  {chaperon?.enabled && (
                    <MenuTile
                      Icon={ShieldCheck}
                      label={tx("Chaperon")}
                      active={chaperon.active}
                      onClick={() => {
                        setMenuOpen(false);
                        window.dispatchEvent(new CustomEvent("dr:chaperon:open-setup"));
                      }}
                    />
                  )}
                </div>
                </div>
              )}
            </div>
          </div>
          {(() => {
            // The pill doubles as the nudge surface: when an activity wants
            // attention it becomes that invitation, and tapping takes you
            // there instead of opening the menu.
            const showNotif = notif && !menuOpen;
            const NotifIcon = showNotif ? ITEM_ICONS[notif.target] ?? LayoutGrid : LayoutGrid;
            const pill = (
              <button
                type="button"
                onClick={
                  showNotif
                    ? () => {
                        commitStage(notif.target);
                        setNotif(null);
                      }
                    : openMenu
                }
                className={cn(
                  "focus-ring pointer-events-auto flex max-w-[80vw] items-center gap-2 rounded-full border px-5 py-2.5 text-body font-medium text-cream shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition-all duration-300",
                  showNotif
                    ? "border-primary/40 bg-primary/20"
                    : "border-white/10 bg-card/85 hover:border-primary/30",
                )}
              >
                {showNotif ? (
                  <NotifIcon className="h-4 w-4 shrink-0 text-primary" />
                ) : menuOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <span className="relative inline-flex">
                    <LayoutGrid className="h-4 w-4 text-primary" />
                    {/* The notice is gone in ten seconds; what is going
                        on is not. This is what the notice settles into,
                        so "somebody is in something" survives you
                        looking away. */}
                    {somethingOn && (
                      <span
                        aria-label={tx("Something is going on")}
                        className="absolute -end-1 -top-1 h-2 w-2 rounded-full bg-primary motion-safe:animate-pulse"
                      />
                    )}
                  </span>
                )}
                <span
                  key={showNotif ? notif.id : menuOpen ? "close" : "activities"}
                  className="animate-fade-in truncate"
                >
                  {showNotif ? tx(notif.text) : menuOpen ? tx("Close") : tx("Activities")}
                </span>
              </button>
);
            if (!squadBar) return pill;
            // A squad night: mute, camera, Activities, chat and hang up in one
            // bar, in the same place on every screen. Games never cover it.
            return (
              <div className="flex items-center gap-2">
                {/* Mic and camera each carry their device list (microphone +
                    speaker, camera), like a date call. The bar sits outside
                    the call, so the call is handed in for the pickers. */}
                <RoomContext.Provider value={squadBar.room}>
                  <div className={cn("pointer-events-auto flex h-11 shrink-0 items-center rounded-full border ps-1 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition", squadBar.mic ? "border-white/10 bg-card/85 text-cream" : "border-rose-400/50 bg-rose-500/20 text-rose-200")}>
                    <MicDropup triggerClassName={squadCaret} iconClassName="h-4 w-4" />
                    <button
                      type="button"
                      onClick={squadBar.toggleMic}
                      aria-label={squadBar.mic ? tx("Mute") : tx("Unmute")}
                      className="focus-ring flex h-11 w-10 items-center justify-center rounded-full"
                    >
                      {squadBar.mic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                    </button>
                  </div>
                  <div className={cn("pointer-events-auto flex h-11 shrink-0 items-center rounded-full border ps-1 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition", squadBar.cam ? "border-white/10 bg-card/85 text-cream" : "border-rose-400/50 bg-rose-500/20 text-rose-200")}>
                    <CameraDropup triggerClassName={squadCaret} iconClassName="h-4 w-4" />
                    <button
                      type="button"
                      onClick={squadBar.toggleCam}
                      aria-label={squadBar.cam ? tx("Turn camera off") : tx("Turn camera on")}
                      className="focus-ring flex h-11 w-10 items-center justify-center rounded-full"
                    >
                      {squadBar.cam ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
                    </button>
                  </div>
                </RoomContext.Provider>
                {/* My own grid / speaker / auto choice for the faces. Not on
                    phones: the bar is full there, and auto gives a phone the
                    speaker view. */}
                <SquadLayoutMenu
                  triggerClassName="focus-ring pointer-events-auto hidden h-11 w-11 shrink-0 sm:flex items-center justify-center rounded-full border border-white/10 bg-card/85 text-cream shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition hover:bg-card"
                  iconClassName="h-5 w-5"
                />
                {pill}
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  aria-label={chatUnread ? tx("Chat, {{chatUnread}} unread", { chatUnread }) : tx("Chat")}
                  className={cn("focus-ring pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition", "relative border-white/10 bg-card/85 text-primary", squadGuest && "!hidden")}
                >
                  <MessageCircle className="h-5 w-5" />
                  {chatUnread > 0 && (
                    <span className="absolute -end-0.5 -top-0.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                      {chatUnread > 99 ? "99+" : chatUnread}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onLeaveCall}
                  aria-label={tx("Leave the call")}
                  className={cn("focus-ring pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition", "border-rose-500/40 bg-rose-700/85 text-white")}
                >
                  <PhoneOff className="h-5 w-5" />
                </button>
              </div>
            );
          })()}
        </div>
      </div>

      {!splitCallLayout && <MusicPlayerBar onOpenList={() => commitStage("dj")} />}

      {/* Pinned vision cards & fridge notes — floated around the room, freely
          draggable, popped out of the stage. */}
      {pinnedVisions.map((item, i) => (
        <PinnedVisionCard
          key={item.id}
          roomId={roomId}
          item={item}
          index={i}
          insets={{ edge: EDGE, top: TOP_PAD, bottom: BOTTOM_PAD }}
          onOpen={() => setViewingVisionId(item.id)}
        />
      ))}
      {pinnedNotes.map((note, i) => (
        <PinnedNoteCard key={note.id} roomId={roomId} note={note} index={i} />
      ))}
      {viewingVision && (
        <VisionLightbox
          item={viewingVision}
          viewerId={room.senderId}
          onClose={() => setViewingVisionId(null)}
        />
      )}

      {/* Call PiP — portrait by default, rotate to landscape, draggable,
          and edge-resizable (aspect-locked) between full and 2/3 size.
          Rendered into a persistent host (see pipHostRef) so it can be
          re-parented into the Watch fullscreen layer without remounting the
          call. The anchor marks its normal home in the room. */}
      {/* The staged activity, rendered ONCE and portalled into whichever
          slot the current layout provides (see stageHostRef). Starting a
          call changes the layout, not this element's place in the tree,
          so the activity is not rebuilt: a part-answered question keeps
          its selection, a film keeps its position, the music keeps
          playing. */}
      {staged && stageHostRef.current &&
        createPortal(
          <ActivityBoundary label={tx(stagedItem?.title)} resetKey={staged}>
            {renderContent(staged, commitStage)}
          </ActivityBoundary>,
          stageHostRef.current,
        )}

      {callNotice && (
        <ActivityInvite
          kind="call"
          partnerName={callNotice}
          partnerPhotoUrl={squad ? null : partnerPhotoUrl}
          activityId="call"
          activityTitle={tx("the call")}
          headline={tx("{{callNotice}} is in the call", { callNotice })}
          onJoin={() => {
            setCallNotice(null);
            onCallIn();
          }}
          onDecline={() => setCallNotice(null)}
        />
      )}

      {!callNotice &&
        inviteId &&
        // A squad round in play keeps its screen: a friend's invite waits
        // until the reveal (a tie has no spotlight, so ask the game).
        !(squadGameStaged && squadStage?.cue?.live) &&
        (() => {
          const item = items.find((i) => i.id === inviteId);
          // Never the raw id.
          //
          // George, of the mobile notices: "Notifications look like
          // they're for devs. What is 'George started most_likely'..
          // let's adopt it to real users." Web has the same fallback in
          // the same shape: an activity the stage does not list — a
          // squad game, in practice, since those are named per-game on
          // presence — fell through to its wire id, underscores and all.
          // `niceActivityName` makes it words.
          const title = item?.title ?? niceActivityName(inviteId);
          return (
            <ActivityInvite
              partnerName={squad ? (inviterName ?? partnerName) : partnerName}
              partnerPhotoUrl={squad ? null : partnerPhotoUrl}
              activityId={inviteId}
              activityTitle={title}
              headline={inviteHeadline(
                squad ? (inviterName ?? partnerName) : partnerName,
                inviteId,
                title,
                // More than one person in there means this is a room
                // that was already going, not one being opened.
                (parties.find((p) => p.activityId === inviteId)?.people.length ?? 0) > 1,
              )}
              tileSrc={ACTIVITY_TILES[inviteId]}
              Icon={ITEM_ICONS[inviteId]}
              onJoin={() => commitStage(inviteId)}
              onDecline={declineInvite}
            />
          );
        })()}

      <ChatDrawer open={chatOpen} onClose={() => setChatOpen(false)} />

      {chatToast && (
        <ChatToast
          key={chatToast.id}
          partnerName={squad ? presenceName(chatToast.from) : partnerName}
          partnerPhotoUrl={squad ? null : partnerPhotoUrl}
          text={chatToast.text}
          count={chatUnread}
          offset={Boolean(inviteId)}
          onOpen={() => {
            setChatToast(null);
            setChatOpen(true);
          }}
          onDismiss={dismissChatToast}
        />
      )}

      <div ref={pipAnchorRef} className="contents" />
      {callActive &&
        pipHostRef.current &&
        createPortal(
        <div
          ref={setStripEl}
          className={cn(
            floatingCall
              ? "group fixed z-40 select-none touch-none"
              : "relative h-full min-h-0 w-full flex-1",
            // The pair bubble draws its own rings; everything else gets the glass card.
            floatingCall && !pairBubble && "rounded-2xl glass p-1 shadow-[0_20px_56px_rgba(0,0,0,0.55)]",
          )}
          style={
            floatingCall && pos
              // The strip keeps its content-driven size; only the window
              // has a width and height to be told.
              ? squadStrip
                ? { left: pos.x, top: pos.y }
                : { left: pos.x, top: pos.y, width: curW, height: curH }
              : undefined
          }
        >
          <div
            data-arrival={arrival ? "true" : undefined}
            className={cn(
              "relative h-full w-full",
              arrival && "arrival-pip-in",
              !pairBubble && "overflow-hidden",
              floatingCall && "cursor-grab active:cursor-grabbing",
              floatingCall && !pairBubble && (bubble ? "rounded-full" : "rounded-xl"),
            )}
            onPointerDown={floatingCall ? startDrag : undefined}
            title={pairBubble ? (fsOverlay ? tx("Tap for a bigger view") : tx("Tap to open the call")) : undefined}
            onClick={() => {
              // A tap (not a drag) on the bubble opens the call properly.
              if (!bubble || draggedRef.current) return;
              if (fsOverlay) {
                setFsExpanded(true);
                return;
              }
              if (wide) {
                chooseCallLayout("side");
                return;
              }
              setCallOpen(true);
              setManualBubble(false);
            }}
          >
            {!bubble && <ChaperonSeam className={floatingCall ? undefined : "rounded-none"} />}
            <RoomVideo
              arrival={arrival && !squad}
              group={squad}
              groupLayout={squadGroupLayout}
              // In the pane, `side-pip` gives the phone-call shape — one feed
              // full-bleed with the other floating over it — while `side`
              // shows both tiles.
              variant={callVariant({ floating: floatingCall, squad, layout: callLayout })}
              framed={!floatingCall}
              collapsed={bubble}
              pair={pairBubble}
              onLeave={onLeaveCall}
              onTrouble={setCallFailed}
              // Pane → bubble (the shrink button RoomVideo has had all along).
              // No expand control: the layout switcher in the top bar is where
              // the call's size is chosen, and a second, differently-shaped
              // control inside the video only competed with it.
              onCollapse={
                !floatingCall
                  ? undefined
                  : fsOverlay
                    ? () => setFsExpanded(false)
                    : wide
                      ? undefined
                      : expanded
                        ? () => setExpanded(false)
                        : compact
                          ? () => {
                              // On a phone the shrink control always has somewhere
                              // to go: down to the bubble.
                              if (activityStaged) setCallOpen(false);
                              else setManualBubble(true);
                            }
                          : undefined
              }
            />
          </div>
          {floatingCall && bubble && !pairBubble && !callFailed && (
            <span
              className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-label font-semibold text-cream/80 drop-shadow"
              aria-hidden
            >
              {tx("Tap")}
            </span>
          )}
          {floatingCall && !bubble && !wide && !troubleOnly && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setPortrait((v) => !v)}
            aria-label={portrait ? tx("Switch to landscape") : tx("Switch to portrait")}
            title={portrait ? tx("Switch to landscape") : tx("Switch to portrait")}
            className="absolute end-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-ondark opacity-0 backdrop-blur transition duration-200 hover:bg-black/70 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          )}
          {/* Corner resize handles — desktop only (invisible/unusable on touch;
              phones use the expand/shrink toggle instead). */}
          {floatingCall &&
            !compact &&
            !bubble &&
            (["nw", "ne", "sw", "se"] as Corner[]).map((corner) => (
              <span
                key={corner}
                onPointerDown={startResize(corner)}
                className={cn(
                  "absolute z-10 h-5 w-5",
                  corner === "nw" && "start-0 top-0 cursor-nwse-resize",
                  corner === "ne" && "end-0 top-0 cursor-nesw-resize",
                  corner === "sw" && "bottom-0 start-0 cursor-nesw-resize",
                  corner === "se" && "bottom-0 end-0 cursor-nwse-resize",
                )}
              />
            ))}
        </div>,
          pipHostRef.current,
        )}

      {introOpen && staged && shouldShowGameIntro(staged) && (
        <GameIntro
          id={staged}
          onStart={dismissIntro}
          onBack={() => {
            dismissIntro();
            goBack();
          }}
          backLabel={backLabel === "Lobby" ? tx("Back to lobby") : tx("Back to {{backLabel}}", { backLabel })}
        />
      )}
      {helpOpen && staged && !introOpen && (
        <ActivityHelp id={staged} onClose={() => setHelpOpen(false)} />
      )}

      {/* Portalled to <body>: `fixed` is positioned against the nearest
          ancestor with a transform or backdrop-filter, and the room has
          several — so this sat centred on a card rather than on the screen.
          Top centre, over everything. */}
      {(linkDown || caughtUp) &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "pointer-events-none fixed left-1/2 top-3 z-[95] flex -translate-x-1/2 items-center gap-2 rounded-full border px-4 py-2 text-label font-medium shadow-lg backdrop-blur-md animate-fade-in",
              linkDown
                ? "border-amber-300/50 bg-black/70 text-amber-200"
                : "border-emerald-400/50 bg-black/70 text-emerald-200",
            )}
          >
            {linkDown ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                {tx("Reconnecting to the room…")}
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden />
                {tx("Back on — caught up")}
              </>
            )}
          </div>,
          document.body,
        )}

      {/* Squads: someone left off a full call asking to borrow a seat. */}
      {squad && callActive && <SeatRequestsBanner roomId={roomId} />}
      {squad && callActive && <JoinRequestsAlert roomId={roomId} />}

      <RoomAmbianceSheet
        open={themeOpen}
        onOpenChange={setThemeOpen}
        current={themeMood}
        onPick={(id) => void pickTheme(id)}
      />
    </main>
    </MusicRoomProvider>
  );
}

function MenuTile({
  Icon,
  label,
  active,
  badge,
  badgeTone,
  onClick,
}: {
  Icon: LucideIcon;
  label: string;
  active: boolean;
  badge?: number;
  /** "alert" = unread-style (filled, like a phone app badge). */
  badgeTone?: "alert";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      // shrink-0: these wrap onto rows of differing counts, and a shrinkable
      // tile ends up a different size per row.
      className="group flex w-[3.5rem] shrink-0 flex-col items-center gap-2"
    >
      {/* Squircle app icon — the drilled-in row's icon chip at tile size:
          the same primary wash (bg-primary/15) and amber glyph. Tinting from
          `primary` rather than white means a themed room retints these with
          everything else; a white wash would stay grey while the room warmed
          around it. */}
      <span
        className={cn(
          "relative flex aspect-square w-full items-center justify-center rounded-xl border transition duration-150 group-active:scale-90",
          active
            ? "border-primary/30 bg-primary/[0.07]"
            // Barely-there surfaces: the glyph and the outline carry the tile,
            // and the room shows through the rest. Primary hue rather than
            // white so a themed room retints them with everything else.
            : "border-primary/[0.09] bg-primary/[0.02] group-hover:bg-primary/[0.05]",
        )}
      >
        <Icon className="h-[42%] w-[42%] text-primary" strokeWidth={1.6} aria-hidden />
        {badge ? (
          <span
            data-testid={badgeTone === "alert" ? "unread-badge" : undefined}
            className={cn(
              "absolute -end-1 -top-1 z-[2] flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full border px-1 text-label font-bold shadow-md",
              badgeTone === "alert"
                ? "border-card bg-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,0.55)] animate-in zoom-in-50 duration-200"
                : "border-white/20 bg-card text-primary",
            )}
          >
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          "max-w-full truncate text-label font-medium",
          active ? "text-cream" : "text-cream/70",
        )}
      >
        {label}
      </span>
    </button>
  );
}

/** A drilled-in activity as a list row — icon chip + title + tagline +
 *  chevron. The compact form the dropup wants; the dock's big square tiles
 *  needed a grid the stage can no longer spare. */
function MenuListRow({
  Icon,
  label,
  tagline,
  active,
  onClick,
}: {
  Icon: LucideIcon;
  label: string;
  tagline?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-3.5 rounded-2xl border p-3.5 text-start transition",
        active
          ? "border-primary/30 bg-primary/[0.07]"
          : "border-primary/[0.09] bg-primary/[0.02] hover:bg-primary/[0.05]",
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
        <Icon className="h-[18px] w-[18px] text-primary" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-cream">{label}</span>
        {tagline ? (
          <span className="block truncate text-label text-muted-foreground">{tagline}</span>
        ) : null}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

/** Matches `.fridge-sticky-wrap` — used for drag clamping on stage pins. */
const NOTE_W = 148;
const NOTE_H = 156;
const STICKY_PALETTE = [
  "linear-gradient(168deg, #fffef5 0%, #fef08a 48%, #fde047 100%)",
  "linear-gradient(168deg, #fff8fb 0%, #fbcfe8 50%, #f9a8d4 100%)",
  "linear-gradient(168deg, #f7fdf9 0%, #bbf7d0 50%, #86efac 100%)",
  "linear-gradient(168deg, #f8fbff 0%, #bfdbfe 50%, #93c5fd 100%)",
];

function stickyHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 17 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** A fridge note stuck to the room — a draggable paper sticky that floats free
 *  of the stage. Position persists locally. */
function PinnedNoteCard({
  roomId,
  note,
  index,
}: {
  roomId: string;
  note: FridgeNote;
  index: number;
}) {
  useLang();
  const key = `dr:pinnote:${roomId}:${note.id}`;
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved) as { x: number; y: number };
    } catch {
      /* ignore */
    }
    return {
      x: Math.max(EDGE, window.innerWidth - NOTE_W - EDGE - index * 18),
      y: TOP_PAD + 8 + index * (NOTE_H + 14),
    };
  });
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const clamp = (x: number, y: number) => ({
    x: Math.min(Math.max(x, EDGE), Math.max(EDGE, window.innerWidth - NOTE_W - EDGE)),
    y: Math.min(Math.max(y, TOP_PAD), Math.max(TOP_PAD, window.innerHeight - NOTE_H - BOTTOM_PAD)),
  });
  const onMove = useCallback((e: PointerEvent) => {
    if (!drag.current) return;
    setPos(clamp(e.clientX - drag.current.dx, e.clientY - drag.current.dy));
  }, []);
  const onUp = useCallback(() => {
    drag.current = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  }, [onMove]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(pos));
    } catch {
      /* ignore */
    }
  }, [key, pos]);
  useEffect(
    () => () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    },
    [onMove, onUp],
  );
  function startDrag(e: React.PointerEvent) {
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const hash = stickyHash(note.id);
  const rot = ((hash % 5) - 2) * 1.1;

  return (
    <div
      onPointerDown={startDrag}
      style={{
        left: pos.x,
        top: pos.y,
        transform: `rotate(${rot}deg)`,
        ["--note-rot" as string]: `${rot}deg`,
      }}
      className="fridge-stage-pin fixed z-30 cursor-grab touch-none select-none active:cursor-grabbing"
    >
      <span className="fridge-sticky-cast" aria-hidden />
      <div
        className="fridge-sticky-paper"
        style={{ background: STICKY_PALETTE[hash % STICKY_PALETTE.length] }}
      >
        <span className="fridge-sticky-pin" aria-hidden />
        <span className="fridge-sticky-tape" aria-hidden />
        <span className="fridge-sticky-fold" aria-hidden />
        <span className="fridge-sticky-lines" aria-hidden />
        <p className="fridge-sticky-text">{note.text}</p>
        <div className="fridge-sticky-meta">
          <span className="truncate">{note.pinned_by_name || tx("Someone")}</span>
        </div>
      </div>
    </div>
  );
}
