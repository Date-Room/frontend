import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { authClient } from "@/lib/authClient";
import { getMe } from "@/lib/users";
import { getEntitlement, getBillingConfig } from "@/lib/billing";
import {
  listMyRooms,
  getRoomByCode,
  type Room,
  type RoomStateName,
  type InviteCard,
} from "@/lib/rooms";
import {
  ROOM_KINDS,
  compareByLastVisited,
  loadRoomVisits,
  markRoomVisited,
  matchesKind,
  type RoomKind,
} from "@/lib/roomList";
import { getSquadBeta } from "@/lib/squad";
import { PageShell } from "@/components/PageShell";
import { HomeNav, type Tab } from "@/components/home/HomeNav";
import { ProfilePane } from "@/components/home/ProfilePane";
import { RoomsSkeletonList } from "@/components/home/RoomAvatars";
import { ContinueCard, RecapTileRow, RoomTileRow } from "@/components/home/RoomCards";
import { NextSteps, RoomsEmptyState } from "@/components/home/RoomsStart";
import { tileSearchHay } from "@/components/home/roomView";

const ALIVE_STATES = new Set<RoomStateName>(["created", "waiting", "live", "active"]);
const ENDED_STATES = new Set<RoomStateName>(["ended", "grace"]);
// A resting or closing Together room stays on the shelf, with its
// lifecycle line instead of "Enter room": members can still look back
// and either can keep it.
const RESTING_STATES = new Set<RoomStateName>(["sub_lapsed", "closing"]);

/** How many rooms it takes before search appears. */
const SEARCH_FROM = 5;
/** Up to this many rooms, the page has space to suggest the next evening. */
const FEW_ROOMS = 2;

// 25h retention ceiling for Recap entries. After this they get swept
// from local storage and dropped from the UI — mirrors mobile.
const RECAP_RETENTION_MS = 25 * 60 * 60 * 1000;
const RECAP_SWEPT_KEY = "dr.recap.swept.v1"; // localStorage set of recently-removed room ids

const LIST = "editorial-card overflow-hidden divide-y divide-primary/15";
const TITLE = "lp-serif text-4xl font-medium text-cream sm:text-5xl";

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="relative flex-1">
      <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("app.search")}
        aria-label={t("app.search")}
        className="focus-ring h-12 w-full rounded-xl border border-border bg-background/70 pe-12 ps-11 text-cream placeholder:text-muted-foreground"
      />
      {value && (
        <button
          type="button"
          aria-label={t("app.clearSearch")}
          onClick={() => onChange("")}
          className="focus-ring absolute end-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-cream"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { t } = useTranslation();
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
  // One you can still open, so the Squad row never leads to an ended room.
  const squadRoom = rooms.find(
    (r) => r.room_kind === "squad" && (ALIVE_STATES.has(r.state) || RESTING_STATES.has(r.state)),
  );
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
  // Below this a search box has nothing to search.
  const searchable = (tab === "history" ? visibleEndedRooms : aliveRooms).length >= SEARCH_FROM;
  const q = searchable ? query.trim().toLowerCase() : "";
  const matchesQuery = (r: Room) =>
    !q || tileSearchHay(r, cardByRoomId[r.id], me?.id ? r.host_id === me.id : false).includes(q);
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
    .filter(matchesQuery)
    // Rooms you've been in first, most recent visit on top; then the ones
    // you haven't, newest-created first. The server returns creation order,
    // which says nothing about where you actually were last.
    .slice()
    .sort(byLastVisited);
  // The sort already puts the room you were in most recently first, so the
  // thing you most likely came back for is simply the head of the list.
  const continueRoom = isFiltering ? undefined : visibleAliveRooms[0];
  const listRooms = continueRoom ? visibleAliveRooms.slice(1) : visibleAliveRooms;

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

  const fewRooms = aliveRooms.length <= FEW_ROOMS;
  const noMatches = <p className="py-12 text-center text-muted-foreground">{t("app.noMatches")}</p>;

  return (
    <PageShell>
      <HomeNav tab={tab} me={me} />

      <main className="relative z-10 mx-auto min-h-screen max-w-5xl px-4 pb-28 pt-28 sm:px-6 lg:pb-16 lg:pt-32">
        {tab === "rooms" && (
          <div className="animate-fade-in space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <h1 className={TITLE}>{t("home.rooms")}</h1>
              {/* With few rooms or none, the cards below make the same offers. */}
              {!roomsLoading && !fewRooms && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <Link to="/join" className="lp-textlink">{t("app.rooms.join")}</Link>
                  <Link to="/create" className="lp-btn-line lp-btn-small">{t("app.rooms.new")}</Link>
                </div>
              )}
            </div>

            {!roomsLoading && continueRoom && (
              <ContinueCard
                room={continueRoom}
                card={cardByRoomId[continueRoom.id]}
                me={me}
                visits={visits}
                now={now}
                onTap={() => onTileTap(continueRoom)}
              />
            )}

            {/* Search and the kind filter share one row: both narrow the list. */}
            {(searchable || showKinds) && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                {searchable && <SearchBox value={query} onChange={setQuery} />}
                {showKinds && (
                  <div className="flex shrink-0 gap-6">
                    {ROOM_KINDS.map((k) => (
                      <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className="lp-choice">
                        {t(`app.kinds.${k}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {roomsLoading ? (
              <RoomsSkeletonList />
            ) : aliveRooms.length === 0 ? (
              <RoomsEmptyState
                squad={
                  hasSquadRoom
                    ? undefined
                    : squadBeta?.mode === "live"
                      ? "live"
                      : squadBeta?.status === "granted"
                        ? "beta"
                        : undefined
                }
              />
            ) : visibleAliveRooms.length === 0 ? (
              noMatches
            ) : (
              listRooms.length > 0 && (
                <section className="space-y-3">
                  {continueRoom && <h2 className="text-muted-foreground">{t("app.rooms.others")}</h2>}
                  <ul className={LIST}>
                    {listRooms.map((r) => (
                      <li key={r.id}>
                        <RoomTileRow
                          room={r}
                          card={cardByRoomId[r.id]}
                          me={me}
                          visits={visits}
                          now={now}
                          onTap={() => onTileTap(r)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            )}

            {!roomsLoading && aliveRooms.length > 0 && fewRooms && <NextSteps />}
          </div>
        )}

        {tab === "history" && (
          <div className="animate-fade-in space-y-6">
            <h1 className={TITLE}>{t("home.recap")}</h1>
            {roomsLoading ? (
              <RoomsSkeletonList />
            ) : visibleEndedRooms.length === 0 ? (
              <section className="editorial-card continue-card">
                <div className="flex flex-col items-start justify-center gap-6 p-6 sm:p-8">
                  <div>
                    <h2 className="lp-serif text-3xl font-medium text-cream">{t("app.recap.emptyTitle")}</h2>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{t("app.recap.emptyText")}</p>
                  </div>
                  <Link to="/home" className="lp-btn-line">{t("app.recap.toRooms")}</Link>
                </div>
                <img src="/landing/table.webp" alt="" />
              </section>
            ) : (
              <>
                <p className="text-muted-foreground">{t("app.recap.intro")}</p>
                {searchable && <SearchBox value={query} onChange={setQuery} />}
                {visibleEndedRooms.some(matchesQuery) ? (
                  <ul className={LIST}>
                    {visibleEndedRooms.filter(matchesQuery).map((r) => (
                      <li key={r.id}>
                        <RecapTileRow
                          room={r}
                          card={cardByRoomId[r.id]}
                          me={me}
                          visits={visits}
                          now={now}
                          onTap={() => navigate(`/room/${r.id}/recap`)}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  noMatches
                )}
              </>
            )}
          </div>
        )}

        {tab === "profile" && (
          <ProfilePane
            me={me}
            entitlement={entitlement}
            billingConfig={billingConfig}
            billingLoading={entitlementLoading || billingLoading}
            squad={
              squadRoom
                ? { state: "room", to: `/squad/room/${squadRoom.id}` }
                : hasSquadRoom || !squadBeta
                  ? undefined
                  : squadBeta.mode === "live"
                    ? { state: "live", to: "/squad/new" }
                    : squadBeta.status === "granted"
                      ? { state: "granted", to: "/squad/new" }
                      : squadBeta.status === "pending"
                        ? { state: "pending", to: "/squad" }
                        : { state: "request", to: "/squad" }
            }
            onSignOut={handleSignOut}
          />
        )}
      </main>
    </PageShell>
  );
}
