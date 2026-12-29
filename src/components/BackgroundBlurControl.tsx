import { useEffect, useState } from "react";
import { Aperture } from "lucide-react";
import { toast } from "sonner";
import { tx, useLang } from "@/i18n/tx";
import { BackgroundBlur, blurSupported, setBlurWanted, useBlurWanted } from "@/lib/backgroundBlur";
import { cn } from "@/lib/utils";

/** The switch. The choice is remembered, so the lobby and the call share it. */
export function BlurSwitch({ className }: { className?: string }) {
  useLang();
  const on = useBlurWanted();
  if (!blurSupported()) return null;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setBlurWanted(!on)}
      className={cn(
        "focus-ring flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-3 text-start text-body transition",
        on ? "border-primary/40 bg-primary/[0.08] text-cream" : "border-white/[0.08] bg-white/[0.02] text-cream/90 hover:bg-white/[0.05]",
        className,
      )}
    >
      <Aperture className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block">{tx("Blur my background")}</span>
        <span className="block text-label text-muted-foreground">{tx("Uses a little more battery")}</span>
      </span>
      <span aria-hidden className={cn("flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors", on ? "justify-end bg-primary" : "justify-start bg-white/20")}>
        <span className="h-4 w-4 rounded-full bg-white shadow" />
      </span>
    </button>
  );
}

/** The lobby's mirror with the blur on it, or null while there is none. */
export function useBlurredPreview(stream: MediaStream | null): { blurred: MediaStream | null; starting: boolean } {
  const on = useBlurWanted();
  const [blurred, setBlurred] = useState<MediaStream | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    const track = stream?.getVideoTracks()[0];
    if (!on || !track) return;
    let gone = false;
    let stop = () => {};
    setStarting(true);
    void (async () => {
      const blur = new BackgroundBlur();
      stop = () => void blur.destroy().catch(() => {});
      const element = document.createElement("video");
      element.muted = true;
      try {
        await blur.init({ kind: track.kind, track, element } as Parameters<typeof blur.init>[0]);
        if (gone) return stop();
        element.srcObject = new MediaStream([track]);
        await element.play().catch(() => {});
        if (blur.processedTrack && !gone) setBlurred(new MediaStream([blur.processedTrack]));
      } catch (e) {
        console.warn("[blur] no preview", e);
        if (gone) return;
        setBlurWanted(false);
        toast.error(tx("Couldn't blur your background on this computer."));
      } finally {
        if (!gone) setStarting(false);
      }
    })();
    return () => {
      gone = true;
      stop();
      setBlurred(null);
      setStarting(false);
    };
  }, [on, stream]);
  return { blurred, starting };
}
