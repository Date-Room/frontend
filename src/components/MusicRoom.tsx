import { tx, useLang } from "@/i18n/tx";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PROGRESS_POLL_MS, useChangeOnlyState } from "@/hooks/useChangeOnlyState";
import { ArrowLeft, GripVertical, ListMusic, Music, Pause, Play, Plus, Repeat, Repeat1, Search, SkipBack, SkipForward, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { useReportBottomBarHeight } from "@/lib/bottomBar";
import { Input } from "@/components/ui/input";
import { useRoomSession } from "@/context/RoomSessionContext";
import { useActivitySession } from "@/hooks/useActivitySession";
import { SyncScheduler } from "@/lib/realtime/syncScheduler";
import {
  extractScUrl,
  fetchScOEmbed,
  isScShortLink,
  loadScApi,
  scPlayerSrc,
  type ScWidget,
} from "@/lib/soundcloud";
import {
  SpotifyResolveError,
  extractSpotifyTrackUrl,
  resolveSpotifyToYoutube,
} from "@/lib/spotify";
import { cn } from "@/lib/utils";
import type { YoutubeIframeApiPlayer, YoutubePlayerStateChangeEvent } from "@/types/youtubeIframeApi";
import { extractId, fetchOEmbed, loadYT, type DjTrack, type OEmbed } from "@/components/DJ";
import { EmptyState } from "@/components/EmptyState";
import { PlaylistShelf } from "@/components/PlaylistShelf";
import { playheadOf, playheadPayload } from "@/lib/playhead";
import {
  MusicCtx,
  useMusicRoom,
  type MusicCtxValue,
  type Reaction,
  type RepeatMode,
} from "@/components/musicRoomContext";

/**
 * MusicRoom — the persistent-room take on Music. No turns: it's a simple shared
 * player. Anyone can add songs, reorder the queue, and play/pause/skip; state
 * syncs to both sides. The playback engine lives in a provider that stays
 * mounted for the whole room so music keeps going regardless of the stage.
 * The stage renders {@link MusicLibrary} (add + reorderable queue) and
 * {@link MusicPlayerBar} docks at the bottom of the screen.
 */

export function MusicRoomProvider({
  watchActive = false,
  children,
}: {
  /** Mute music while a video is on the stage so audio doesn't clash. */
  watchActive?: boolean;
  children: ReactNode;
}) {
  useLang();
  const room = useRoomSession();
  const userId = room.senderId;
  const { session, state: durable } = useActivitySession("dj");

  const nowPlaying = (durable?.now_playing ?? null) as DjTrack | null;
  const rawQueue = useMemo<DjTrack[]>(() => {
    const raw = durable?.queue;
    if (!Array.isArray(raw)) return [];
    return raw.filter((t): t is DjTrack => !!t && typeof (t as DjTrack).id === "string");
  }, [durable?.queue]);
  const currentId = nowPlaying?.id ?? null;
  // One ordered playlist. `queue` (durable) holds the full list; the current
  // song lives *in place*, not pinned to the top. (Legacy state stored the
  // current separately, so fold it in if it's missing.)
  const tracks = useMemo<DjTrack[]>(() => {
    if (nowPlaying && !rawQueue.some((t) => t.id === nowPlaying.id)) return [nowPlaying, ...rawQueue];
    return rawQueue;
  }, [nowPlaying, rawQueue]);
  const currentIdx = tracks.findIndex((t) => t.id === currentId);
  const upcomingCount = currentIdx >= 0 ? tracks.length - currentIdx - 1 : tracks.length;
  const playing = durable?.playing === true;
  const silence = durable?.silence === true;
  // Player dismissed (shared + persisted). The list is kept; only "Clear list"
  // empties it. Any play action re-opens (persistDj resets closed to false).
  const closed = durable?.closed === true;
  const repeat: RepeatMode =
    durable?.repeat === "all" || durable?.repeat === "one" ? durable.repeat : "none";
  const videoId = nowPlaying?.video_id ?? null;
  const lastController = typeof durable?.last_controller === "string" ? durable.last_controller : null;
  const dTsRef = useRef(0);
  dTsRef.current = typeof durable?.timestamp_seconds === "number" ? (durable.timestamp_seconds as number) : 0;

  const [meta, setMeta] = useState<OEmbed | null>(null);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [needsAudioGesture, setNeedsAudioGesture] = useState(false);
  // Volume is per-listener, persisted locally (not shared with the partner).
  const [volume, setVolume] = useState(() => {
    try {
      const v = Number(localStorage.getItem("dr:music:volume"));
      return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 80;
    } catch {
      return 80;
    }
  });
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  useEffect(() => {
    try {
      localStorage.setItem("dr:music:volume", String(volume));
    } catch {
      /* ignore */
    }
  }, [volume]);
  // Change-only: the progress poller sets these every tick, paused or not.
  const [position, setPosition] = useChangeOnlyState(0);
  const [duration, setDuration] = useChangeOnlyState(0);

  const playerRef = useRef<YoutubeIframeApiPlayer | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // SoundCloud engine — a hidden widget iframe mirroring the hidden YT player.
  // Position/duration are cached from widget events (its getters are async).
  const scContainerRef = useRef<HTMLDivElement>(null);
  const scRef = useRef<{ widget: ScWidget | null; pos: number; dur: number; playing: boolean; url: string | null }>(
    { widget: null, pos: 0, dur: 0, playing: false, url: null },
  );
  const scActive = nowPlaying?.source === "soundcloud";
  const scUrl = scActive ? (nowPlaying?.sc_url ?? null) : null;
  const scActiveRef = useRef(scActive);
  scActiveRef.current = scActive;

  /* Engine facade — every control path goes through these so play/pause/
     seek/volume land on whichever engine owns the current track. Plain
     functions reading refs, so event listeners bound once stay fresh. */
  const engPlay = () => {
    if (scActiveRef.current) scRef.current.widget?.play();
    else {
      playerRef.current?.unMute?.();
      playerRef.current?.playVideo?.();
    }
  };
  const engPause = () => {
    if (scActiveRef.current) scRef.current.widget?.pause();
    else playerRef.current?.pauseVideo?.();
  };
  const engSeek = (sec: number) => {
    if (scActiveRef.current) {
      scRef.current.widget?.seekTo(Math.max(0, sec) * 1000);
      scRef.current.pos = Math.max(0, sec);
    } else playerRef.current?.seekTo?.(Math.max(0, sec), true);
  };
  const engSetVolume = (v: number) => {
    if (scActiveRef.current) scRef.current.widget?.setVolume(v);
    else {
      playerRef.current?.setVolume?.(v);
      if (v === 0) playerRef.current?.mute?.();
      else playerRef.current?.unMute?.();
    }
  };
  const engTime = (): number =>
    scActiveRef.current ? scRef.current.pos : (playerRef.current?.getCurrentTime?.() ?? 0);
  const engIsPlaying = (): boolean => {
    if (scActiveRef.current) return scRef.current.playing;
    if (!window.YT || !playerRef.current?.getPlayerState) return false;
    return playerRef.current.getPlayerState() === window.YT.PlayerState.PLAYING;
  };
  const suppressUntilRef = useRef(0);
  const suppress = (ms: number) => {
    const until = Date.now() + ms;
    if (until > suppressUntilRef.current) suppressUntilRef.current = until;
  };
  const isSuppressed = () => Date.now() < suppressUntilRef.current;
  // Guests can't write durable state: their enqueue lands only when a
  // signed-in member is in the room to persist it. Until then the guest
  // keeps what it queued and replays it when someone arrives and asks
  // (`sync_request`, sent when this provider mounts). Pruned as tracks land.
  const pendingRef = useRef<DjTrack[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  useEffect(() => {
    if (pendingRef.current.length === 0) return;
    const landed = new Set(tracks.map((t) => t.id));
    pendingRef.current = pendingRef.current.filter((t) => !landed.has(t.id));
    setPendingCount(pendingRef.current.length);
  }, [tracks]);
  const replayTimersRef = useRef<number[]>([]);
  useEffect(() => () => replayTimersRef.current.forEach((t) => window.clearTimeout(t)), []);
  const rememberPending = (track: DjTrack) => {
    if (room.canPersist) return;
    pendingRef.current = [...pendingRef.current, track];
    setPendingCount(pendingRef.current.length);
  };
  // Whoever last pressed play/pause/added is the drift "leader" so only one
  // side emits ticks (avoids the two clients fighting over the timeline).
  const isController = lastController === userId;
  const isControllerRef = useRef(isController);
  isControllerRef.current = isController;
  // Latest play state for onReady (which captures a stale closure otherwise) —
  // so a reload respects the persisted paused/playing state for both people.
  const playingRef = useRef(playing);
  playingRef.current = playing;

  // Recovery (Safari and friends): when the browser blocks audio that
  // started from someone else's tap, the player is rebuilt INSIDE the
  // user's own tap — a player created during a gesture is allowed to play
  // with sound. See `enableAudio`, which is the only thing that triggers
  // this now.
  //
  // George: "there's a bug on the music player on web.. sometimes, it shows
  // a video pop up on the bottom left. That should never happen. The whole
  // idea is to not stream video." …and then, after a first attempt that
  // merely cropped it down to YouTube's control strip: "I still see the
  // mini video player in music on web. I shouldn't !!!!!"
  //
  // He is right twice. This used to flip itself on the moment audio was
  // blocked and show the player — 280x158 of YouTube, picture and all — so
  // that the unmute tap could land inside the iframe. A music room does not
  // show video, so there is no size of video that is the answer: the player
  // stays invisible and the prompt is ours.
  const recoveryRef = useRef(false);
  const [playerEpoch, setPlayerEpoch] = useState(0);

  // Near-perfect resume sync — both sides start on a shared instant.
  const schedulerRef = useRef<SyncScheduler | null>(null);
  const startPlaybackAt = useCallback((videoTime: number) => {
    suppress(2500);
    try {
      engSeek(videoTime);
      engSetVolume(volumeRef.current);
      engPlay();
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const sched = new SyncScheduler(room.channel, "dj", userId);
    schedulerRef.current = sched;
    const stop = sched.start((videoTime) => startPlaybackAt(videoTime));
    return () => {
      stop();
      schedulerRef.current = null;
    };
  }, [room.channel, userId, startPlaybackAt]);

  const persistDj = useCallback(
    (patch: Record<string, unknown>, recapEvent?: { event_type: string; payload?: Record<string, unknown> }) => {
      void session?.persist(
        {
          // pass the (unused-on-web) turn field through untouched
          turn: durable?.turn ?? {},
          now_playing: nowPlaying,
          queue: rawQueue,
          playing,
          timestamp_seconds: dTsRef.current,
          last_controller: userId,
          silence,
          repeat,
          closed: false,
          ...patch,
        },
        recapEvent,
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, durable?.turn, nowPlaying, rawQueue, playing, silence, repeat, userId],
  );

  useEffect(() => {
    if (!videoId) {
      setMeta(null);
      return;
    }
    void fetchOEmbed(videoId).then(setMeta);
  }, [videoId]);

  const shouldMountPlayer = Boolean(videoId) && !silence;

  // Hidden YouTube audio player — lives in the provider so it survives stage
  // changes (music keeps playing when you browse other activities).
  useEffect(() => {
    if (!shouldMountPlayer || !containerRef.current) return;
    let cancelled = false;
    void loadYT().then(() => {
      if (cancelled || !containerRef.current || playerRef.current) return;
      const yt = window.YT;
      if (!yt) return;
      // Mount YT into a throwaway child (YT replaces the node it's given with an
      // iframe). If we handed it our React-owned div, React would later try to
      // removeChild a node YT swapped out → "not a child" crash.
      const mount = document.createElement("div");
      containerRef.current.appendChild(mount);
      // A rebuild from a tap wants sound immediately; it never wants
      // YouTube's chrome, because nothing here is ever on screen.
      const recovering = recoveryRef.current;
      playerRef.current = new yt.Player(mount, {
        // Privacy-enhanced host — see WatchTogether: referrer-less embeds
        // fail with error 153 under Safari's tracking protection.
        host: "https://www.youtube-nocookie.com",
        videoId: videoId ?? undefined,
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          controls: 0,
          // Muted autoplay is always permitted, so a cold start stays
          // muted until something unmutes it; a rebuild from the user's
          // own tap may start with sound, which is the whole point of it.
          mute: recovering ? 0 : 0,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            try {
              playerRef.current?.setVolume?.(volume);
              if (dTsRef.current) playerRef.current?.seekTo?.(dTsRef.current, true);
              if (playingRef.current) {
                playerRef.current?.unMute?.();
                playerRef.current?.playVideo?.();
                recoveryRef.current = false;
              } else {
                // Persisted paused → stay paused on reload (don't autoplay).
                playerRef.current?.pauseVideo?.();
              }
            } catch {
              /* ignore */
            }
          },
          onStateChange: (e: YoutubePlayerStateChangeEvent) => {
            const PS = yt.PlayerState;
            // Song finished — the controller auto-advances (respects repeat).
            if (e.data === PS.ENDED) {
              if (isControllerRef.current) advanceRef.current(true);
              return;
            }
            if (isSuppressed()) return;
            if (!isControllerRef.current && e.data === PS.UNSTARTED && playing) setNeedsAudioGesture(true);
            if (e.data === PS.PLAYING && playerRef.current?.isMuted?.() !== true) {
              setNeedsAudioGesture(false);
              recoveryRef.current = false;
            }
            if (!isControllerRef.current) return;
            const time = playerRef.current?.getCurrentTime?.() ?? 0;
            if (e.data === PS.PLAYING) {
              void session?.sendEvent("play", playheadPayload(time));
              persistDj({ playing: true, timestamp_seconds: time, silence: false });
            } else if (e.data === PS.PAUSED) {
              void session?.sendEvent("pause", playheadPayload(time));
              persistDj({ playing: false, timestamp_seconds: time });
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
        /* ignore */
      }
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldMountPlayer, videoId, playerEpoch]);

  // Controller-side state sync, shared by both engines. Kept in a ref so the
  // SoundCloud widget's once-bound listeners never go stale.
  const engineStateSyncRef = useRef<(isPlaying: boolean) => void>(() => {});
  engineStateSyncRef.current = (isPlayingNow: boolean) => {
    if (isSuppressed()) return;
    if (!isControllerRef.current) return;
    const time = engTime();
    if (isPlayingNow) {
      void session?.sendEvent("play", playheadPayload(time));
      persistDj({ playing: true, timestamp_seconds: time, silence: false });
    } else {
      void session?.sendEvent("pause", playheadPayload(time));
      persistDj({ playing: false, timestamp_seconds: time });
    }
  };

  // Hidden SoundCloud widget — the SC counterpart of the YT effect above.
  const shouldMountSc = Boolean(scUrl) && !silence;
  useEffect(() => {
    if (!shouldMountSc || !scContainerRef.current || !scUrl) return;
    let cancelled = false;
    void loadScApi().then(() => {
      if (cancelled || !scContainerRef.current) return;
      const SC = window.SC;
      if (!SC) return;
      if (scRef.current.widget) {
        // Widget already mounted — load the new track into it.
        if (scRef.current.url !== scUrl) {
          scRef.current.url = scUrl;
          scRef.current.pos = 0;
          scRef.current.widget.load(scUrl, {
            auto_play: playingRef.current,
            callback: () => {
              scRef.current.widget?.setVolume(volumeRef.current);
              if (dTsRef.current) scRef.current.widget?.seekTo(dTsRef.current * 1000);
              scRef.current.widget?.getDuration((ms) => {
                scRef.current.dur = ms / 1000;
              });
            },
          });
        }
        return;
      }
      const iframe = document.createElement("iframe");
      iframe.allow = "autoplay";
      iframe.width = "100%";
      iframe.height = "100%";
      iframe.src = scPlayerSrc(scUrl);
      scContainerRef.current.appendChild(iframe);
      const w = SC.Widget(iframe);
      scRef.current.widget = w;
      scRef.current.url = scUrl;
      const E = SC.Widget.Events;
      w.bind(E.READY, () => {
        w.setVolume(volumeRef.current);
        if (dTsRef.current) w.seekTo(dTsRef.current * 1000);
        if (playingRef.current) w.play();
        w.getDuration((ms) => {
          scRef.current.dur = ms / 1000;
        });
      });
      w.bind(E.PLAY_PROGRESS, (d) => {
        const ms = (d as { currentPosition?: number } | undefined)?.currentPosition;
        if (typeof ms === "number") scRef.current.pos = ms / 1000;
      });
      w.bind(E.PLAY, () => {
        scRef.current.playing = true;
        setNeedsAudioGesture(false);
        engineStateSyncRef.current(true);
      });
      w.bind(E.PAUSE, () => {
        scRef.current.playing = false;
        engineStateSyncRef.current(false);
      });
      w.bind(E.FINISH, () => {
        if (isControllerRef.current) advanceRef.current(true);
      });
      w.bind(E.ERROR, () => {
        // Un-embeddable or removed track — the controller skips it for both.
        if (isControllerRef.current) advanceRef.current(true);
      });
    });
    return () => {
      cancelled = true;
      if (!shouldMountSc || !scUrl) return;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldMountSc, scUrl]);

  // Tear the widget down only when SoundCloud leaves the stage entirely
  // (track-to-track changes reuse it via widget.load above).
  useEffect(() => {
    if (shouldMountSc) return;
    const sc = scRef.current;
    if (sc.widget) {
      try {
        sc.widget.pause();
      } catch {
        /* ignore */
      }
      scContainerRef.current?.replaceChildren();
      scRef.current = { widget: null, pos: 0, dur: 0, playing: false, url: null };
    }
  }, [shouldMountSc]);

  // Partner playback + queue events.
  useEffect(() => {
    if (!session) return;
    return session.onEvent((e) => {
      if (e.userId === userId) return;
      if (e.type === "sync_request") {
        // Someone arrived. Signed-in sides have nothing to add (durable
        // covers them); a guest replays what it queued that never landed,
        // spaced out so the receiver's reducer sees each one.
        if (room.canPersist || pendingRef.current.length === 0) return;
        replayTimersRef.current.forEach((t) => window.clearTimeout(t));
        replayTimersRef.current = pendingRef.current.map((track, i) =>
          window.setTimeout(() => void session.sendEvent("enqueue", { track }), i * 700),
        );
        return;
      }
      const p = playerRef.current;
      const ts = playheadOf(e.payload);
      if (e.type === "enqueue") {
        const track = e.payload.track as DjTrack | undefined;
        if (track && room.canPersist) {
          const list = [...tracks, track];
          if (nowPlaying == null) {
            persistDj(
              { now_playing: track, queue: list, playing: true, timestamp_seconds: 0, silence: false },
              track.video_id
                ? { event_type: "queued_track", payload: { text: `youtu.be/${track.video_id}` } }
                : undefined,
            );
          } else {
            persistDj({ queue: list });
          }
        }
        return;
      }
      if (e.type === "skip_to_next" || e.type === "end_turn") {
        if (!room.canPersist) return;
        const nextTrack = currentIdx >= 0 ? tracks[currentIdx + 1] : tracks[0];
        if (nextTrack) {
          persistDj({ now_playing: nextTrack, playing: true, timestamp_seconds: 0 });
        } else {
          persistDj({ now_playing: null, playing: false, timestamp_seconds: 0 });
        }
        return;
      }
      if (e.type === "reorder") {
        if (!room.canPersist) return;
        const nextQueue = e.payload.queue;
        if (Array.isArray(nextQueue)) persistDj({ queue: nextQueue });
        return;
      }
      if (e.type === "load_list") {
        // Partner loaded a saved playlist — mirror the whole list at once.
        if (!room.canPersist) return;
        const nextQueue = e.payload.queue;
        const start = (e.payload.start ?? null) as DjTrack | null;
        if (!Array.isArray(nextQueue)) return;
        if (start && nowPlaying == null) {
          persistDj({
            now_playing: start,
            queue: nextQueue,
            playing: true,
            timestamp_seconds: 0,
            silence: false,
          });
        } else {
          persistDj({ queue: nextQueue });
        }
        return;
      }
      if (e.type === "play") {
        suppress(5000);
        try {
          if (ts != null) engSeek(ts);
          engPlay();
        } catch {
          setNeedsAudioGesture(true);
        }
      } else if (e.type === "pause") {
        suppress(2000);
        try {
          engPause();
          if (ts != null) engSeek(ts);
        } catch {
          /* ignore */
        }
      } else if ((e.type === "seek" || e.type === "tick") && ts != null) {
        const local = engTime();
        if (Math.abs(ts - local) > 0.8) {
          suppress(1500);
          try {
            engSeek(ts);
          } catch {
            /* ignore */
          }
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, userId, room.canPersist, nowPlaying, tracks, currentIdx]);

  // Ask the room what's on (a guest holding unlanded songs answers).
  useEffect(() => {
    if (!session) return;
    void session.sendEvent("sync_request", {});
  }, [session]);

  // Autoplay watchdog: the play intent is set optimistically, but Safari
  // blocks unmuted playback started outside a user gesture. If the engine
  // still isn't running shortly after we meant to play, offer the tap-to-
  // enable-audio recovery (a real click, so the retry is allowed).
  useEffect(() => {
    if (!playing || watchActive) return;
    const t = window.setTimeout(() => {
      if (playingRef.current && !engIsPlaying()) setNeedsAudioGesture(true);
    }, 1800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, videoId, scUrl, watchActive]);

  // During recovery, watch for the in-iframe unmute — that's the success
  // signal (PLAYING alone fires for the muted playback too).
  useEffect(() => {
    if (!needsAudioGesture) return;
    const id = setInterval(() => {
      if (!recoveryRef.current || scActiveRef.current) return;
      const p = playerRef.current;
      if (p?.isMuted?.() === false) {
        recoveryRef.current = false;
        setNeedsAudioGesture(false);
        try {
          p.setVolume?.(volumeRef.current);
        } catch {
          /* ignore */
        }
      }
    }, 400);
    return () => clearInterval(id);
  }, [needsAudioGesture]);

  // Drift heartbeat — only the current controller emits.
  useEffect(() => {
    if (!isController || !playing) return;
    const id = setInterval(() => {
      if (!engIsPlaying()) return;
      void session?.sendEvent("tick", playheadPayload(engTime()));
    }, 1500);
    return () => clearInterval(id);
  }, [isController, playing, session]);

  // Floating reactions.
  useEffect(() => {
    if (!session) return;
    return session.onReaction((r) => {
      const id = crypto.randomUUID();
      setReactions((list) => [...list, { id, emoji: r.kind }]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== id)), 2400);
    });
  }, [session]);

  // Pause (not just mute) while a movie is on the stage. Two YouTube video
  // decoders running at once is a major cause of phone overheating, so we stop
  // the music player from decoding entirely. suppress() keeps this local pause
  // from broadcasting to the partner; onReady/drift resync on resume.
  useEffect(() => {
    try {
      if (watchActive) {
        suppress(2000);
        engPause();
      } else if (playingRef.current) {
        suppress(2000);
        if (dTsRef.current) engSeek(dTsRef.current);
        engSetVolume(volume);
        engPlay();
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchActive]);

  // Add a song to the end of the list. Starts playing only if nothing is.
  const playId = useCallback(
    (id: string) => {
      const track: DjTrack = { id, title: tx("Loading…"), added_by: userId, channel_title: null, video_id: id };
      const list = [...tracks, track];
      const recap = { event_type: "queued_track", payload: { text: `youtu.be/${id}` } };
      void session?.sendEvent("enqueue", { track });
      rememberPending(track);
      if (nowPlaying != null) {
        persistDj({ queue: list }, recap);
      } else {
        void session?.sendEvent("play", playheadPayload(0));
        persistDj({ now_playing: track, queue: list, playing: true, timestamp_seconds: 0, silence: false }, recap);
        const p = playerRef.current;
        if (p?.loadVideoById) {
          suppress(5000);
          try {
            p.loadVideoById(id);
            p.unMute?.();
            p.playVideo?.();
          } catch {
            /* ignore */
          }
        }
      }
      void fetchOEmbed(id).then((m) => {
        if (!m) return;
        const patched = list.map((t) =>
          t.id === track.id ? { ...t, title: m.title, channel_title: m.author_name } : t,
        );
        persistDj({ queue: patched });
        if (nowPlaying == null) {
          persistDj({ now_playing: { ...track, title: m.title, channel_title: m.author_name }, queue: patched });
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, userId, nowPlaying, tracks],
  );

  // SoundCloud counterpart of playId — tracks are addressed by URL. Metadata
  // (title/artist/artwork) lands via oEmbed once known, same as YouTube.
  const playScUrl = useCallback(
    (trackUrl: string) => {
      const track: DjTrack = {
        id: crypto.randomUUID(),
        title: tx("Loading…"),
        added_by: userId,
        channel_title: null,
        video_id: null,
        source: "soundcloud",
        sc_url: trackUrl,
      };
      const list = [...tracks, track];
      const recap = {
        event_type: "queued_track",
        payload: { text: trackUrl.replace(/^https:\/\//, "") },
      };
      void session?.sendEvent("enqueue", { track });
      rememberPending(track);
      if (nowPlaying != null) {
        persistDj({ queue: list }, recap);
      } else {
        void session?.sendEvent("play", playheadPayload(0));
        persistDj({ now_playing: track, queue: list, playing: true, timestamp_seconds: 0, silence: false }, recap);
      }
      void fetchScOEmbed(trackUrl).then((m) => {
        if (!m) return;
        const patch = (t: DjTrack) =>
          t.id === track.id
            ? { ...t, title: m.title, channel_title: m.author_name, thumb_url: m.thumbnail_url ?? undefined }
            : t;
        persistDj({ queue: list.map(patch) });
        if (nowPlaying == null) persistDj({ now_playing: patch(track), queue: list.map(patch) });
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, userId, nowPlaying, tracks],
  );

  // Advance to the next song in the list (no consume). `auto` honours repeat-one
  // by replaying; repeat-all wraps to the top.
  const advance = useCallback(
    (auto: boolean) => {
      const replay = () => {
        void session?.sendEvent("play", playheadPayload(0));
        persistDj({ playing: true, timestamp_seconds: 0 });
        suppress(4000);
        try {
          engSeek(0);
          engPlay();
        } catch {
          /* ignore */
        }
      };
      if (auto && repeat === "one" && nowPlaying) {
        replay();
        return;
      }
      let nextTrack = currentIdx >= 0 ? tracks[currentIdx + 1] : tracks[0];
      if (!nextTrack && repeat === "all" && tracks.length > 0) nextTrack = tracks[0];
      if (nextTrack) {
        void session?.sendEvent("play", playheadPayload(0));
        persistDj({ now_playing: nextTrack, playing: true, timestamp_seconds: 0 });
      } else {
        persistDj({ now_playing: null, playing: false, timestamp_seconds: 0 });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nowPlaying, tracks, currentIdx, repeat, session, persistDj],
  );
  const advanceRef = useRef(advance);
  advanceRef.current = advance;
  const next = useCallback(() => advance(false), [advance]);

  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ["none", "all", "one"];
    const nextMode = order[(order.indexOf(repeat) + 1) % order.length];
    persistDj({ repeat: nextMode });
  }, [repeat, persistDj]);

  // Jump to a specific song (by id) and play it from the top.
  const playTrack = useCallback(
    (id: string) => {
      const track = tracks.find((t) => t.id === id);
      if (!track) return;
      void session?.sendEvent("play", playheadPayload(0));
      persistDj({ now_playing: track, playing: true, timestamp_seconds: 0, silence: false });
      const p = playerRef.current;
      if (p?.loadVideoById && track.video_id) {
        suppress(5000);
        try {
          p.loadVideoById(track.video_id);
          p.unMute?.();
          p.playVideo?.();
        } catch {
          /* ignore */
        }
      }
    },
    [tracks, session, persistDj],
  );

  const togglePlayPause = useCallback(() => {
    if (!videoId && !scActive) return;
    const time = engTime() || dTsRef.current;
    if (playing) {
      void session?.sendEvent("pause", playheadPayload(time));
      persistDj({ playing: false, timestamp_seconds: time });
      suppress(2000);
      try {
        engPause();
      } catch {
        /* ignore */
      }
    } else {
      // Resume together on a shared instant (falls back to immediate play).
      persistDj({ playing: true, timestamp_seconds: time, silence: false });
      const sched = schedulerRef.current;
      if (sched) {
        sched.scheduleStart(time, (videoTime) => startPlaybackAt(videoTime));
      } else {
        void session?.sendEvent("play", playheadPayload(time));
        suppress(5000);
        try {
          engPlay();
        } catch {
          /* ignore */
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, scActive, playing, session, persistDj, startPlaybackAt]);

  const restartCurrent = useCallback(() => {
    if (!videoId && !scActive) return;
    suppress(4000);
    try {
      engSeek(0);
      engPlay();
    } catch {
      /* ignore */
    }
    void session?.sendEvent("play", playheadPayload(0));
    persistDj({ playing: true, timestamp_seconds: 0 });
    setPosition(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, scActive, session, persistDj]);

  // Back: within the first few seconds (and a previous song exists) → play the
  // previous song; otherwise restart the current one.
  const previous = useCallback(() => {
    const pos = engTime();
    const prevTrack = currentIdx > 0 ? tracks[currentIdx - 1] : null;
    if (prevTrack && pos < 3) {
      playTrack(prevTrack.id);
    } else {
      restartCurrent();
    }
  }, [currentIdx, tracks, playTrack, restartCurrent]);

  const stop = useCallback(() => {
    try {
      engPause();
    } catch {
      /* ignore */
    }
    // Clearing now_playing unmounts the player on both sides (via durable); the
    // list itself is kept.
    persistDj({ now_playing: null, playing: false, timestamp_seconds: 0, queue: tracks });
  }, [persistDj, tracks]);

  // Close = dismiss the player for both people (bar hides, launcher drops back,
  // survives refresh) but KEEP the list — only "Clear list" empties it. Suppress
  // so the pause echo from onStateChange can't flip `closed` back to false.
  const close = useCallback(() => {
    suppress(4000);
    try {
      engPause();
    } catch {
      /* ignore */
    }
    persistDj({ closed: true, playing: false });
  }, [persistDj]);

  const enableAudio = useCallback(() => {
    // First the cheap way: this IS a real click, so a plain play/unmute
    // often lands.
    try {
      engSetVolume(volume);
      engPlay();
    } catch {
      /* ignore */
    }
    // Then the one that works when that is refused: tear the player down
    // and build a new one HERE, inside the gesture. A player created
    // during a user interaction is allowed to start with sound, which is
    // what the old visible-tile trick was really buying — at the price of
    // putting a video on screen in a room that is meant to be audio.
    if (!scActiveRef.current) {
      recoveryRef.current = true;
      try {
        playerRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
      setPlayerEpoch((n) => n + 1);
    }
    // Deliberately NOT clearing needsAudioGesture here: the engines' PLAYING
    // events do that. Clearing on the press hid the prompt while the
    // retry was still blocked (Safari), leaving silence with no way out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume]);

  const removeTrack = useCallback(
    (id: string) => {
      const idx = tracks.findIndex((t) => t.id === id);
      if (idx < 0) return;
      const list = tracks.filter((t) => t.id !== id);
      void session?.sendEvent("reorder", { queue: list });
      if (id === currentId) {
        // Removing the playing song → move to the one that took its place.
        const nextTrack = list[idx] ?? (repeat === "all" ? list[0] : undefined) ?? null;
        persistDj({
          now_playing: nextTrack,
          queue: list,
          playing: Boolean(nextTrack),
          timestamp_seconds: 0,
        });
      } else {
        persistDj({ queue: list });
      }
    },
    [persistDj, tracks, currentId, repeat, session],
  );
  const clearQueue = useCallback(() => {
    void session?.sendEvent("reorder", { queue: [] });
    persistDj({ now_playing: null, queue: [], playing: false, timestamp_seconds: 0 });
  }, [persistDj, session]);
  const reorderTracks = useCallback(
    (from: number, to: number) => {
      if (from === to || from < 0 || to < 0 || from >= tracks.length || to >= tracks.length) return;
      const list = [...tracks];
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      void session?.sendEvent("reorder", { queue: list });
      persistDj({ queue: list });
    },
    [persistDj, tracks, session],
  );
  // A saved playlist lands as ONE list write (per-track enqueues would race
  // each other's queue snapshots). Already-queued videos are skipped; if
  // nothing is playing, the first fresh track starts.
  const loadPlaylist = useCallback(
    (incoming: DjTrack[]) => {
      const keyOf = (t: DjTrack) => t.video_id ?? t.sc_url ?? null;
      const have = new Set(tracks.map(keyOf).filter(Boolean));
      if (nowPlaying) have.add(keyOf(nowPlaying));
      const fresh = incoming.filter((t) => keyOf(t) && !have.has(keyOf(t)));
      if (fresh.length === 0) return;
      const list = [...tracks, ...fresh];
      const start = nowPlaying == null ? fresh[0] : null;
      void session?.sendEvent("load_list", { queue: list, start });
      const recap = {
        event_type: "queued_track",
        payload: { text: tx("{{count}} songs from a saved playlist", { count: fresh.length }) },
      };
      if (start) {
        persistDj(
          { now_playing: start, queue: list, playing: true, timestamp_seconds: 0, silence: false },
          recap,
        );
      } else {
        persistDj({ queue: list }, recap);
      }
      // Backfill titles for tracks the library saved without one.
      for (const t of fresh) {
        if (t.title !== "Loading…" || !t.video_id) continue;
        void fetchOEmbed(t.video_id).then((m) => {
          if (m) {
            persistDj({
              queue: list.map((x) =>
                x.id === t.id ? { ...x, title: m.title, channel_title: m.author_name } : x,
              ),
            });
          }
        });
      }
    },
    [persistDj, tracks, nowPlaying, session],
  );

  useEffect(() => {
    const p = playerRef.current;
    if (p) {
      try {
        p.setVolume?.(volume);
      } catch {
        /* ignore */
      }
    }
  }, [volume]);

  // Position / duration for the progress bar (either engine).
  useEffect(() => {
    if (!shouldMountPlayer && !shouldMountSc) {
      setPosition(0);
      setDuration(0);
      return;
    }
    const id = setInterval(() => {
      try {
        if (scActiveRef.current) {
          setPosition(scRef.current.pos);
          if (scRef.current.dur) setDuration(scRef.current.dur);
          return;
        }
        const p = playerRef.current as
          | (YoutubeIframeApiPlayer & { getDuration?: () => number })
          | null;
        if (!p?.getCurrentTime) return;
        setPosition(p.getCurrentTime() ?? 0);
        const d = p.getDuration?.() ?? 0;
        if (d) setDuration(d);
      } catch {
        /* ignore */
      }
    }, PROGRESS_POLL_MS);
    return () => clearInterval(id);
  }, [shouldMountPlayer, shouldMountSc, videoId, scUrl]);

  const seekFraction = useCallback(
    (f: number) => {
      const p = playerRef.current as
        | (YoutubeIframeApiPlayer & { getDuration?: () => number })
        | null;
      const d = duration || p?.getDuration?.() || 0;
      if (!d) return;
      const t = Math.max(0, Math.min(d, f * d));
      suppress(1500);
      try {
        p?.seekTo?.(t, true);
      } catch {
        /* ignore */
      }
      void session?.sendEvent("seek", playheadPayload(t));
      persistDj({ timestamp_seconds: t });
      setPosition(t);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [duration, session, persistDj],
  );

  const trackTitle = meta?.title ?? nowPlaying?.title ?? null;
  const trackChannel = meta?.author_name ?? nowPlaying?.channel_title ?? null;
  const thumb =
    nowPlaying?.thumb_url ??
    (videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null);

  const value: MusicCtxValue = {
    nowPlaying,
    tracks,
    currentId,
    upcomingCount,
    pendingCount,
    playing,
    silence,
    videoId,
    trackTitle,
    trackChannel,
    thumb,
    repeat,
    cycleRepeat,
    position,
    duration,
    seekFraction,
    volume,
    setVolume,
    needsAudioGesture,
    enableAudio,
    reactions,
    playId,
    playScUrl,
    playTrack,
    togglePlayPause,
    restartCurrent,
    previous,
    stop,
    next,
    removeTrack,
    reorderTracks,
    loadPlaylist,
    clearQueue,
    close,
    closed,
    hasContent: Boolean(nowPlaying) || tracks.length > 0,
  };

  return (
    <MusicCtx.Provider value={value}>
      {children}
      {shouldMountPlayer && (
        /* Never visible. Not small, not cropped, not a strip: a music room
           does not put video on screen, so the iframe lives off in the
           corner at a thousandth of an opacity behind everything, and the
           only thing anybody sees is the prompt below. */
        <div
          className="pointer-events-none fixed bottom-2 end-2"
          style={{ width: 320, height: 180, opacity: 0.001, zIndex: -1 }}
          aria-hidden
        >
          <div
            ref={containerRef}
            className="[&_iframe]:!h-full [&_iframe]:!w-full"
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      )}
      {needsAudioGesture && playing && (
        /* The browser blocked sound that started from somebody else's tap.
           This is the tap that fixes it — ours, with words, in the place
           the video tile used to be. */
        <div className="fixed bottom-24 start-3 z-[80] animate-fade-in">
          <button
            type="button"
            onClick={enableAudio}
            className="focus-ring flex items-center gap-2.5 rounded-full border px-4 py-2.5 text-sm font-semibold text-cream shadow-2xl backdrop-blur-sm"
            style={{
              borderColor: "var(--room-accent)",
              backgroundColor: "color-mix(in srgb, var(--room-accent) 22%, rgba(0,0,0,0.82))",
            }}
          >
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden />
            {tx("Tap to turn the sound on")}
          </button>
        </div>
      )}
      {shouldMountSc && (
        <div
          className="pointer-events-none fixed bottom-2 end-2"
          style={{ width: 320, height: 180, opacity: 0.001, zIndex: -1 }}
          aria-hidden
        >
          <div ref={scContainerRef} style={{ width: "100%", height: "100%" }} />
        </div>
      )}
    </MusicCtx.Provider>
  );
}

/* ───────────────────────── Stage: library / add ───────────────────────── */

export function MusicLibrary() {
  useLang();
  const m = useMusicRoom();
  const room = useRoomSession();
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [adding, setAdding] = useState(false);
  // George: "a search for you to find", and "When something is already
  // playing, it should prompt to confirm play now? before playing."
  //
  // Web's list already had add, drag-to-reorder and clear on the stage —
  // richer than the shared panel, and with its own Spotify/SoundCloud
  // resolution — so this adds the two things it was missing rather than
  // replacing a working screen with a thinner one. The behaviour is the
  // same as mobile's; the surface is the one web already had.
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState<DjTrack | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = url.trim();
    const id = extractId(raw);
    const sc = id ? null : extractScUrl(raw);
    const spotify = id || sc ? null : extractSpotifyTrackUrl(raw);
    if (spotify) {
      // Spotify plays through YouTube: resolve the same song, then queue it.
      setUrlError(null);
      setResolving(true);
      void resolveSpotifyToYoutube(spotify)
        .then((hit) => {
          m.playId(hit.video_id);
          toast.success(tx("Queued \"{{yt_title}}\" for your Spotify link.", { yt_title: hit.yt_title }));
          setUrl("");
          setAdding(false);
        })
        .catch((err) => {
          const reason = err instanceof SpotifyResolveError ? err.reason : null;
          setUrlError(
            reason === "search-unavailable"
              ? tx("Song lookup is down right now — paste the YouTube link for it instead.")
              : tx("Couldn't match that Spotify song. Paste its YouTube link instead."),
          );
        })
        .finally(() => setResolving(false));
      return;
    }
    if (!id && !sc) {
      setUrlError(
        isScShortLink(raw)
          ? tx("That's a SoundCloud share link — open it and paste the full soundcloud.com track URL.")
          : tx("Drop a YouTube, SoundCloud or Spotify link."),
      );
      return;
    }
    setUrlError(null);
    if (id) m.playId(id);
    else if (sc) m.playScUrl(sc);
    setUrl("");
    setAdding(false);
  };

  const drop = (to: number) => {
    if (dragIdx != null) m.reorderTracks(dragIdx, to);
    setDragIdx(null);
    setOverIdx(null);
  };

  // ── Add screen (its own view) ──
  if (adding) {
    return (
      <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 sm:p-6">
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="absolute start-0 inline-flex items-center gap-1.5 text-body text-primary transition hover:opacity-80"
          >
            <ArrowLeft className="h-4 w-4" />
            {tx("Back")}
          </button>
          <p className="text-body font-semibold text-cream">{tx("Add Song")}</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <Input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={tx("Paste a YouTube, SoundCloud or Spotify link…")}
            className="focus-ring bg-secondary/60 border-white/[0.10] focus-visible:border-primary/40"
          />
          {urlError && <p className="px-1 text-label text-rose">{urlError}</p>}
          <button
            type="submit"
            disabled={resolving}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-body font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            <Plus className="h-4 w-4" /> {resolving ? tx("Finding it…") : tx("Add song")}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-5 sm:p-6">
      {m.tracks.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-1">
            <p className="text-label font-semibold text-muted-foreground">
              {tx("{{count}} songs · drag to reorder", { count: m.tracks.length })}
            </p>
            <div className="flex items-center gap-3">
              <PlaylistShelf tracks={m.tracks} senderId={room.senderId} onLoad={m.loadPlaylist} />
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-label text-muted-foreground transition hover:text-rose"
              >
                {tx("Clear list")}
              </button>
              <button
                type="button"
                onClick={() => setAdding(true)}
                aria-label={tx("Add song")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary-foreground transition hover:opacity-90"
                style={{ backgroundColor: "var(--room-accent)" }}
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <label className="relative mb-2 flex items-center px-1">
            <Search
              className="pointer-events-none absolute start-4 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx("Search the playlist")}
              aria-label={tx("Search the playlist")}
              className="focus-ring h-9 w-full rounded-full border border-primary/[0.12] bg-primary/[0.04] ps-9 pe-3 text-label text-cream placeholder:text-muted-foreground"
            />
          </label>
          <ul className="flex flex-col gap-1">
            {m.tracks.map((t, idx) => {
              // Filtering hides rows rather than reordering them — and
              // a hidden row must not be draggable, since dragging row
              // 2 of a filtered list would move something you cannot
              // see.
              const q = query.trim().toLowerCase();
              if (
                q &&
                !t.title.toLowerCase().includes(q) &&
                !(t.channel_title ?? "").toLowerCase().includes(q)
              ) {
                return null;
              }
              const searching = q.length > 0;
              const isCurrent = t.id === m.currentId;
              return (
                <li
                  key={`${t.id}-${idx}`}
                  draggable={!searching}
                  onDragStart={() => !searching && setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverIdx(idx);
                  }}
                  onDrop={() => !searching && drop(idx)}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  className={cn(
                    "rounded-xl transition",
                    overIdx === idx && dragIdx !== idx && "ring-2 ring-primary/50",
                    dragIdx === idx && "opacity-40",
                  )}
                >
                  <LibraryRow
                    track={t}
                    draggable
                    status={isCurrent ? (m.playing ? "playing" : "paused") : undefined}
                    onPlay={() => {
                      // Only interrupting asks: clicking what is
                      // already on, or clicking while nothing plays,
                      // just plays it.
                      if (isCurrent) {
                        m.restartCurrent();
                        return;
                      }
                      if (!m.playing || m.currentId == null) {
                        m.playTrack(t.id);
                        return;
                      }
                      setAsking(t);
                    }}
                    onRemove={() => m.removeTrack(t.id)}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="flex justify-end px-1">
            {/* An empty room is exactly where a saved playlist matters most. */}
            <PlaylistShelf tracks={m.tracks} senderId={room.senderId} onLoad={m.loadPlaylist} />
          </div>
          <EmptyState variant="music" title={tx("Music")} subtitle={tx("Add the first song and it plays for everyone in the room.")} onAdd={() => setAdding(true)} addLabel={tx("Add a song")} />
        </div>
      )}

      {confirmClear && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl border border-white/10 bg-card p-5 text-center shadow-2xl">
            <p className="text-title text-cream">{tx("Clear the list?")}</p>
            <p className="mt-1 text-body text-muted-foreground">
              {tx("This removes the current song and everything queued, for both of you.")}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="flex-1 rounded-full border border-white/10 py-2 text-body text-cream transition hover:bg-white/5"
              >
                {tx("Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  m.clearQueue();
                  setConfirmClear(false);
                }}
                className="flex-1 rounded-full bg-rose py-2 text-body font-semibold text-white transition hover:opacity-90"
              >
                {tx("Clear")}
              </button>
            </div>
          </div>
        </div>
      )}
      {asking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-fade-in"
          onClick={() => setAsking(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-card p-5 shadow-2xl animate-scale-in"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="music-confirm"
          >
            <p id="music-confirm" className="font-serif text-title text-cream">
              {tx("Play now?")}
            </p>
            <p className="mt-1.5 text-body text-muted-foreground">
              {tx("This stops what the room is listening to and starts “{{title}}” for everyone.", { title: asking.title })}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  m.playTrack(asking.id);
                  setAsking(null);
                }}
                className="focus-ring w-full rounded-full py-2.5 text-body font-semibold text-primary-foreground transition hover:opacity-90"
                style={{ backgroundColor: "var(--room-accent)" }}
              >
                {tx("Play now")}
              </button>
              <button
                type="button"
                onClick={() => setAsking(null)}
                className="focus-ring w-full rounded-full border border-white/20 py-2 text-body text-muted-foreground transition hover:bg-white/5 hover:text-cream"
              >
                {tx("Keep listening")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EqualizerBars() {
  useLang();
  return (
    <span className="flex h-4 items-end gap-[2px]" aria-label={tx("Playing")}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-[3px] origin-bottom rounded-sm bg-fill"
          style={{ height: "100%", animation: `eq-bar 0.9s ease-in-out ${i * 0.18}s infinite` }}
        />
      ))}
    </span>

  );
}

function LibraryRow({
  track,
  status,
  draggable,
  onPlay,
  onRemove,
}: {
  track: DjTrack;
  status?: "playing" | "paused";
  draggable?: boolean;
  onPlay?: () => void;
  onRemove?: () => void;
}) {
  useLang();
  const thumb =
    track.thumb_url ??
    (track.video_id ? `https://i.ytimg.com/vi/${track.video_id}/mqdefault.jpg` : null);
  return (
    <div
      className={cn(
        "group flex items-center gap-2 rounded-xl border px-2 py-1.5",
        status ? "border-primary/30 bg-primary/[0.06]" : "border-white/[0.06] bg-card/40",
      )}
    >
      {draggable && (
        <span className="shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing" aria-hidden>
          <GripVertical className="h-4 w-4" />
        </span>
      )}
      <button type="button" onClick={onPlay} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-secondary">
          {thumb ? (
            <img alt="" src={thumb} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-label text-muted-foreground">▶</span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body text-cream">{tx(track.title) || tx("Track")}</span>
          {track.channel_title && (
            <span className="block truncate text-label text-muted-foreground">{track.channel_title}</span>
          )}
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        {status && (
          <span className="flex h-7 w-7 items-center justify-center">
            {status === "playing" ? (
              <EqualizerBars />
            ) : (
              <Pause className="h-4 w-4 text-muted-foreground" />
            )}
          </span>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={tx("Remove from list")}
            className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition hover:text-cream"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>

  );
}

/* ───────────────────────── Bottom: player bar ───────────────────────── */

export function MusicPlayerBar({ onOpenList }: { onOpenList?: () => void }) {
  useLang();
  const m = useMusicRoom();
  const visible = m.hasContent && !m.closed;
  const barRef = useReportBottomBarHeight("music", visible);

  if (!visible) return null;
  const pct = m.duration > 0 ? Math.min(100, (m.position / m.duration) * 100) : 0;

  return (
    <div
      ref={barRef}
      data-dr-bottom-bar
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-card/60 backdrop-blur-sm"
    >
      {/* Edge-to-edge progress / seek bar */}
      <button
        type="button"
        aria-label={tx("Seek")}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          m.seekFraction((e.clientX - rect.left) / rect.width);
        }}
        className="group relative block h-1.5 w-full cursor-pointer bg-white/10"
      >
        <div
          className="absolute inset-y-0 start-0 bg-fill transition-[width] duration-500 ease-linear group-hover:brightness-110"
          style={{ width: `${pct}%` }}
        />
      </button>
      {m.reactions.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {m.reactions.map((r, i) => (
            <span
              key={r.id}
              className="absolute bottom-8 text-display"
              style={{ left: `${20 + ((i * 17) % 60)}%`, animation: "float-up 2.4s ease-out forwards" }}
            >
              {r.emoji}
            </span>
          ))}
        </div>
      )}
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-1.5 pe-12">
        <div
          className="h-9 w-9 shrink-0 overflow-hidden rounded-lg"
          style={{
            background:
              "linear-gradient(135deg, color-mix(in srgb, var(--room-accent) 30%, transparent), color-mix(in srgb, var(--room-accent) 4%, transparent))",
          }}
        >
          {m.thumb ? (
            <img alt=""
              src={m.thumb}
              className="h-full w-full object-cover"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Music className="h-5 w-5" style={{ color: "var(--room-accent)" }} strokeWidth={1.5} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold text-cream">
            {m.trackTitle ?? tx("Nothing playing yet")}
          </p>
          <p className="truncate text-label text-muted-foreground">
            {m.trackChannel ??
              (m.upcomingCount > 0
                ? tx("{{upcomingCount}} up next", { upcomingCount: m.upcomingCount })
                : m.pendingCount > 0
                  ? tx("Queued. It starts when your date arrives")
                  : tx("Add a song to start"))}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={m.previous}
            disabled={!m.nowPlaying}
            aria-label={tx("Previous / restart")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-cream transition hover:bg-white/10 disabled:opacity-40"
          >
            <SkipBack className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={m.togglePlayPause}
            disabled={!m.nowPlaying}
            aria-label={m.playing ? tx("Pause") : tx("Play")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-primary-foreground transition hover:brightness-105 active:scale-95 disabled:opacity-40"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            {m.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={m.next}
            disabled={!m.nowPlaying}
            aria-label={tx("Next")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-cream transition hover:bg-white/10 disabled:opacity-40"
          >
            <SkipForward className="h-[18px] w-[18px]" />
          </button>
        </div>

        {/* Repeat: none → all → one */}
        <button
          type="button"
          onClick={m.cycleRepeat}
          aria-label={tx("Repeat: {{repeat}}", { repeat: m.repeat })}
          title={m.repeat === "one" ? tx("Repeat one") : m.repeat === "all" ? tx("Repeat all") : tx("Repeat off")}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition",
            m.repeat === "none" ? "text-muted-foreground hover:text-cream" : "text-primary",
          )}
        >
          {m.repeat === "one" ? <Repeat1 className="h-[18px] w-[18px]" /> : <Repeat className="h-[18px] w-[18px]" />}
        </button>

        {m.nowPlaying && (
          <div className="hidden shrink-0 items-center gap-2 ps-1 sm:flex">
            <Volume2 className="h-4 w-4 text-muted-foreground" />
            <input
              type="range"
              min={0}
              max={100}
              value={m.volume}
              onChange={(e) => m.setVolume(Number(e.target.value))}
              aria-label={tx("Volume")}
              className="w-24"
              style={{ accentColor: "var(--room-accent)" }}
            />
          </div>
        )}

        {/* Open the list on the stage to manage songs. */}
        {onOpenList && (
          <button
            type="button"
            onClick={onOpenList}
            aria-label={tx("Open song list")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:text-cream"
          >
            <ListMusic className="h-[18px] w-[18px]" />
          </button>
        )}

      </div>

      {/* Close — hugs the far right of the screen. Hides the player; music
          state stays and a new song reopens it. */}
      <button
        type="button"
        onClick={m.close}
        aria-label={tx("Close player")}
        className="absolute end-2 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:text-cream"
      >
        <X className="h-[18px] w-[18px]" />
      </button>

      {m.needsAudioGesture && m.playing && (
        m.nowPlaying?.source === "soundcloud" ? (
          <button
            onClick={m.enableAudio}
            className="mt-1.5 w-full rounded-full py-1.5 text-label font-medium text-primary-foreground hover:opacity-90"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            {tx("Tap to enable audio")}
          </button>
        ) : (
          <p
            className="mt-1.5 w-full rounded-full py-1.5 text-center text-label font-medium"
            style={{ backgroundColor: "color-mix(in srgb, var(--room-accent) 18%, transparent)", color: "var(--room-accent)" }}
          >
            {tx("Sound is blocked — unmute the small video, bottom left ↙")}
          </p>
        )
      )}
    </div>
  );
}
