import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useLocalParticipant } from "@livekit/components-react";
import { TrackEvent } from "livekit-client";
import { levelFromTimeDomain, smoothLevel } from "@/lib/micLevel";
import { cn } from "@/lib/utils";

const BARS = 5;

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
  );
}

/**
 * A live level meter for one microphone track — the "can they hear me?"
 * check. If the bars don't move when you talk, the wrong input is live and
 * you can pick another one before anyone has to tell you.
 *
 * Audio-rate updates never touch React: each animation frame writes the
 * level into a CSS variable on this element, and the bars scale off it. The
 * component only re-renders when the track itself changes.
 */
export function MicLevelMeter({
  track,
  className,
}: {
  track: MediaStreamTrack | null | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--mic-level", "0");
    const Ctor = audioContextCtor();
    if (!track || track.readyState === "ended" || !Ctor) return;

    let ctx: AudioContext;
    let source: MediaStreamAudioSourceNode;
    let analyser: AnalyserNode;
    try {
      ctx = new Ctor();
      source = ctx.createMediaStreamSource(new MediaStream([track]));
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
    } catch {
      return; // no meter is better than a broken pre-join screen
    }
    // Safari starts contexts suspended outside a gesture.
    void ctx.resume?.().catch(() => {});

    const frame = new Uint8Array(analyser.fftSize);
    let shown = 0;
    let raf = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(frame);
      shown = smoothLevel(shown, levelFromTimeDomain(frame));
      el.style.setProperty("--mic-level", shown.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      try {
        source.disconnect();
      } catch {
        /* already gone */
      }
      void ctx.close().catch(() => {});
    };
  }, [track]);

  return (
    <span
      ref={ref}
      role="img"
      aria-label={t("devices.micLevel")}
      data-testid="mic-level-meter"
      className={cn("inline-flex h-3.5 items-end gap-[2px]", className)}
    >
      {Array.from({ length: BARS }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className="w-[3px] rounded-full bg-current transition-opacity duration-75"
          // Bar i lights once the level passes its step; heights ramp up
          // like a signal icon so even a silent meter reads as a meter.
          style={{
            height: `${40 + (60 * i) / (BARS - 1)}%`,
            opacity: `clamp(0.2, calc((var(--mic-level, 0) * ${BARS} - ${i})), 1)`,
          }}
        />
      ))}
    </span>
  );
}

/**
 * The meter for my own published mic, in-call. Follows the track across
 * device switches (LiveKit swaps the underlying MediaStreamTrack in place
 * and announces it with `Restarted`). While muted the track is disabled, so
 * the meter reads flat — and nothing here ever changes the mute state.
 * Must be rendered inside a <LiveKitRoom>.
 */
export function LocalMicLevelMeter({ className }: { className?: string }) {
  const { microphoneTrack } = useLocalParticipant();
  const lkTrack = microphoneTrack?.track;

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!lkTrack) return () => {};
      lkTrack.on(TrackEvent.Restarted, onChange);
      lkTrack.on(TrackEvent.Unmuted, onChange);
      return () => {
        lkTrack.off(TrackEvent.Restarted, onChange);
        lkTrack.off(TrackEvent.Unmuted, onChange);
      };
    },
    [lkTrack],
  );
  const msTrack = useSyncExternalStore(
    subscribe,
    () => lkTrack?.mediaStreamTrack,
    () => undefined,
  );

  return <MicLevelMeter track={msTrack} className={className} />;
}
