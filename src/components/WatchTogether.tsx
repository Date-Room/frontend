import { tx, uiLocale, useLang } from "@/i18n/tx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PROGRESS_POLL_MS, useChangeOnlyState } from "@/hooks/useChangeOnlyState";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useReportBottomBarHeight } from "@/lib/bottomBar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Clock, FastForward, ListMusic, Maximize, Minimize, Pause, Play, Rewind, Volume2, VolumeX, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/EmptyState";
import { useRoomSession } from "@/context/RoomSessionContext";
import { useActivitySession } from "@/hooks/useActivitySession";
import { SyncScheduler } from "@/lib/realtime/syncScheduler";
import {
  addWatchHistory,
  fetchYoutubeTitle,
  loadWatchHistory,
  setWatchHistoryTitle,
  type WatchHistoryEntry,
  youtubeThumbnail,
  youtubeWatchUrl,
} from "@/lib/watchHistory";
import {
  WATCH_HISTORY_NAME,
  fetchMediaLibrary,
  mediaLibraryAvailable,
  mergeWatchHistory,
  syncWatchHistoryToAccount,
  type MediaItem,
} from "@/lib/mediaLibrary";
import { directVideoTitle, extractDirectVideoUrl, hlsSupported } from "@/lib/directVideo";
import type { YoutubeIframeApiPlayer, YoutubePlayerStateChangeEvent } from "@/types/youtubeIframeApi";
import { ensureYtShim } from "@/lib/ytEmbedPlayer";
import { playheadAsOfNow, playheadOf, playheadPayload } from "@/lib/playhead";
import { PlaylistPanel } from "@/components/PlaylistPanel";
import { fetchOEmbed } from "@/components/DJ";

/**
 * Watch — ported to the shared `watch` activity protocol (mobile parity):
 *  - durable state `{ video_id, playing, timestamp_seconds, last_controller }`
 *  - broadcast events `load | play | pause | seek | tick`, payload carries
 *    `{ video_id?, timestamp_seconds }`.
 * The controller (whoever last acted) emits a 2s `tick` so followers drift-correct.
 * Durable snapshots are written on load/play/pause/stop (not on every tick).
 *
 * Late join: durable state is the first source, but it is written only by
 * signed-in members, and only if one was listening when the guest pressed
 * load. So on mount we also ask the room (`sync_request`) and whoever has the
 * video answers with a `sync` (video, position, playing). Mobile ignores both
 * types (unknown events fall through its reducer), so mixed rooms are safe.
 */

function extractId(raw: string): string | null {
  const input = raw.trim();
  const clean = (s: string | null | undefined): string | null => {
    const id = (s ?? "").trim();
    return /^[\w-]{11}$/.test(id) ? id : null;
  };
  // Bare 11-char id pasted directly.
  const bare = clean(input);
  if (bare) return bare;
  // Add a protocol so URL() parses "youtube.com/..." and "youtu.be/..." too.
  const withProto = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const u = new URL(withProto);
    if (u.hostname.includes("youtu.be")) return clean(u.pathname.slice(1));
    const v = clean(u.searchParams.get("v"));
    if (v) return v;
    // /embed/ID, /shorts/ID, /live/ID, /v/ID
    const m = u.pathname.match(/\/(?:embed|shorts|live|v)\/([^/?#]+)/);
    if (m) return clean(m[1]);
  } catch {
    void 0;
  }
  return null;
}

// The controller is our own postMessage shim — privacy-hardened browsers
// block youtube.com/iframe_api outright (live-tested on Safari), so no
// external script is loaded at all.
function loadYT() {
  return ensureYtShim();
}



/** One video in the room's list. Mirrors mobile's `WatchItem`. */
export type WatchQueueItem = {
  videoId: string;
  title?: string | null;
  addedBy?: string | null;
};

/** The list off a durable row, tolerant of anything that is not one. */
export function readQueue(raw: unknown): WatchQueueItem[] {
  if (!Array.isArray(raw)) return [];
  const out: WatchQueueItem[] = [];
  for (const row of raw) {
    if (typeof row !== "object" || row == null) continue;
    const r = row as Record<string, unknown>;
    const id = typeof r.video_id === "string" ? r.video_id : typeof r.id === "string" ? r.id : null;
    if (!id) continue;
    out.push({
      videoId: id,
      title: typeof r.title === "string" ? r.title : null,
      addedBy: typeof r.added_by === "string" ? r.added_by : null,
    });
  }
  return out;
}

/** Full-screen films on a phone play sideways. Supported on Android
 *  browsers; elsewhere (iOS, desktops) the lock is refused and nothing
 *  changes, which is fine. */
function lockLandscapeOnPhones(): void {
  if (!window.matchMedia?.("(pointer: coarse)").matches) return;
  const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  void o?.lock?.("landscape").catch(() => {});
}

function unlockOrientation(): void {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* not locked, or not supported */
  }
}

export function WatchTogether() {
  useLang();
  const { t } = useTranslation();
  const room = useRoomSession();
  const { session, state: durable } = useActivitySession("watch");
  const userId = room.senderId;

  const dVideo = typeof durable?.video_id === "string" ? (durable.video_id as string) : null;
  const dPlaying = durable?.playing === true;
  const dTs = typeof durable?.timestamp_seconds === "number" ? (durable.timestamp_seconds as number) : 0;
  const lastController =
    typeof durable?.last_controller === "string" ? (durable.last_controller as string) : null;
  const dSrcUrl = typeof durable?.src_url === "string" ? (durable.src_url as string) : null;
  // The room's list. Same durable key mobile writes — see WatchItem in
  // activity_watch_module.dart. George: "For both watch and music I
  // think it makes the most sense to have a playlist manager."
  const dQueue = useMemo<WatchQueueItem[]>(
    () => readQueue(durable?.queue),
    [durable?.queue],
  );
  const lastControllerRef = useRef(lastController);
  lastControllerRef.current = lastController;

  const [queue, setQueue] = useState<WatchQueueItem[]>(dQueue);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const [listOpen, setListOpen] = useState(false);
  // "Add" in the panel puts the cursor in the link field, which is the
  // only way to add a video here — rather than a second paste box that
  // does the same job in a different place.
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const [url, setUrl] = useState("");
  const [history, setHistory] = useState<WatchHistoryEntry[]>(() => loadWatchHistory());
  // Account-synced history ("your shelf follows you"): pull the saved copy,
  // merge it into the dropdown, and push the merge back up. All best-effort;
  // localStorage stays the device fallback for guests and free accounts.
  const remoteItemsRef = useRef<MediaItem[] | null>(null);
  useEffect(() => {
    if (!mediaLibraryAvailable()) return;
    let cancelled = false;
    void fetchMediaLibrary()
      .then((lib) => {
        if (cancelled) return;
        const saved = lib.collections.find(
          (c) => c.kind === "watch" && c.name === WATCH_HISTORY_NAME,
        );
        remoteItemsRef.current = saved?.items ?? [];
        if (saved?.items.length) {
          const merged = mergeWatchHistory(loadWatchHistory(), saved.items);
          setHistory(
            merged.map((i) => ({
              videoId: i.media_id,
              url: i.url ?? youtubeWatchUrl(i.media_id),
              addedAt: i.added_at ? Date.parse(i.added_at) : Date.now(),
              title: i.title,
            })),
          );
        }
        // First visit from this device after signing in: the local history
        // climbs up to the account.
        void syncWatchHistoryToAccount(remoteItemsRef.current);
      })
      .catch(() => {
        /* offline / unauthenticated — device history stands */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // Backfill names for any past entries saved before we tracked titles.
  useEffect(() => {
    let cancelled = false;
    const missing = history.filter((e) => !e.title).map((e) => e.videoId);
    if (missing.length === 0) return;
    void (async () => {
      for (const id of missing) {
        const title = await fetchYoutubeTitle(id);
        if (cancelled) return;
        if (title) setHistory(setWatchHistoryTitle(id, title));
      }
    })();
    return () => {
      cancelled = true;
    };
    // Run once on mount; setHistory updates are self-limiting (only refetch new gaps).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Change-only: the progress poller sets these every tick, paused or not.
  const [position, setPosition] = useChangeOnlyState(0);
  const [duration, setDuration] = useChangeOnlyState(0);
  const playerRef = useRef<YoutubeIframeApiPlayer | null>(null);
  const playerShellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Fullscreen: we promote the wrapper (not the iframe) so the live YT player
  // is never re-parented — reparenting an iframe reloads it and would drop
  // watch sync. The existing ResizeObserver resizes the player when the shell
  // grows to fill the screen. Uses the native Fullscreen API (reliable full-
  // viewport, escapes the room's backdrop-filter containing block); the call
  // PiP is layered on top by RoomStage, which moves its PiP DOM into the
  // fullscreen element on `fullscreenchange` (see [data-dr-watch-fs]).
  const fullscreenWrapRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const toggleFullscreen = useCallback(() => {
    const el = fullscreenWrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => setFullscreen(false));
    } else if (el.requestFullscreen) {
      // Mark the element imperatively BEFORE requesting so it's already present
      // when the `fullscreenchange` event fires — RoomStage keys the PiP move
      // off this attribute and reacts on that same event.
      el.setAttribute("data-dr-watch-fs", "1");
      void el
        .requestFullscreen()
        .then(() => lockLandscapeOnPhones())
        .catch(() => {
          el.removeAttribute("data-dr-watch-fs");
          setFullscreen((v) => !v);
        });
    } else {
      // No Fullscreen API — fall back to the CSS `fixed inset-0` layer.
      setFullscreen((v) => !v);
    }
  }, []);
  useEffect(() => {
    const onChange = () => {
      const isFs = document.fullscreenElement === fullscreenWrapRef.current;
      setFullscreen(isFs);
      if (!isFs) {
        fullscreenWrapRef.current?.removeAttribute("data-dr-watch-fs");
        unlockOrientation();
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  // Keep the YT player sized to the shell as it grows/shrinks with fullscreen.
  useEffect(() => {
    const raf = requestAnimationFrame(() => syncPlayerSize());
    return () => cancelAnimationFrame(raf);
  }, [fullscreen]);

  function syncPlayerSize() {
    const shell = playerShellRef.current;
    const p = playerRef.current;
    if (!shell || !p?.setSize) return;
    const { width, height } = shell.getBoundingClientRect();
    if (width < 1 || height < 1) return;
    try {
      p.setSize(Math.round(width), Math.round(height));
    } catch {
      void 0;
    }
  }
  const dTsRef = useRef(dTs);
  dTsRef.current = dTs;
  // Position carried by a `sync` reply for a player that hasn't mounted yet;
  // consumed once by onReady / loadedmetadata, then falls back to durable.
  const pendingSeekRef = useRef<number | null>(null);
  const takeSeekTarget = (): number => {
    const pending = pendingSeekRef.current;
    pendingSeekRef.current = null;
    return pending != null && pending > 0 ? pending : dTsRef.current;
  };

  // Suppress window as an expiry timestamp (see original: overlapping setTimeout
  // clears would re-open the echo window early).
  const suppressUntilRef = useRef(0);
  const suppress = (ms: number) => {
    const until = Date.now() + ms;
    if (until > suppressUntilRef.current) suppressUntilRef.current = until;
  };
  const isSuppressed = () => Date.now() < suppressUntilRef.current;
  const isControllerRef = useRef(false);

  function playerIsPlaying(p: YoutubeIframeApiPlayer | null): boolean {
    const PS = window.YT?.PlayerState;
    if (!p?.getPlayerState || !PS) return false;
    return p.getPlayerState() === PS.PLAYING;
  }

  /// Tolerance is what "in sync" means in practice: inside it, nothing
  /// is touched, because a seek is more disruptive than a small offset.
  /// It was 1.5s while the incoming position was applied raw — it had
  /// to be, or every event would have yanked the video backwards by the
  /// trip time. With the age added back (playheadAsOfNow) the number
  /// arriving is honest, so the bar can come down to where George
  /// noticed the gap: "still some 1 or 2 seconds off".
  function wDriftCorrect(ts: number, tolerance = 0.8) {
    const localTime = wTime();
    if (Math.abs(ts - localTime) <= tolerance) return;
    suppress(2000);
    try {
      wSeek(ts);
    } catch {
      void 0;
    }
  }

  function driftCorrect(p: YoutubeIframeApiPlayer, ts: number, tolerance = 0.8) {
    const localTime = p.getCurrentTime?.() ?? 0;
    if (Math.abs(ts - localTime) <= tolerance) return;
    suppress(2000);
    try {
      p.seekTo?.(ts, false);
    } catch {
      void 0;
    }
  }

  // Near-perfect resume sync: both sides start playback on a shared instant.
  const schedulerRef = useRef<SyncScheduler | null>(null);
  const startPlaybackAt = useCallback((videoTime: number, asController: boolean) => {
    isControllerRef.current = asController;
    suppress(2500);
    try {
      wSeek(videoTime);
      wPlay();
    } catch {
      void 0;
    }
    setPlaying(true);
    setLivePlaying(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const sched = new SyncScheduler(room.channel, "watch", userId);
    schedulerRef.current = sched;
    const stop = sched.start((videoTime) => startPlaybackAt(videoTime, false));
    return () => {
      stop();
      schedulerRef.current = null;
    };
  }, [room.channel, userId, startPlaybackAt]);

  const [videoId, setVideoId] = useState<string | null>(dVideo);
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;
  const [playing, setPlaying] = useState<boolean>(dPlaying);
  // Actual player state (drives the bar icon) — can differ from the synced
  // `playing` intent when autoplay is blocked or we're mid-catch-up.
  const [livePlaying, setLivePlaying] = useChangeOnlyState<boolean>(false);

  // Direct-link engine — a plain <video> for MP4/WebM/MOV (and native HLS)
  // URLs; its currentTime/play/pause are the sync API, so the same shared
  // protocol drives it. When a direct video is up, the YT player unmounts.
  const [directUrl, setDirectUrl] = useState<string | null>(dSrcUrl);
  const directActive = Boolean(directUrl);
  const directActiveRef = useRef(directActive);
  directActiveRef.current = directActive;
  const directRef = useRef<HTMLVideoElement | null>(null);
  const directUrlRef = useRef(directUrl);
  directUrlRef.current = directUrl;

  // Watch puts its own bar at the bottom of the room — a different component
  // from the music bar, and the one that was silently never reporting, which
  // is why the launcher sat behind it.
  const watchBarRef = useReportBottomBarHeight(
    "watch",
    Boolean(videoId || directUrl) && !fullscreen,
  );

  /* Engine facade — control paths dispatch to whichever engine owns the
     current video. Plain functions over refs, safe inside stale closures. */
  const wPlay = () => {
    if (directActiveRef.current) {
      const v = directRef.current;
      if (!v) return;
      if (volumeRef.current > 0) {
        v.muted = false;
        v.volume = volumeRef.current / 100;
      }
      void v.play().catch(() => setLivePlaying(false));
    } else {
      playerRef.current?.unMute?.();
      playerRef.current?.playVideo?.();
    }
  };
  const wPause = () => {
    if (directActiveRef.current) directRef.current?.pause();
    else playerRef.current?.pauseVideo?.();
  };
  const wSeek = (sec: number) => {
    if (directActiveRef.current) {
      const v = directRef.current;
      if (v) v.currentTime = Math.max(0, sec);
    } else playerRef.current?.seekTo?.(Math.max(0, sec), true);
  };
  const wTime = (): number =>
    directActiveRef.current
      ? (directRef.current?.currentTime ?? 0)
      : (playerRef.current?.getCurrentTime?.() ?? 0);
  const wIsPlaying = (): boolean =>
    directActiveRef.current
      ? Boolean(directRef.current && !directRef.current.paused)
      : playerIsPlaying(playerRef.current);

  // Volume is per-viewer (not shared), persisted locally. Player starts muted
  // for autoplay-sync; touching volume (a user gesture) unmutes it.
  const [volume, setVolume] = useState(() => {
    try {
      const v = Number(localStorage.getItem("dr:watch:volume"));
      return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 100;
    } catch {
      return 100;
    }
  });
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  useEffect(() => {
    try {
      localStorage.setItem("dr:watch:volume", String(volume));
    } catch {
      void 0;
    }
    const dv = directRef.current;
    if (dv) {
      dv.volume = volume / 100;
      dv.muted = volume === 0;
    }
    const p = playerRef.current;
    if (!p) return;
    try {
      p.setVolume?.(volume);
      if (volume === 0) p.mute?.();
      else p.unMute?.();
    } catch {
      void 0;
    }
  }, [volume]);

  // The bottom bar is portalled to <body>, which is outside the room's
  // accent-scoped element — so the room-scoped CSS vars don't cascade to it.
  // Read them off this in-tree node and re-apply them on the portalled bar.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [barVars, setBarVars] = useState<React.CSSProperties>({});
  useEffect(() => {
    if (!rootRef.current) return;
    const cs = getComputedStyle(rootRef.current);
    const vars = [
      "--primary",
      "--primary-foreground",
      "--ring",
      "--amber",
      "--room-accent",
      "--room-accent-soft",
      "--card",
    ];
    const next: Record<string, string> = {};
    for (const v of vars) {
      const value = cs.getPropertyValue(v).trim();
      if (value) next[v] = value;
    }
    setBarVars((prev) => {
      // Only update if something actually changed — avoids re-render churn.
      const keys = Object.keys(next);
      const prevRec = prev as Record<string, string>;
      if (keys.length === Object.keys(prevRec).length && keys.every((k) => prevRec[k] === next[k])) {
        return prev;
      }
      return next as React.CSSProperties;
    });
  }, [videoId]);
  // Latest value for onReady's stale closure — so a reload honours the
  // persisted paused/playing state (synced via durable for both people).
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const [videoTitle, setVideoTitle] = useState<string | null>(null);

  // Pull the title from the player (no native title bar since controls are off).
  // getVideoData can be empty right after ready, so retry a few times.
  const captureTitle = useCallback(() => {
    let tries = 0;
    const grab = () => {
      const data = (
        playerRef.current as { getVideoData?: () => { title?: string } } | null
      )?.getVideoData?.();
      const title = data?.title?.trim();
      const vid = videoIdRef.current;
      if (title) {
        setVideoTitle(title);
        if (vid) setHistory(setWatchHistoryTitle(vid, title));
      } else if (tries++ < 5) {
        window.setTimeout(grab, 400);
      }
    };
    grab();
  }, []);

  function persistWatch(
    next: {
      video_id: string | null;
      playing: boolean;
      timestamp_seconds: number;
      src_url?: string | null;
      /** Pass to change the list in the same write; omitted keeps it. */
      queue?: WatchQueueItem[];
    },
    recapEvent?: { event_type: string; payload?: Record<string, unknown> },
  ) {
    // Default src_url to the live one — play/pause/seek writes must not
    // silently clear a direct video for the partner. Loading a YouTube
    // video (or stopping) passes src_url: null explicitly.
    const src_url = next.src_url !== undefined ? next.src_url : directUrlRef.current;
    // The list rides along on EVERY write. A durable persist replaces
    // the whole state object, so leaving `queue` out of a play/pause
    // write would quietly erase a list somebody built on their phone —
    // the same class of bug as the two platforms disagreeing about
    // `timestamp_seconds`, and found the same way: by looking at what
    // the other side writes.
    void session?.persist(
      {
        ...next,
        src_url,
        last_controller: userId,
        queue: (next.queue ?? queueRef.current).map((q) => ({
          video_id: q.videoId,
          ...(q.title ? { title: q.title } : {}),
          ...(q.addedBy ? { added_by: q.addedBy } : {}),
        })),
      },
      recapEvent,
    );
  }

  // Mirror durable state for late-joiners / refreshes (source of truth when the
  // broadcast wasn't heard).
  useEffect(() => {
    setQueue(dQueue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dQueue]);

  // Put names to the ids in the list.
  //
  // George: "In the list, can we retrieve the names of the videos, so
  // that the search works properly? But also looks cleaner than
  // showing the links of the videos in the play list."
  //
  // Both halves of that: a list of ids cannot be searched by name, and
  // it looks like a database. oEmbed answers for free — the same
  // lookup `fetchOEmbed` has done for Music since it was built, which
  // is also why the two platforms end up with the same string for the
  // same video.
  //
  // The names are written BACK into the shared list, so the lookup
  // happens once for the room rather than once per person per session.
  useEffect(() => {
    const unnamed = queue.filter((q) => !q.title?.trim());
    if (unnamed.length === 0) return;
    let alive = true;
    void (async () => {
      const found = new Map<string, string>();
      for (const item of unnamed) {
        const meta = await fetchOEmbed(item.videoId);
        if (meta?.title) found.set(item.videoId, meta.title);
      }
      if (!alive || found.size === 0) return;
      const named = queueRef.current.map((q) =>
        found.has(q.videoId) && !q.title?.trim()
          ? { ...q, title: found.get(q.videoId)! }
          : q,
      );
      setQueue(named);
      // `reorder` is the event that replaces the list wholesale, which
      // is what this is — the order is untouched, the names are filled
      // in. Rather than invent a `rename` the other platform would
      // have to learn.
      void session?.sendEvent("reorder", {
        queue: named.map((q) => ({
          video_id: q.videoId,
          ...(q.title ? { title: q.title } : {}),
          ...(q.addedBy ? { added_by: q.addedBy } : {}),
        })),
      });
      if (room.canPersist) {
        persistWatch({
          video_id: videoIdRef.current,
          playing: playingRef.current,
          timestamp_seconds: wTime(),
          queue: named,
        });
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue]);

  useEffect(() => {
    if (dVideo !== videoId) setVideoId(dVideo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dVideo]);
  useEffect(() => {
    if (dSrcUrl !== directUrl) setDirectUrl(dSrcUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dSrcUrl]);
  useEffect(() => {
    if (dPlaying === playing) return;
    // Ignore stale durable pauses while we're the active controller and still playing.
    if (lastController === userId && playing && !dPlaying) return;
    setPlaying(dPlaying);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dPlaying, lastController, userId]);

  const shouldMount = Boolean(videoId) && !directActive;
  const weLeadPlayback = lastController === userId || lastController === null;
  const weLeadPlaybackRef = useRef(weLeadPlayback);
  weLeadPlaybackRef.current = weLeadPlayback;

  useEffect(() => {
    if (!shouldMount || !containerRef.current) return;
    let cancelled = false;
    void loadYT().then(() => {
      if (cancelled || !containerRef.current || playerRef.current) return;
      const yt = window.YT;
      if (!yt) return;
      const shell = playerShellRef.current;
      const rect = shell?.getBoundingClientRect();
      const w = rect && rect.width > 0 ? Math.round(rect.width) : 640;
      const h = rect && rect.height > 0 ? Math.round(rect.height) : 360;
      // Mount YT into a throwaway child so React never tries to removeChild the
      // node YT replaces with its iframe ("not a child" crash on unmount).
      const mount = document.createElement("div");
      containerRef.current.appendChild(mount);
      playerRef.current = new yt.Player(mount, {
        // Privacy-enhanced host: Safari's tracking protection strips the
        // referrer to youtube.com, and YouTube refuses referrer-less embeds
        // (error 153, live-tested). The nocookie domain isn't tracker-listed.
        host: "https://www.youtube-nocookie.com",
        width: w,
        height: h,
        videoId: videoIdRef.current ?? undefined,
        // No native chrome — DateRoom drives playback so the two sides stay
        // in sync. A transparent overlay blocks YouTube's hover/click too.
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          mute: 1,
        },
        events: {
          onReady: () => {
            try {
              const p = playerRef.current;
              if (!p) return;
              syncPlayerSize();
              // Late joiners catch up locally — don't echo a play/pause burst to the room.
              suppress(3000);
              p.mute?.();
              const seekTo = takeSeekTarget();
              if (seekTo) p.seekTo?.(seekTo, true);
              if (playingRef.current) p.playVideo?.();
              else p.pauseVideo?.();
              captureTitle();
            } catch {
              void 0;
            }
          },
          onStateChange: (e: YoutubePlayerStateChangeEvent) => {
            const PS = yt.PlayerState;
            if (e.data === PS.PLAYING) {
              setLivePlaying(true);
              // Sound the moment it is actually playing. The player is built
              // with `mute: 1` purely so autoplay is never blocked — that is
              // a startup trick, not a preference, and it must not survive
              // into playback. This has to sit ABOVE the suppression check:
              // onReady suppresses for 3s and then plays, so the first
              // PLAYING event is always suppressed, which is why the video
              // stayed silent until you nudged the volume slider.
              if (volumeRef.current > 0) {
                try {
                  playerRef.current?.unMute?.();
                  playerRef.current?.setVolume?.(volumeRef.current);
                } catch {
                  void 0;
                }
              }
            } else if (e.data === PS.PAUSED || e.data === PS.ENDED) setLivePlaying(false);
            // Programmatic changes we make are suppressed, so anything reaching
            // here is a real user interaction (bottom bar OR a direct click on
            // the video). Whoever acts takes control and the change syncs.
            if (isSuppressed()) return;
            const p = playerRef.current;
            const time = p?.getCurrentTime?.() ?? 0;
            if (e.data === PS.PLAYING) {
              isControllerRef.current = true;
              setPlaying(true);
              void session?.sendEvent("play", playheadPayload(time));
              persistWatch({ video_id: videoId, playing: true, timestamp_seconds: time });
            } else if (e.data === PS.PAUSED) {
              isControllerRef.current = true;
              setPlaying(false);
              void session?.sendEvent("pause", playheadPayload(time));
              persistWatch({ video_id: videoId, playing: false, timestamp_seconds: time });
            }
          },
        },
      });
    });
    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy?.();
      } catch {
        void 0;
      }
      playerRef.current = null;
      isControllerRef.current = false;
    };
    // Create the player ONCE when a video first appears; new videos load into it
    // (below) rather than destroying/recreating — which raced with the durable
    // mirror and left a freshly-pasted video not playing until a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldMount]);

  // Load a newly-chosen video into the existing player without remounting.
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !videoId) return;
    try {
      const current = p.getVideoData?.()?.video_id;
      if (current === videoId) return;
      suppress(3000);
      setVideoTitle(null);
      if (playingRef.current) p.loadVideoById?.(videoId);
      else p.cueVideoById?.(videoId);
      if (dTsRef.current) p.seekTo?.(dTsRef.current, true);
      captureTitle();
    } catch {
      void 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  useEffect(() => {
    const shell = playerShellRef.current;
    if (!shell || !shouldMount) return;
    const ro = new ResizeObserver(() => syncPlayerSize());
    ro.observe(shell);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldMount, videoId]);

  // Apply local play/pause to the mounted player without remounting. When we
  // begin playing because the partner started (we're not the controller), also
  // seek to their durable timestamp so we jump straight into sync — this is what
  // the old "tap to sync & catch up" button did, now fully automatic.
  useEffect(() => {
    if (isSuppressed()) return;
    try {
      if (playing) {
        if (!wIsPlaying()) {
          suppress(1500);
          if (lastController !== userId) {
            const target = dTsRef.current;
            if (target > 0) wSeek(target);
          }
          wPlay();
        }
      } else if (wIsPlaying()) {
        suppress(500);
        wPause();
      }
    } catch {
      void 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // Direct video: when the element (re)mounts for a URL, catch up to the
  // shared position and honour the synced playing state. Autoplay may be
  // blocked before a first gesture; the bar's play button recovers.
  useEffect(() => {
    const v = directRef.current;
    if (!v || !directUrl) return;
    suppress(2500);
    const onLoaded = () => {
      const seekTo = takeSeekTarget();
      if (seekTo > 0) v.currentTime = seekTo;
      if (playingRef.current) {
        void v.play().catch(() => setLivePlaying(false));
      }
    };
    v.muted = volumeRef.current === 0;
    v.volume = volumeRef.current / 100;
    v.addEventListener("loadedmetadata", onLoaded);
    setVideoTitle(directVideoTitle(directUrl));
    return () => v.removeEventListener("loadedmetadata", onLoaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directUrl]);

  // Heartbeat: controller emits a `tick` every 2s for drift correction.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (!isControllerRef.current) return;
      if (wIsPlaying()) {
        void session?.sendEvent("tick", playheadPayload(wTime()));
      }
    }, 2000);
    return () => clearInterval(id);
  }, [playing, session]);

  // Receive partner events over the shared channel.
  useEffect(() => {
    if (!session) return;
    return session.onEvent((e) => {
      if (e.userId === userId) return;
      if (e.type === "sync_request") {
        // A newcomer asked what's on. Answer only if we have something
        // and we're the one driving (or nobody is), so a watch party
        // doesn't answer in chorus.
        const v = videoIdRef.current;
        const su = directUrlRef.current;
        if (!v && !su) return;
        const lc = lastControllerRef.current;
        if (lc && lc !== userId) return;
        void session.sendEvent(
          "sync",
          playheadPayload(wTime(), {
            video_id: su ? null : v,
            src_url: su,
            playing: playingRef.current,
          }),
        );
        return;
      }
      isControllerRef.current = false;
      // Aged forward to now for the events that were still playing
      // when they were sent; a pause is frozen where it stopped and
      // asks for the raw number (below).
      const ts = playheadAsOfNow(e.payload, e.timestamp, true);
      const p = playerRef.current;

      if (e.type === "load" || e.type === "sync") {
        const v = typeof e.payload.video_id === "string" ? e.payload.video_id : null;
        const su = typeof e.payload.src_url === "string" ? e.payload.src_url : null;
        const ts = playheadOf(e.payload) ?? 0;
        // A fresh load always plays; a sync reply carries the real state.
        const play = e.payload.playing !== false;
        const sync = e.type === "sync";
        if (sync && ts > 0) pendingSeekRef.current = ts;
        if (su) {
          // Partner queued a direct video.
          suppress(5000);
          setDirectUrl(su);
          setVideoId(null);
          setPlaying(play);
          if (room.canPersist && !sync) {
            persistWatch(
              { video_id: null, src_url: su, playing: true, timestamp_seconds: ts },
              { event_type: "queued_video", payload: { text: directVideoTitle(su) } },
            );
          }
          return;
        }
        setDirectUrl(null);
        if (v && v === videoId && p) {
          suppress(3000);
          setPlaying(play);
          driftCorrect(p, ts);
          return;
        }
        suppress(5000);
        setVideoId(v);
        setPlaying(play);
        // Persist on partner's behalf — keeps the chosen video alive
        // through a reload even when only one side is signed in.
        // Play/pause/seek/tick events are control noise and don't
        // need durable writes (they fire many times a second).
        if (room.canPersist && !sync) {
          persistWatch(
            { video_id: v, src_url: null, playing: true, timestamp_seconds: ts },
            v ? { event_type: "queued_video", payload: { text: `youtu.be/${v}` } } : undefined,
          );
        }
        return;
      }
      if (e.type === "play") {
        // No leader check here. It used to read
        // `lastControllerRef.current === userId` and bail out — but
        // every event reaching this point is somebody ELSE's (own
        // events return at the top of this handler), and
        // `last_controller` comes from the durable row, which only
        // play/pause/seek do NOT write. So whoever last *loaded* a
        // video stayed "the leader" forever and quietly ignored
        // everyone else's play and pause.
        //
        // George: "sometimes, pausing on mobile isnt pausing web."
        // Sometimes = whenever web was the one who queued the video.
        // Anyone can drive playback for everyone (that is the whole
        // product, and squad nights say so out loud), so a remote
        // action is followed, full stop.
        setPlaying(true);
        suppress(5000);
        try {
          if (ts != null) wDriftCorrect(ts, 0.5);
          if (!wIsPlaying()) wPlay();
        } catch {
          void 0;
        }
      } else if (e.type === "pause") {
        // Frozen: the sender stopped AT this second and has not moved
        // since, so ageing it would push everyone past the moment they
        // all paused on.
        const pausedAt = playheadOf(e.payload);
        // Squad nights: anyone can pause for everyone, so say who did.
        if (room.roomPackage === "squad" && typeof e.payload.by === "string" && e.payload.by) {
          toast.message(tx("{{by}} paused for everyone", { by: e.payload.by }));
        }
        // Same as play above: a remote pause is followed, whoever
        // loaded the video.
        setPlaying(false);
        suppress(2000);
        try {
          wPause();
          if (pausedAt != null) wDriftCorrect(pausedAt, 0.5);
        } catch {
          void 0;
        }
      } else if (e.type === "seek" || e.type === "tick") {
        if (ts != null) wDriftCorrect(ts);
      } else if (e.type === "enqueue") {
        // The same four list events mobile emits (and Music already
        // used): enqueue / jump_to / remove_track / reorder. One
        // vocabulary, so the two platforms cannot drift apart.
        const item = readQueue([e.payload.item])[0];
        if (!item) return;
        setQueue((prev) =>
          prev.some((q) => q.videoId === item.videoId) ? prev : [...prev, item],
        );
        // Nothing on yet? The first thing added becomes what is on.
        if (!videoIdRef.current && !directUrlRef.current) {
          suppress(3000);
          setVideoId(item.videoId);
          setPlaying(false);
        }
      } else if (e.type === "jump_to") {
        const id = typeof e.payload.video_id === "string" ? e.payload.video_id : null;
        if (!id) return;
        suppress(4000);
        setDirectUrl(null);
        setVideoId(id);
        setPlaying(true);
      } else if (e.type === "remove_track") {
        const id = typeof e.payload.video_id === "string" ? e.payload.video_id : null;
        if (!id) return;
        setQueue((prev) => prev.filter((q) => q.videoId !== id));
      } else if (e.type === "reorder") {
        const next = readQueue(e.payload.queue);
        // An empty list off a reorder is a dropped payload, not an
        // instruction to clear the room's list.
        if (next.length > 0) setQueue(next);
      }
    });
  }, [session, userId, videoId, room.canPersist, room.roomPackage]);

  // Ask the room what's on. Durable hydrate covers the signed-in case; this
  // covers a guest who loaded the video while nobody else had Watch open.
  useEffect(() => {
    if (!session) return;
    void session.sendEvent("sync_request", {});
  }, [session]);

  function queueVideo(id: string, sourceUrl?: string) {
    isControllerRef.current = true;
    setDirectUrl(null);
    setVideoId(id);
    setPlaying(true);
    // A pasted link joins the list as well as playing — otherwise the
    // list holds only what somebody deliberately queued and the thing
    // you are watching is missing from it. Same rule as mobile's
    // `load` reducer.
    const grew = queueRef.current.some((q) => q.videoId === id)
      ? queueRef.current
      : [...queueRef.current, { videoId: id, addedBy: userId } as WatchQueueItem];
    setQueue(grew);
    void session?.sendEvent("load", playheadPayload(0, { video_id: id }));
    persistWatch(
      {
        video_id: id,
        src_url: null,
        playing: true,
        timestamp_seconds: 0,
        queue: grew,
      },
      { event_type: "queued_video", payload: { text: `youtu.be/${id}` } },
    );
    setHistory(addWatchHistory(sourceUrl ?? youtubeWatchUrl(id), id));
    void syncWatchHistoryToAccount(remoteItemsRef.current);
  }

  // ── The list ──────────────────────────────────────────────────────
  //
  // The same four verbs as mobile and as Music, each one broadcast AND
  // persisted: broadcast so the room sees it now, persisted so it is
  // still there after a refresh.

  function enqueueToList(id: string, title?: string | null) {
    const item: WatchQueueItem = { videoId: id, title: title ?? null, addedBy: userId };
    if (queueRef.current.some((q) => q.videoId === id)) return;
    const next = [...queueRef.current, item];
    setQueue(next);
    void session?.sendEvent("enqueue", {
      item: {
        video_id: item.videoId,
        ...(item.title ? { title: item.title } : {}),
        ...(item.addedBy ? { added_by: item.addedBy } : {}),
      },
    });
    // Nothing on yet? Adding to an empty room is choosing what to
    // watch, so it becomes what is on.
    if (!videoIdRef.current && !directUrlRef.current) {
      setVideoId(id);
      setPlaying(false);
      if (room.canPersist) {
        persistWatch({ video_id: id, src_url: null, playing: false, timestamp_seconds: 0, queue: next });
      }
      return;
    }
    if (room.canPersist) {
      persistWatch({
        video_id: videoIdRef.current,
        playing: playingRef.current,
        timestamp_seconds: wTime(),
        queue: next,
      });
    }
  }

  function playFromList(entry: { id: string }) {
    isControllerRef.current = true;
    setDirectUrl(null);
    setVideoId(entry.id);
    setPlaying(true);
    void session?.sendEvent("jump_to", { video_id: entry.id });
    if (room.canPersist) {
      persistWatch({
        video_id: entry.id,
        src_url: null,
        playing: true,
        timestamp_seconds: 0,
      });
    }
  }

  function removeFromList(entry: { id: string }) {
    const next = queueRef.current.filter((q) => q.videoId !== entry.id);
    setQueue(next);
    void session?.sendEvent("remove_track", { video_id: entry.id });
    if (room.canPersist) {
      persistWatch({
        video_id: videoIdRef.current,
        playing: playingRef.current,
        timestamp_seconds: wTime(),
        queue: next,
      });
    }
  }

  function reorderList(next: { id: string }[]) {
    const byId = new Map(queueRef.current.map((q) => [q.videoId, q]));
    const ordered: WatchQueueItem[] = [];
    for (const e of next) {
      const found = byId.get(e.id);
      if (found) ordered.push(found);
    }
    if (ordered.length === 0) return;
    setQueue(ordered);
    void session?.sendEvent("reorder", {
      queue: ordered.map((q) => ({
        video_id: q.videoId,
        ...(q.title ? { title: q.title } : {}),
        ...(q.addedBy ? { added_by: q.addedBy } : {}),
      })),
    });
    if (room.canPersist) {
      persistWatch({
        video_id: videoIdRef.current,
        playing: playingRef.current,
        timestamp_seconds: wTime(),
        queue: ordered,
      });
    }
  }

  // Direct videos are deliberately NOT written to history or the account
  // shelf — a personal clip stays between the two of you.
  function queueDirect(u: string) {
    isControllerRef.current = true;
    setVideoId(null);
    setDirectUrl(u);
    setPlaying(true);
    setVideoTitle(directVideoTitle(u));
    void session?.sendEvent(
      "load",
      playheadPayload(0, { video_id: null, src_url: u }),
    );
    persistWatch(
      { video_id: null, src_url: u, playing: true, timestamp_seconds: 0 },
      { event_type: "queued_video", payload: { text: directVideoTitle(u) } },
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    const id = extractId(trimmed);
    if (id) {
      queueVideo(id, trimmed);
      setUrl("");
      return;
    }
    const direct = extractDirectVideoUrl(trimmed);
    if (direct) {
      queueDirect(direct);
      setUrl("");
      return;
    }
    toast.error(
      /\.m3u8/i.test(trimmed) && !hlsSupported()
        ? tx("This browser can't play HLS streams natively. A plain .mp4 link works everywhere.")
        : tx("That doesn't look like a YouTube link or a video file link."),
    );
  };

  const playFromHistory = (entry: WatchHistoryEntry) => {
    queueVideo(entry.videoId, entry.url);
  };

  // DateRoom-driven play/pause (the iframe's own controls are off). Broadcasts
  // + persists so the partner stays in sync.
  const togglePlayback = () => {
    if (!videoId && !directActive) return;
    const next = !livePlaying;
    isControllerRef.current = true;
    const time = wTime();
    if (next) {
      // Resume = shared future instant so both sides start together. The peer
      // gets a sync_start; we start locally after the same lead. Falls back to
      // an immediate play if the scheduler isn't ready.
      const sched = schedulerRef.current;
      if (sched) {
        sched.scheduleStart(time, (videoTime) => {
          startPlaybackAt(videoTime, true);
          persistWatch({ video_id: videoId, playing: true, timestamp_seconds: videoTime });
        });
      } else {
        startPlaybackAt(time, true);
        void session?.sendEvent("play", playheadPayload(time));
        persistWatch({ video_id: videoId, playing: true, timestamp_seconds: time });
      }
    } else {
      // Pause immediately; the partner pauses + seeks to this exact frame.
      suppress(600);
      try {
        wPause();
      } catch {
        void 0;
      }
      void session?.sendEvent("pause", playheadPayload(time, { by: room.displayName }));
      persistWatch({ video_id: videoId, playing: false, timestamp_seconds: time });
      setPlaying(false);
    }
  };

  const stopVideo = () => {
    suppress(400);
    try {
      wPause();
    } catch {
      void 0;
    }
    void session?.sendEvent("pause", playheadPayload(0));
    setPlaying(false);
    setVideoId(null);
    setDirectUrl(null);
    persistWatch({ video_id: null, src_url: null, playing: false, timestamp_seconds: 0 });
  };

  const seekTo = (t: number) => {
    const target = Math.max(0, t);
    suppress(1500);
    try {
      wSeek(target);
    } catch {
      void 0;
    }
    void session?.sendEvent("seek", playheadPayload(target));
    persistWatch({ video_id: videoId, playing, timestamp_seconds: target });
    setPosition(target);
  };
  const seekBy = (delta: number) => {
    seekTo(wTime() + delta || position + delta);
  };
  const seekFraction = (f: number) => {
    const p = playerRef.current as (YoutubeIframeApiPlayer & { getDuration?: () => number }) | null;
    const d = duration || (directActive ? directRef.current?.duration ?? 0 : p?.getDuration?.() || 0);
    if (d) seekTo(f * d);
  };

  // Position / duration for the control-bar progress.
  useEffect(() => {
    if (!videoId && !directUrl) {
      setPosition(0);
      setDuration(0);
      return;
    }
    const id = setInterval(() => {
      try {
        if (directActiveRef.current) {
          const v = directRef.current;
          if (!v) return;
          setPosition(v.currentTime ?? 0);
          if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration);
          setLivePlaying(!v.paused);
          return;
        }
        const p = playerRef.current as (YoutubeIframeApiPlayer & { getDuration?: () => number }) | null;
        if (!p?.getCurrentTime) return;
        setPosition(p.getCurrentTime() ?? 0);
        const d = p.getDuration?.() ?? 0;
        if (d) setDuration(d);
      } catch {
        void 0;
      }
    }, PROGRESS_POLL_MS);
    return () => clearInterval(id);
  }, [videoId, directUrl]);

  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  // Shared control-bar content — rendered in a fixed bottom-of-screen portal
  // while docked, and inline at the bottom of the fullscreen layer when
  // fullscreen (a fullscreen element only paints its own subtree, so the
  // portalled bar would vanish otherwise).
  const barInner = (
    <>
      <button
        type="button"
        aria-label={tx("Seek")}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          seekFraction((e.clientX - rect.left) / rect.width);
        }}
        className="group relative block h-1.5 w-full cursor-pointer bg-white/10"
      >
        <div
          className="absolute inset-y-0 start-0 bg-fill transition-[width] duration-500 ease-linear group-hover:brightness-110"
          style={{ width: `${pct}%` }}
        />
      </button>
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-1.5 pe-12">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black text-body">
          {videoId ? (
            <img alt=""
              src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
              className="h-full w-full object-cover"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          ) : (
            <span aria-hidden>🎬</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold text-cream">{videoTitle ?? tx("Watching")}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => seekBy(-10)}
            aria-label={tx("Back 10 seconds")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-cream transition hover:bg-white/10"
          >
            <Rewind className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={togglePlayback}
            aria-label={livePlaying ? tx("Pause") : tx("Play")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-primary-foreground transition hover:opacity-90"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            {livePlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => seekBy(10)}
            aria-label={tx("Forward 10 seconds")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-cream transition hover:bg-white/10"
          >
            <FastForward className="h-[18px] w-[18px]" />
          </button>
          <div className="ms-1 hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => setVolume((v) => (v === 0 ? 100 : 0))}
              aria-label={volume === 0 ? tx("Unmute") : tx("Mute")}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition hover:text-cream"
            >
              {volume === 0 ? (
                <VolumeX className="h-[18px] w-[18px]" />
              ) : (
                <Volume2 className="h-[18px] w-[18px]" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label={tx("Volume")}
              className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/15"
              style={{ accentColor: "var(--room-accent)" }}
            />
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? tx("Exit full screen") : tx("Full screen")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-cream transition hover:bg-white/10"
          >
            {fullscreen ? <Minimize className="h-[18px] w-[18px]" /> : <Maximize className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={stopVideo}
        aria-label={tx("Close player")}
        className="absolute end-2 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:text-cream"
      >
        <X className="h-[18px] w-[18px]" />
      </button>
    </>
  );

  return (
    <div ref={rootRef} className="flex flex-col h-full p-4 sm:p-5 gap-3">
      <form onSubmit={submit} className="flex gap-2">
        <Input
          ref={urlInputRef}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t("room.watchUrlPlaceholder")}
          className="focus-ring bg-secondary/60 border-white/[0.10] focus-visible:border-primary/40"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setListOpen((v) => !v)}
          aria-label={listOpen ? tx("Hide the list") : tx("Show the list")}
          aria-pressed={listOpen}
          className="focus-ring relative hidden shrink-0 rounded-full border-white/[0.10] bg-secondary/60 hover:bg-white/[0.06] sm:inline-flex"
        >
          <ListMusic className="h-4 w-4" />
          {queue.length > 0 && (
            <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-fill px-1 text-label font-semibold text-primary-foreground">
              {queue.length}
            </span>
          )}
        </Button>
        {history.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="focus-ring shrink-0 rounded-full border-white/[0.10] bg-secondary/60 hover:bg-white/[0.06] relative"
                aria-label={t("room.watchHistory")}
              >
                <Clock className="h-4 w-4" />
                <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-fill px-1 text-label font-semibold text-primary-foreground">
                  {history.length}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72 max-h-64 overflow-y-auto">
              <DropdownMenuLabel className="flex items-center gap-1.5 text-label font-semibold text-muted-foreground">
                <Clock className="h-3 w-3" />
                {t("room.watchHistory")}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {history.map((entry) => (
                <DropdownMenuItem
                  key={`${entry.videoId}-${entry.addedAt}`}
                  className="cursor-pointer gap-3 py-2.5"
                  onSelect={() => playFromHistory(entry)}
                >
                  <span className="relative flex h-9 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-black/40 text-muted-foreground">
                    <img alt=""
                      src={youtubeThumbnail(entry.videoId)}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      onError={(e) => (e.currentTarget.style.display = "none")}
                    />
                    <Play className="pointer-events-none absolute h-3.5 w-3.5 text-white/90 drop-shadow" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body">
                      {entry.title ?? tx("YouTube video")}
                    </span>
                    <span className="block text-label text-muted-foreground">
                      {new Date(entry.addedAt).toLocaleDateString(uiLocale(), {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button
          type="submit"
          className="focus-ring shrink-0 rounded-full text-primary-foreground hover:opacity-90 transition-all hover:-translate-y-px"
          style={{ backgroundColor: "var(--room-accent)" }}
        >
          {t("room.watchPlay")}
        </Button>
      </form>

      <div className="flex min-h-0 flex-1 gap-3">
      <div
        ref={fullscreenWrapRef}
        className={cn(
          "flex-1 min-h-0 flex flex-col gap-3",
          // Fullscreen: cover the viewport (the native Fullscreen API promotes
          // this element to the top layer; the fixed/inset classes also serve as
          // a fallback where the API is unavailable). Room chrome — including the
          // call PiP that RoomStage re-parents in — layers above the video.
          fullscreen && "fixed inset-0 z-[70] gap-0 bg-black p-0",
        )}
      >
        <div className="flex-1 min-h-0 flex items-center justify-center w-full">
          <div
            ref={playerShellRef}
            className={cn(
              "relative overflow-hidden bg-black",
              fullscreen
                ? "h-full w-full max-h-full max-w-full"
                : "mx-auto h-[clamp(320px,min(62vh,100%),720px)] max-h-full w-auto max-w-full aspect-video rounded-2xl border border-white/[0.08] shadow-[0_22px_60px_-22px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.04)]",
            )}
          >
            {shouldMount && (
              <div
                ref={containerRef}
                className="absolute inset-0 overflow-hidden [&_iframe]:!absolute [&_iframe]:!inset-0 [&_iframe]:!h-full [&_iframe]:!w-full"
              />
            )}
            {directUrl && (
              /* Direct link — a native element, driven by the shared controls
                 (no native chrome, same as the YT player). */
              <video
                key={directUrl}
                ref={directRef}
                src={directUrl}
                playsInline
                preload="metadata"
                className="absolute inset-0 h-full w-full bg-black object-contain"
                onClick={togglePlayback}
                onPlay={() => setLivePlaying(true)}
                onPause={() => setLivePlaying(false)}
                onEnded={() => {
                  setPlaying(false);
                  persistWatch({ video_id: null, playing: false, timestamp_seconds: 0 });
                }}
                onError={() => toast.error(tx("That video link couldn't be played."))}
              />
            )}
            {/* No shield — the user can click the video directly to play/pause.
                YouTube's onStateChange reports that interaction and we sync it to
                the partner just like the bottom-bar controls. */}
            {!videoId && !directUrl && (
              <div className="absolute inset-0">
                <EmptyState
                  variant="watch"
                  title={tx("Watch")}
                  subtitle={tx("Paste a YouTube link above, or a link to your own video file (.mp4).")}
                />
              </div>
            )}
          </div>
        </div>

        {/* In fullscreen the bar rides inside this layer (an inline flex child)
            so it isn't clipped away with the rest of the page. */}
        {fullscreen && (videoId || directUrl) && (
          <div className="relative w-full shrink-0 border-t border-white/10 bg-card/70 backdrop-blur-sm">
            {barInner}
          </div>
        )}
      </div>

      {/* The list, beside the video.
          George: "Let's have a similar behaviour on the web.. just
          adapted to the web UI and UX." Adapted means a panel next to
          the player rather than a drawer over it: on a phone the list
          has to take the screen because there is no room for both, and
          here there is. Hidden in fullscreen, where the point is the
          video. */}
      {listOpen && !fullscreen && (
        <aside className="relative hidden w-72 shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-card/60 sm:block">
          <PlaylistPanel
            title={tx("Up next")}
            subtitle={tx("Everyone sees the same list.")}
            addLabel={tx("Add a video")}
            searchHint={tx("Search the list")}
            emptyLine={tx("Paste a link to start the list.")}
            confirmNoun="watching"
            entries={queue.map((q) => ({
              id: q.videoId,
              title: q.title?.trim() ? q.title : `youtu.be/${q.videoId}`,
              subtitle: q.addedBy === userId ? tx("Added by you") : null,
              thumbnailUrl: `https://i.ytimg.com/vi/${q.videoId}/mqdefault.jpg`,
            }))}
            nowPlayingId={videoId}
            isPlaying={livePlaying}
            onPlay={playFromList}
            onRemove={removeFromList}
            onReorder={reorderList}
            onAdd={() => urlInputRef.current?.focus()}
            onClose={() => setListOpen(false)}
          />
        </aside>
      )}
      </div>

      {/* Full-width control bar at the bottom of the SCREEN — mirrors the music
          player; only present while Watch is on the stage (and not fullscreen,
          where the bar moves inside the fullscreen layer above). Portalled to
          <body> so the stage's transform/overflow doesn't trap the fixed
          positioning. */}
      {(videoId || directUrl) &&
        !fullscreen &&
        createPortal(
          <div
            ref={watchBarRef}
            style={barVars}
            className="pointer-events-auto fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-card/60 backdrop-blur-sm"
          >
            {barInner}
          </div>,
          document.body,
        )}
    </div>
  );
}
