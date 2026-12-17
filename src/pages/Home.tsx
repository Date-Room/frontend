import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  Plus,
  LogOut,
  History,
  Heart,
  User,
  KeyRound,
  Search,
  Timer,
  UserPlus,
  Moon,
  Play,
  X,
  ArrowRight,
} from "lucide-react";
import { BRAND_NAME } from "@/lib/constants";
import { authClient } from "@/lib/authClient";
import { getMe, type UserMe } from "@/lib/users";
import { getEntitlement, getBillingConfig, type BillingConfig, type Entitlement } from "@/lib/billing";
import {
  listMyRooms,
  getRoomByCode,
  type Room,
  type RoomStateName,
  type InviteCard,
  type ParticipantInfo,
} from "@/lib/rooms";
import {
  ROOM_KINDS,
  lastVisitedAt,
  lastVisitedLabel,
  ROOM_KIND_CHIPS,
  ROOM_KIND_HEADINGS,
  compareByLastVisited,
  loadRoomVisits,
  markRoomVisited,
  matchesKind,
  type RoomKind,
} from "@/lib/roomList";
import { PageShell } from "@/components/PageShell";
import { ProfilePlanSection } from "@/components/ProfilePlanSection";
import { PurchaseHistory } from "@/components/billing/PurchaseHistory";
import { ShimmerSkeleton } from "@/components/ui/skeleton";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import { cn } from "@/lib/utils";
import { lifecycleView } from "@/lib/roomLifecycle";
import { FaceMark } from "@/components/FaceMark";
import { initialOf } from "@/lib/people";
import { getSquadBeta } from "@/lib/squad";

const ALIVE_STATES = new Set<RoomStateName>(["created", "waiting", "live", "active"]);
const ENDED_STATES = new Set<RoomStateName>(["ended", "grace"]);
// A resting or closing Together room stays on the shelf, with its
// lifecycle line instead of "Enter room": members can still look back
// and either can keep it.
const RESTING_STATES = new Set<RoomStateName>(["sub_lapsed", "closing"]);

type Tab = "history" | "rooms" | "profile";

/** Each tab's address. `?tab=` links from before still resolve, above. */
const TAB_PATH: Record<Tab, string> = {
  rooms: "/home",
  history: "/recap",
  profile: "/profile",
};

function useHomeTabs() {
  const { t } = useTranslation();
  return useMemo(
    () =>
      [
        { id: "rooms" as const, label: t("home.rooms"), icon: Heart },
        { id: "history" as const, label: t("home.recap"), icon: History },
        { id: "profile" as const, label: t("home.profile"), icon: User },
      ],
    [t],
  );
}

// 25h retention ceiling for Recap entries. After this they get swept
// from local storage and dropped from the UI — mirrors mobile.
const RECAP_RETENTION_MS = 25 * 60 * 60 * 1000;
const RECAP_SWEPT_KEY = "dr.recap.swept.v1"; // localStorage set of recently-removed room ids

/** "Ends in 12m" / "Ends in 3h" / "Ended" — small expiry helper for
 *  session-room tiles. Mirrors mobile `_expiryLabel`. */
function expiryLabel(when: string | null | undefined): string | null {
  if (!when) return null;
  const diff = new Date(when).getTime() - Date.now();
  if (diff <= 0) return "Ended";
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Ends in <1m";
  if (mins < 60) return `Ends in ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Ends in ${hours}h`;
  return `Ends in ${Math.floor(hours / 24)}d`;
}

/** Format "Xh Ym left" / "Ym left" / "deleted soon" from a future timestamp. */
function formatGraceCountdown(graceEndsAt: string | null, now: number): string {
  if (!graceEndsAt) return "";
  const ms = new Date(graceEndsAt).getTime() - now;
  if (ms <= 0) return "deleted soon";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h > 0) return `${h}h ${m}m left`;
  return `${m}m left`;
}

/** Best-effort partner extraction from an InviteCard. Returns the
 *  first participant whose user_id isn't us. Falls back to the host
 *  attribution when we're the guest. */
function pickPartner(card: InviteCard | undefined, me: UserMe | undefined): {
  name: string;
  photo: string | null;
} | null {
  if (!card) return null;
  for (const p of card.participants) {
    if (!p.user_id) continue;
    if (me?.id && p.user_id === me.id) continue;
    return { name: p.display_name, photo: p.photo_url };
  }
  // Fallback — if we're the guest, the host attribution is the partner.
  if (me?.id && card.host_display_name && card.participants.every((p) => p.user_id !== me.id)) {
    // We aren't on the list at all — but the host is the partner from
    // our POV iff we're a guest. We can't tell without our slot, but
    // returning the host is fine for the title.
  }
  // Try host as partner if we're not the host. Imperfect — we don't have
  // host_id on InviteCard — but the title falls through gracefully.
  return null;
}

/** Build the searchable text for a room tile — code, role, greeting,
 *  host name, every participant display name. */
function tileSearchHay(r: Room, card: InviteCard | undefined, isHost: boolean): string {
  const parts: string[] = [
    r.code,
    isHost ? "host" : "guest",
    r.greeting_headline ?? "",
    card?.host_display_name ?? "",
    ...(card?.participants ?? []).map((p) => p.display_name),
  ];
  return parts.join(" ").toLowerCase();
}

export default function Home() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const tabs = useHomeTabs();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  // Which tab is open is a property of the URL, not of component state. That
  // gives each tab its own address to share or reload, and makes the browser
  // back button move between them instead of leaving the app.
  const legacyTab = searchParams.get("tab");
  const tab: Tab =
    legacyTab === "profile"
      ? "profile"
      : legacyTab === "history"
        ? "history"
        : location.pathname.startsWith("/recap")
          ? "history"
          : location.pathname.startsWith("/profile")
            ? "profile"
            : "rooms";
  const setTab = useCallback(
    (next: Tab) => navigate(TAB_PATH[next]),
    [navigate],
  );

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: getMe,
    staleTime: 30_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const { data: entitlement, isLoading: entitlementLoading } = useQuery({
    queryKey: ["entitlement"],
    queryFn: getEntitlement,
    staleTime: 30_000,
    retry: 1,
  });
  const { data: billingConfig, isLoading: billingLoading } = useQuery({
    queryKey: ["billing-config"],
    queryFn: getBillingConfig,
    staleTime: 30_000,
    retry: 1,
  });
  const { data: rooms = [], isLoading: roomsLoading } = useQuery({
    queryKey: ["my-rooms"],
    queryFn: listMyRooms,
    staleTime: 10_000,
  });
  const hasSquadRoom = rooms.some((r) => r.room_kind === "squad");
  const { data: squadBeta } = useQuery({
    queryKey: ["squad-beta"],
    queryFn: getSquadBeta,
    staleTime: 60_000,
    enabled: !roomsLoading && !hasSquadRoom,
  });

  // Per-room invite-card fetches — gives us the partner info the
  // /v1/rooms list endpoint doesn't return. Mirrors the mobile
  // myRoomsProvider flow.
  const cardQueries = useQueries({
    queries: rooms.map((r) => ({
      queryKey: ["invite-card", r.code],
      queryFn: () => getRoomByCode(r.code),
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    })),
  });
  const cardByRoomId = useMemo(() => {
    const out: Record<string, InviteCard | undefined> = {};
    rooms.forEach((r, i) => {
      out[r.id] = cardQueries[i]?.data;
    });
    return out;
  }, [rooms, cardQueries]);

  const aliveRooms = rooms.filter(
    (r) => ALIVE_STATES.has(r.state) || (r.persistence === "persistent" && RESTING_STATES.has(r.state)),
  );
  const endedRooms = rooms.filter(
    (r) => ENDED_STATES.has(r.state) || (r.persistence !== "persistent" && RESTING_STATES.has(r.state)),
  );

  // Tick once per minute so the "Ends in Xm" / grace countdown stays
  // current without spinning up a 1s interval.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  // 25h recap retention sweep — drop ended rooms whose saved-by-server
  // timestamp is past the ceiling. We use `ended_at` (or `grace_expires_at`
  // back-derived) as a proxy for "saved at" since web doesn't have the
  // mobile local-room-store concept. Anything older than 25h since
  // ended_at is hidden + remembered locally so we don't re-show it.
  const [sweptIds, setSweptIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(RECAP_SWEPT_KEY);
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    const stale: string[] = [];
    for (const r of endedRooms) {
      const t = r.ended_at ?? r.grace_expires_at ?? r.created_at;
      if (!t) continue;
      if (now - new Date(t).getTime() > RECAP_RETENTION_MS) {
        stale.push(r.id);
      }
    }
    if (stale.length === 0) return;
    setSweptIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of stale) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(RECAP_SWEPT_KEY, JSON.stringify(Array.from(next)));
      } catch { /* ignore quota */ }
      return next;
    });
  }, [endedRooms, now]);
  const visibleEndedRooms = endedRooms.filter((r) => !sweptIds.has(r.id));

  // Search query for the unified Rooms list.
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  // Kind filter, chat-app style. Only offered once the account has both
  // kinds — a lone "All" chip filters nothing, and an empty "Squads" tab
  // advertises a dead end to anyone outside the beta.
  const [kind, setKind] = useState<RoomKind>("all");
  // Read once per render: entering a room navigates away, so the map only
  // needs to be fresh when the list is built.
  const visits = loadRoomVisits();
  const byLastVisited = (a: Room, b: Room) => compareByLastVisited(a, b, visits);
  const hasSquad = aliveRooms.some((r) => r.room_kind === "squad");
  const hasDate = aliveRooms.some((r) => r.room_kind !== "squad");
  const showKinds = hasSquad && hasDate;
  // Searching or filtering turns the page into a pure list: a "continue"
  // hero that survived a search would be hiding the very thing you searched
  // for, which is worse than losing the shortcut for a moment.
  const isFiltering = q.length > 0 || (showKinds && kind !== "all");
  const visibleAliveRooms = aliveRooms
    .filter((r) => matchesKind(r, showKinds ? kind : "all"))
    .filter((r) => {
      if (!q) return true;
      const isHost = me?.id ? r.host_id === me.id : false;
      return tileSearchHay(r, cardByRoomId[r.id], isHost).includes(q);
    })
    // Rooms you've been in first, most recent visit on top; then the ones
    // you haven't, newest-created first. The server returns creation order,
    // which says nothing about where you actually were last.
    .slice()
    .sort(byLastVisited);
  // The sort already puts the room you were in most recently first, so the
  // thing you most likely came back for is simply the head of the list.
  const continueRoom = isFiltering ? undefined : visibleAliveRooms[0];
  const listRooms = continueRoom ? visibleAliveRooms.slice(1) : visibleAliveRooms;

  // WhatsApp-style header — fade in the compact pinned title once the
  // big inline title has scrolled past.
  const [scrollY, setScrollY] = useState(0);
  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // Big inline title sits ~24px from top once scrolled past header.
  // Threshold tuned so the swap happens around when the big text
  // leaves the compact-header band.
  const compactT = Math.min(1, Math.max(0, (scrollY - 36) / 36));

  function enterRoom(r: Room) {
    // Stamps "last visited" so the list can order by where you actually
    // were, not by when the row was created.
    markRoomVisited(r.id);
    const slot = me && r.host_id === me.id ? "a" : "b";
    // Persistent rooms have no hard cutoff — never forward an
    // expires_at on the URL even if the cached Room row still carries
    // a stale session-era stamp. The LiveRoom screen keys "expired"
    // off this param; leaking it makes a live perm room read as ended.
    const exp =
      r.persistence === "persistent" || !r.expires_at
        ? ""
        : `&expires_at=${encodeURIComponent(r.expires_at)}`;
    navigate(`/room/${r.id}?slot=${slot}${exp}`);
  }

  function onTileTap(r: Room) {
    // Squad rooms have their own home between nights.
    if (r.room_kind === "squad") {
      markRoomVisited(r.id);
      navigate(`/squad/room/${r.id}`);
      return;
    }
    // Persistent (Together) rooms always open the pre-room first — camera
    // preview + host management (rotate PIN, theme, destroy) before entering.
    if (r.persistence === "persistent") {
      navigate(`/rooms/${r.id}/pre`);
      return;
    }
    const isHost = me ? r.host_id === me.id : false;
    if (isHost) {
      navigate(`/rooms/${r.id}/pre`);
    } else {
      enterRoom(r);
    }
  }

  async function handleSignOut() {
    await authClient.signOut();
    navigate("/auth");
  }

  const faceName = me?.display_name || me?.email || null;
  const initial = initialOf(faceName);

  return (
    <PageShell>
      {/* Header — logo + (desktop) tab nav + account. Compact pinned
          page title slides in on scroll on mobile. */}
      <header className="fixed top-0 left-0 right-0 z-40 glass-subtle backdrop-blur-xl border-b border-hairline">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-6">
          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl ring-1 ring-white/10">
            <img src="/dateroom-logo.png" alt={`${BRAND_NAME} logo`} className="h-full w-full object-cover" />
          </div>
          <span className="font-serif text-xl font-semibold italic text-cream">{BRAND_NAME}</span>

          {/* Mobile compact pinned title — WhatsApp-style swap-in once the
              big inline title scrolls past. `lg:hidden` because desktop
              already has a persistent tab nav in the same header band
              (Rooms / Recap / Profile to the right), which serves the
              same orientation purpose. Adding a second title there would
              just duplicate the active tab label. If we ever drop the
              desktop tab nav in favour of a different header pattern
              (e.g. logo + breadcrumb), wire a desktop version here. */}
          <div
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-base font-semibold text-cream lg:hidden"
            style={{ opacity: compactT, transition: "opacity 160ms ease-out" }}
            aria-hidden={compactT < 0.5}
          >
            {tab === "history" ? t("home.recap") : tab === "profile" ? t("home.profile") : t("home.rooms")}
          </div>

          {/* Desktop tab nav */}
          <nav className="ml-8 hidden items-center gap-1 lg:flex">
            {tabs
              .filter((item) => item.id !== "profile")
              .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={tab === item.id}
                className={cn(
                  "focus-ring relative rounded-full px-4 py-2 text-sm font-medium transition-colors",
                  tab === item.id ? "text-primary" : "text-muted-foreground hover:text-cream",
                )}
              >
                {tab === item.id && (
                  <span
                    className="absolute inset-0 -z-10 rounded-full bg-primary/15 shadow-[inset_0_0_0_1px_rgba(232,166,83,0.18)]"
                    aria-hidden
                  />
                )}
                {item.label}
              </button>
            ))}
          </nav>

          {/* Desktop account cluster */}
          <div className="ml-auto hidden items-center gap-3 lg:flex">
            <button
              type="button"
              onClick={() => setTab("profile")}
              className="flex items-center gap-2.5 rounded-full border border-hairline bg-card py-1 pl-1 pr-3.5 transition-colors hover:border-primary/25"
            >
              <UserAvatarImg
                src={me?.photo_url}
                alt=""
                className="h-7 w-7 rounded-full object-cover"
                fallback={
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-rosegold/40 to-romantic/30 font-serif text-sm text-cream">
                    <FaceMark name={faceName} />
                  </span>
                }
              />
              <span className="max-w-[10rem] truncate text-sm text-cream">{me?.display_name || me?.email?.split("@")[0]}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-cream"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main
        ref={mainRef}
        className={cn(
          "relative z-10 mx-auto min-h-screen max-w-6xl px-4 pt-20 pb-28 lg:px-6 lg:pb-16",
          tab === "profile" && "pt-[4.25rem] pb-20 lg:pb-10",
        )}
      >
        {tab === "rooms" && (
          <div className="animate-fade-in space-y-4">
            {/* Title, and the two ways to start something. "New room" is a
                normal button beside the title rather than a full-width slab:
                you come to this page to go back into a room far more often
                than to make a new one, and the slab was shouting the wrong
                one of those. */}
            <div className="flex items-center justify-between gap-3 px-2 pt-3">
              <h1 className="font-serif text-4xl font-semibold leading-tight text-cream">Rooms</h1>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/join")}
                  aria-label="Join with code"
                  className="focus-ring flex h-10 w-10 items-center justify-center rounded-full text-amber transition-colors hover:bg-amber/10"
                >
                  <KeyRound className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/create")}
                  className="btn-primary focus-ring elev-cta inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold sm:px-5"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.5} />
                  <span className="hidden sm:inline">New room</span>
                  <span className="sm:hidden">New</span>
                </button>
              </div>
            </div>

            {!roomsLoading && continueRoom ? (
              <ContinueCard
                room={continueRoom}
                card={cardByRoomId[continueRoom.id]}
                me={me}
                visits={visits}
                now={now}
                onTap={() => onTileTap(continueRoom)}
              />
            ) : null}

            {/* Search and the kind filter share one row — they are the same
                job (narrow the list) and were taking two full bands. */}
            <div className="flex flex-col gap-2.5 px-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="focus-ring w-full rounded-xl border border-hairline bg-secondary/60 py-2.5 pl-10 pr-9 text-sm text-cream placeholder:text-muted-foreground/70 focus:border-primary/30"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {showKinds && (
                <div className="flex shrink-0 gap-2">
                  {ROOM_KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={kind === k}
                      onClick={() => setKind(k)}
                      className={cn(
                        "focus-ring rounded-full px-3.5 py-1.5 text-[13px] transition-colors",
                        kind === k
                          ? "border border-primary/55 bg-primary/[0.18] font-semibold text-cream"
                          : "border border-hairline bg-secondary/60 text-muted-foreground hover:text-cream",
                      )}
                    >
                      {ROOM_KIND_CHIPS[k]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* One card, divided rows. Eight separate floating tiles in two
                ragged columns read as eight objects; a single list reads as
                one thing you scan. */}
            <section className="px-2">
              {roomsLoading ? (
                <RoomsSkeletonList />
              ) : listRooms.length === 0 ? (
                continueRoom ? null : (
                  <RoomsEmptyState
                    query={q}
                    squadEmpty={
                      hasSquadRoom
                        ? undefined
                        : squadBeta?.mode === "live"
                          ? "live"
                          : squadBeta?.status === "granted"
                            ? "beta"
                            : squadBeta
                              ? "request"
                              : undefined
                    }
                  />
                )
              ) : (
                <>
                  <p className="pb-2 pl-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    {continueRoom ? "Your other rooms" : showKinds ? ROOM_KIND_HEADINGS[kind] : "Rooms"}
                  </p>
                  <ul className="surface-tile elev-tile overflow-hidden rounded-2xl border border-hairline">
                    {listRooms.map((r, idx) => (
                      <li key={r.id}>
                        <RoomTileRow
                          room={r}
                          card={cardByRoomId[r.id]}
                          me={me}
                          onTap={() => onTileTap(r)}
                          visits={visits}
                          now={now}
                          isLast={idx === listRooms.length - 1}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        )}

        {tab === "history" && (
          <div className="animate-fade-in space-y-4">
            <div className="flex items-end justify-between px-2 pt-3">
              <h1 className="font-serif text-4xl font-semibold leading-tight text-cream">Recap</h1>
            </div>
            <p className="px-2 text-xs leading-relaxed text-amber/85">
              Recaps live for 24 hours after the room ends. After that the room and its contents are deleted permanently.
            </p>

            <div className="px-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="focus-ring w-full rounded-xl border border-hairline bg-secondary/60 py-2.5 pl-10 pr-9 text-sm text-cream placeholder:text-muted-foreground/70 focus:border-primary/30"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {visibleEndedRooms.length === 0 ? (
              <div className="space-y-2 rounded-[2rem] border border-dashed border-border px-8 py-20 text-center">
                <p className="font-serif text-lg italic text-cream">No past sessions yet.</p>
                <p className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Rooms move here once their session ends</p>
              </div>
            ) : (
              <ul className="surface-tile elev-tile overflow-hidden rounded-2xl border border-hairline">
                {visibleEndedRooms
                  .filter((r) => {
                    if (!q) return true;
                    const isHost = me?.id ? r.host_id === me.id : false;
                    return tileSearchHay(r, cardByRoomId[r.id], isHost).includes(q);
                  })
                  .map((r, i, arr) => (
                    <li key={r.id}>
                      <RecapTileRow
                        room={r}
                        card={cardByRoomId[r.id]}
                        me={me}
                        now={now}
                        isLast={i === arr.length - 1}
                        onTap={() => navigate(`/room/${r.id}/recap`)}
                      />
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}

        {tab === "profile" && (
          <ProfilePane
            me={me}
            entitlement={entitlement}
            billingConfig={billingConfig}
            billingLoading={entitlementLoading || billingLoading}
            initial={initial ?? undefined}
            onSettings={() => navigate("/settings")}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Bottom nav — mobile only. */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 glass-subtle backdrop-blur-xl border-t border-hairline lg:hidden">
        <div className="mx-auto flex h-[calc(4rem+env(safe-area-inset-bottom))] max-w-2xl px-6 pb-[env(safe-area-inset-bottom)]">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-pressed={tab === item.id}
              aria-label={item.label}
              className={cn(
                "focus-ring relative flex flex-1 flex-col items-center justify-center gap-1 transition-colors",
                tab === item.id ? "text-primary" : "text-muted-foreground hover:text-cream",
              )}
            >
              {tab === item.id && (
                <span className="absolute top-2 h-0.5 w-6 rounded-full bg-primary/80" aria-hidden />
              )}
              <item.icon
                className="h-5 w-5 transition-transform duration-200"
                fill={tab === item.id && item.id !== "history" ? "currentColor" : "none"}
                style={{ transform: tab === item.id ? "scale(1.06)" : "scale(1)" }}
              />
              <span className="text-[10px] uppercase tracking-[0.18em]">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </PageShell>
  );
}

/* ─────────────────────────── Room tile row ─────────────────────────── */

/**
 * WhatsApp-style room row used by the unified Rooms list.
 *
 * Layout:
 *   [Duo avatar (self behind, partner front)]
 *   [Title (greeting or code) + 'with <Partner>' attribution]
 *   [Ends in Xm (+ timer icon, session only) / Host or Guest]
 *
 * Persistent rooms render clean (no badge), just the role label.
 * Session rooms get the small timer-outline icon next to the
 * expiry label.
 */
/**
 * Everything the page knows about one room, derived once.
 *
 * Both the "continue" hero and the compact list row render the same room, so
 * the derivation lives here rather than inside either of them — the two
 * drifting apart (a different title, a different "with" line) is the obvious
 * way this page would rot.
 */
function roomView({
  room,
  card,
  me,
  visits,
}: {
  room: Room;
  card: InviteCard | undefined;
  me: UserMe | undefined;
  visits: Record<string, string>;
}) {
  const isHost = me?.id ? room.host_id === me.id : false;
  const isPersistent = room.persistence === "persistent";
  const lifecycle = lifecycleView(room, { meId: me?.id ?? null });
  const partner = pickPartner(card, me);
  // If we're the guest, the InviteCard host attribution is our partner.
  const effectivePartner = partner ?? (!isHost && card?.host_display_name
    ? { name: card.host_display_name, photo: card.host_photo_url }
    : null);

  // The code, until someone names the room. Tried "Our squad" as a friendlier
  // fallback for squads and it was worse: a list of unnamed squads became
  // three rows all called the same thing, with nothing to tell them apart.
  // In a list, unique beats friendly.
  const title = room.greeting_headline?.trim() || room.code;
  // A squad room matched none of the package branches below and came out
  // labelled "Try".
  const isSquad = room.room_kind === "squad";
  // "with <Name>" is a date's line; a squad has a size, and seats cap who
  // can be on the call at once.
  const squadSeats = card?.max_participants ?? 5;
  const squadSize = card?.participants?.length ?? 0;
  const withLine = isSquad
    ? squadSize > 1
      ? `${squadSize} in the squad · ${squadSeats} seats`
      : `Just you so far · ${squadSeats} seats`
    : effectivePartner?.name
      ? `with ${effectivePartner.name}`
      : null;
  const endsLine = isPersistent ? null : expiryLabel(room.expires_at);
  // Per-browser, like mobile's per-device stamp: a room only opened
  // elsewhere has none and simply shows nothing rather than a wrong time.
  const lastVisit = lastVisitedAt(room.id, visits);
  const roleWord = isHost ? "Host" : "Guest";

  // Subtle room-type label. Persistent rooms are all "Together" — Crew is an
  // account tier, not a room type, and isn't distinguishable on the room
  // itself (both use the subscription package with a 12-seat capacity).
  const typeLabel = isSquad
    ? "Squad"
    : isPersistent
      ? "Together"
      : room.package === "date_pack"
        ? "Date Pack"
        : room.package === "long_pack"
          ? "Long Pack"
          : "Try";

  return {
    isHost,
    isPersistent,
    lifecycle,
    effectivePartner,
    title,
    isSquad,
    withLine,
    endsLine,
    lastVisit,
    roleWord,
    typeLabel,
    faces: (card?.participants ?? []).map((p) => ({
      name: p.display_name ?? "",
      photo: p.photo_url ?? null,
    })),
  };
}

/**
 * "Continue" — the room you were in most recently, given its own card.
 *
 * The list below answers "which rooms do I have"; this answers "take me back
 * to the one I was just in", which is the far more common reason to be on
 * this page. It reads the same `roomView` the rows do, so the title and the
 * "with" line can never say something different here.
 */
function ContinueCard({
  room,
  card,
  me,
  visits,
  now,
  onTap,
}: {
  room: Room;
  card: InviteCard | undefined;
  me: UserMe | undefined;
  visits: Record<string, string>;
  now: number;
  onTap: () => void;
}) {
  const { title, isSquad, typeLabel, withLine, lastVisit, roleWord, faces, effectivePartner } =
    roomView({ room, card, me, visits });
  // A room you have never opened gets different words: "back into" would be
  // a lie, and it is the one case where the hero is an invitation rather
  // than a return.
  const returning = lastVisit != null;
  const when = returning ? `You were here ${lastVisitedLabel(lastVisit, now)}` : "Not opened yet";
  // "Rejoin" for the common case. A room you have never opened still says
  // "Open", because rejoining something you never joined is a lie.
  const action = returning ? "Rejoin" : isSquad ? "Open the squad" : "Open the room";

  return (
    <div className="px-2">
      <div className="editorial-card relative overflow-hidden rounded-[1.6rem] px-5 py-5 sm:px-6 sm:py-6">
        <div className="flex items-center gap-4">
          {isSquad ? (
            <SquadAvatar faces={faces} />
          ) : (
            <DuoAvatar
              meName={me?.display_name ?? ""}
              mePhoto={me?.photo_url ?? null}
              partnerName={effectivePartner?.name ?? ""}
              partnerPhoto={effectivePartner?.photo ?? null}
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-2xl leading-tight text-cream sm:text-[1.75rem]">
              {title}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-primary/75">
                {typeLabel}
              </span>
              {withLine ? (
                <>
                  <span className="text-muted-foreground/35">·</span>
                  <span className="truncate">{withLine}</span>
                </>
              ) : null}
            </p>
          </div>
          <span className="hidden shrink-0 text-[11px] uppercase tracking-[0.15em] text-muted-foreground sm:block">
            {roleWord}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <History className="h-3.5 w-3.5" strokeWidth={1.5} />
            {when}
          </span>
          <button
            type="button"
            onClick={onTap}
            className="btn-primary focus-ring elev-cta inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
          >
            {action}
            <ArrowRight className="h-4 w-4" strokeWidth={2.25} />
          </button>
        </div>
      </div>
    </div>
  );
}

function RoomTileRow({
  room,
  card,
  me,
  onTap,
  visits,
  now,
  isLast,
}: {
  room: Room;
  card: InviteCard | undefined;
  me: UserMe | undefined;
  onTap: () => void;
  /** roomId → ISO last-visited, read once by the page. */
  visits: Record<string, string>;
  /** Ticked once a minute by the page, so "14m ago" stays current. */
  now: number;
  /** Rows sit inside one card, so the last one drops its divider. */
  isLast: boolean;
}) {
  const {
    isPersistent,
    lifecycle,
    effectivePartner,
    title,
    isSquad,
    withLine,
    endsLine,
    lastVisit,
    roleWord,
    typeLabel,
    faces,
  } = roomView({ room, card, me, visits });

  return (
    <button
      type="button"
      onClick={onTap}
      className={cn(
        "focus-ring group flex w-full items-center gap-3 px-3.5 py-3.5 text-left transition-colors hover:bg-secondary/50",
        !isLast && "border-b border-hairline",
      )}
    >
      {isSquad ? (
        <SquadAvatar faces={faces} />
      ) : (
        <DuoAvatar
          meName={me?.display_name ?? ""}
          mePhoto={me?.photo_url ?? null}
          partnerName={effectivePartner?.name ?? ""}
          partnerPhoto={effectivePartner?.photo ?? null}
        />
      )}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-tight text-cream">
            {title}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={cn(
                "shrink-0 text-[10px] font-medium uppercase tracking-[0.12em]",
                isPersistent ? "text-primary/75" : "text-muted-foreground/65",
              )}
            >
              {typeLabel}
            </span>
            {withLine ? (
              <>
                <span className="shrink-0 text-muted-foreground/35">·</span>
                <span className="truncate">{withLine}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          {isPersistent && lifecycle ? (
            <span className="flex items-center gap-1 rounded-full bg-amber/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-amber/90 ring-1 ring-amber/25">
              <Moon className="h-2.5 w-2.5" />
              {lifecycle.tone === "closing"
                ? "Closing"
                : lifecycle.tone === "notice"
                  ? "Month ended"
                  : lifecycle.tone === "quiet"
                    ? "Resting"
                    : "Read only"}
            </span>
          ) : lastVisit != null ? (
            <span className="flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
              <History className="h-3 w-3" strokeWidth={1.5} />
              {lastVisitedLabel(lastVisit, now)}
            </span>
          ) : endsLine ? (
            <span className="flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
              <Timer className="h-3 w-3" strokeWidth={1.5} />
              {endsLine}
            </span>
          ) : (
            <span className="h-3.5" />
          )}
          <span className="text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
            {roleWord}
          </span>
        </div>
      </div>
    </button>
  );
}

/** Compact recap row — same shape, with grace countdown instead of "Ends in". */
function RecapTileRow({
  room,
  card,
  me,
  now,
  isLast,
  onTap,
}: {
  room: Room;
  card: InviteCard | undefined;
  me: UserMe | undefined;
  now: number;
  isLast: boolean;
  onTap: () => void;
}) {
  const isHost = me?.id ? room.host_id === me.id : false;
  const partner = pickPartner(card, me);
  const effectivePartner = partner ?? (!isHost && card?.host_display_name
    ? { name: card.host_display_name, photo: card.host_photo_url }
    : null);
  const title = room.greeting_headline?.trim() || room.code;
  const remaining = formatGraceCountdown(room.grace_expires_at, now);
  const urgent = room.grace_expires_at
    ? new Date(room.grace_expires_at).getTime() - now < 60 * 60 * 1000
    : false;

  return (
    <button
      type="button"
      onClick={onTap}
      className={cn(
        "focus-ring group flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-white/[0.025]",
        !isLast && "border-b border-hairline",
      )}
    >
      <DuoAvatar
        meName={me?.display_name ?? ""}
        mePhoto={me?.photo_url ?? null}
        partnerName={effectivePartner?.name ?? ""}
        partnerPhoto={effectivePartner?.photo ?? null}
      />
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-tight text-cream">{title}</p>
          {effectivePartner?.name && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              with {effectivePartner.name}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          {remaining && (
            <span className={cn("text-[11px] tabular-nums", urgent ? "text-rose" : "text-muted-foreground")}>
              {remaining}
            </span>
          )}
          <span className="mt-0.5 text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
            {isHost ? "Host" : "Guest"}
          </span>
        </div>
      </div>
    </button>
  );
}

/**
 * Duo avatar — always renders TWO overlapping circles so every tile
 * reads as 'two seats'. Self goes behind (left), partner in front
 * (right). When no partner has joined yet the partner slot shows a
 * person-plus glyph so the empty seat reads as 'waiting for someone'.
 */
/**
 * A squad room's avatar: a huddle of faces with a +N overflow, rather than
 * the two overlapping circles a date gets. Two circles literally say "a
 * room for two", which is the one thing a squad isn't.
 */
function SquadAvatar({ faces }: { faces: { name: string; photo: string | null }[] }) {
  const shown = faces.slice(0, 3);
  // Counted from who has actually joined, never from seats — "+3" on an
  // empty room would be claiming people who aren't there.
  const hidden = faces.length - shown.length;
  const initial = (n: string | undefined) => initialOf(n);
  return (
    <div className="relative h-12 w-[60px] shrink-0">
      {[0, 1].map((i) => (
        <DuoCircle
          key={i}
          photo={shown[i]?.photo ?? null}
          initial={initial(shown[i]?.name)}
          className={cn("absolute top-0 h-7 w-7", i === 0 ? "left-0" : "left-5")}
        />
      ))}
      {hidden > 0 ? (
        <span className="absolute left-2.5 top-5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-primary/20 text-[11px] font-bold text-primary">
          +{hidden}
        </span>
      ) : (
        <DuoCircle
          photo={shown[2]?.photo ?? null}
          initial={initial(shown[2]?.name)}
          className="absolute left-2.5 top-5 h-7 w-7"
        />
      )}
    </div>
  );
}

function DuoAvatar({
  meName,
  mePhoto,
  partnerName,
  partnerPhoto,
}: {
  meName: string;
  mePhoto: string | null;
  partnerName: string;
  partnerPhoto: string | null;
}) {
  const partnerEmpty = !partnerName && !partnerPhoto;
  return (
    <div className="relative h-12 w-[60px] shrink-0">
      {/* Self — behind, left edge. */}
      <DuoCircle
        photo={mePhoto}
        initial={initialOf(meName)}
        className="absolute left-0 top-1"
      />
      {/* Partner — in front, right edge. */}
      <DuoCircle
        photo={partnerPhoto}
        initial={initialOf(partnerName)}
        awaitingJoin={partnerEmpty}
        className="absolute left-[22px] top-1"
      />
    </div>
  );
}

function DuoCircle({
  photo,
  initial,
  awaitingJoin,
  className,
}: {
  photo: string | null;
  initial: string | null | undefined;
  awaitingJoin?: boolean;
  className?: string;
}) {
  const placeholder = (
    <div
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-full ring-2 ring-background",
        awaitingJoin ? "bg-secondary" : "bg-primary/15",
        className,
      )}
    >
      {awaitingJoin ? (
        <UserPlus className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
      ) : initial && initial !== "·" ? (
        <span className="text-[13px] font-semibold text-primary">{initial}</span>
      ) : (
        <User className="h-4 w-4 text-primary" strokeWidth={1.5} />
      )}
    </div>
  );
  if (!photo) return placeholder;
  return (
    <div
      className={cn(
        "h-9 w-9 overflow-hidden rounded-full ring-2 ring-background",
        className,
      )}
    >
      <UserAvatarImg
        src={photo}
        fallback={placeholder}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

/* ─────────────────────────── Skeleton row ─────────────────────────── */

function RoomsSkeletonList() {
  return (
    <ul className="grid gap-2.5 lg:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <li
          key={i}
          className="surface-tile elev-tile flex items-center gap-3 rounded-2xl border border-hairline px-3.5 py-3.5"
        >
          <div className="relative h-12 w-[60px] shrink-0">
            <ShimmerSkeleton circle={36} className="absolute left-0 top-1 ring-2 ring-background" />
            <ShimmerSkeleton circle={36} className="absolute left-[22px] top-1 ring-2 ring-background" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <ShimmerSkeleton width={140} height={12} />
              <ShimmerSkeleton width={90} height={10} />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <ShimmerSkeleton width={60} height={10} />
              <ShimmerSkeleton width={36} height={10} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function RoomsEmptyState({
  query,
  squadEmpty,
}: {
  query: string;
  /** request: beta, not in yet. beta: granted, no room yet. live: anyone can open one. */
  squadEmpty?: "request" | "beta" | "live";
}) {
  if (query) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <p className="text-sm text-muted-foreground">No matches.</p>
      </div>
    );
  }
  if (squadEmpty) {
    const live = squadEmpty === "live";
    const request = squadEmpty === "request";
    return (
      <div className="flex flex-col items-center justify-center space-y-5 rounded-[2rem] border border-dashed border-border px-8 py-16 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 via-primary/10 to-transparent ring-1 ring-primary/25">
          <UserPlus className="h-9 w-9 text-primary/75" strokeWidth={1.25} />
        </div>
        <div className="max-w-sm space-y-2">
          <p className="font-serif text-xl italic text-cream">
            {live ? "Open a squad room" : request ? "Request a squad room" : "Enter your squad room"}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {live
              ? "Pick seats, name it if you like, then buy nights when you want to start."
              : request
                ? "Squad is in beta. Tell us about your group and we'll let you in."
                : "You're in the Squad beta. Tap below to enter — we use the group size from your request."}
          </p>
        </div>
        <Link
          to={request ? "/squad" : "/squad/new"}
          className="btn-primary focus-ring inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
        >
          {live ? "Open a room" : request ? "Request access" : "Enter room"}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <p className="max-w-xs text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          Joining a friend&apos;s squad? Use the key beside New room
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center space-y-5 rounded-[2rem] border border-dashed border-border px-8 py-16 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-primary/25 via-primary/10 to-transparent ring-1 ring-primary/25">
        <Heart className="h-9 w-9 text-primary/75" strokeWidth={1.25} />
      </div>
      <div className="max-w-xs space-y-2">
        <p className="font-serif text-xl italic text-cream">No rooms yet.</p>
        <p className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Create one and share the invite</p>
      </div>
    </div>
  );
}

/* ─────────────────────────── Profile pane ─────────────────────────── */

function ProfilePane({
  me,
  entitlement,
  billingConfig,
  billingLoading,
  initial,
  onSettings,
  onSignOut,
}: {
  me: UserMe | undefined;
  entitlement: Entitlement | undefined;
  billingConfig: BillingConfig | undefined;
  billingLoading: boolean;
  initial: string | undefined;
  onSettings: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="animate-float-up">
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Identity strip — full width */}
        <div className="editorial-card p-4 lg:col-span-12 lg:flex lg:items-center lg:gap-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <UserAvatarImg
              src={me?.photo_url}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full border-2 border-rosegold/20 object-cover sm:h-14 sm:w-14"
              fallback={
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-rosegold/20 bg-gradient-to-br from-rosegold/30 to-romantic/30 font-serif text-xl text-cream sm:h-14 sm:w-14 sm:text-2xl">
                  {initial}
                </div>
              }
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-base font-medium text-cream sm:text-lg">
                  {me?.display_name || me?.email?.split("@")[0]}
                </p>
                {entitlement && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-primary">
                    {entitlement.account_tier_label}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground lg:text-sm">{me?.email}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 lg:mt-0 lg:shrink-0">
            <button
              type="button"
              onClick={onSettings}
              className="focus-ring inline-flex items-center gap-2 rounded-full border border-hairline bg-secondary/60 px-3.5 py-2 text-sm text-cream transition hover:bg-white/[0.06]"
            >
              <User className="h-4 w-4 text-muted-foreground" />
              Manage profile
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="focus-ring inline-flex items-center gap-2 rounded-full border border-hairline bg-secondary/60 px-3.5 py-2 text-sm text-cream transition hover:bg-white/[0.06]"
            >
              <LogOut className="h-4 w-4 text-muted-foreground" />
              Sign out
            </button>
          </div>
        </div>

        {/* Plans fill the rest of the view */}
        <div className="lg:col-span-12">
          <ProfilePlanSection
            entitlement={entitlement}
            billingConfig={billingConfig}
            loading={billingLoading}
          />
        </div>
        <details className="lg:col-span-12 group">
          <summary className="focus-ring cursor-pointer list-none rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-2.5 text-center text-sm text-muted-foreground transition hover:bg-white/[0.04] [&::-webkit-details-marker]:hidden">
            Purchase history
            <span className="ml-1 text-primary group-open:hidden">· show</span>
            <span className="ml-1 text-primary hidden group-open:inline">· hide</span>
          </summary>
          <div className="mt-3">
            <PurchaseHistory />
          </div>
        </details>
      </div>
    </div>
  );
}
