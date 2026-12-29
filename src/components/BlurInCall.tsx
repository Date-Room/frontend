import { useEffect, useRef } from "react";
import { useRoomContext } from "@livekit/components-react";
import { toast } from "sonner";
import { tx } from "@/i18n/tx";
import { applyBlur, onBlurStartFailed, setBlurWanted, useBlurWanted } from "@/lib/backgroundBlur";

/** Keeps the call's camera matching the switch. Lives inside the call. */
export function BlurInCall() {
  const room = useRoomContext();
  const on = useBlurWanted();
  // One change at a time, so quick clicks end on the last one.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    queue.current = queue.current.then(async () => {
      try {
        await applyBlur(room, on);
      } catch (e) {
        console.warn("[blur] couldn't change the background blur", e);
        if (!on) return;
        setBlurWanted(false);
        toast.error(tx("Couldn't blur your background. It can still be seen."));
      }
    });
  }, [room, on]);

  useEffect(
    () =>
      onBlurStartFailed(() => {
        toast.error(tx("Couldn't blur your background, so your camera stayed off."), {
          duration: 12_000,
          action: {
            label: tx("Turn on without blur"),
            onClick: () => {
              setBlurWanted(false);
              void applyBlur(room, false).then(() => room.localParticipant.setCameraEnabled(true)).catch(() => {});
            },
          },
        });
      }),
    [room],
  );
  return null;
}
