import { useRef, type ReactNode } from "react";
import { useCamera } from "@/hooks/useCamera";

/**
 * The set, back to front: the candlelit room, the door on its hinge, then the
 * hall with the doorway cut out of it. Door and hall are cut from one picture,
 * so their positions in index.css (.lp-doorway) are measured, not eyeballed.
 */
export function DoorSet() {
  return (
    <div className="lp-stage" aria-hidden>
      <div className="lp-cam">
        <picture>
          <source media="(max-aspect-ratio: 1/1)" srcSet="/landing/room-tall.webp" />
          <img src="/landing/room.webp" alt="" width={2560} height={1440} className="lp-set-room" />
        </picture>
        <picture>
          <source media="(max-aspect-ratio: 1/1)" srcSet="/landing/room-tall-soft.webp" />
          <img src="/landing/room-soft.webp" alt="" width={960} height={540} className="lp-set-room lp-set-soft" />
        </picture>
        <div className="lp-candlelight" />
      </div>
      <div className="lp-dim" />
      <div className="lp-hall">
        <div className="lp-doorway">
          <img src="/landing/door.webp" alt="" width={462} height={1116} className="lp-leaf" />
        </div>
        <img src="/landing/hall.webp" alt="" width={2000} height={1125} className="lp-hall-img" />
        <div className="lp-spill" />
      </div>
    </div>
  );
}

/**
 * One evening, one take. The set stays pinned behind every section and the
 * camera moves through it, so no section brings a background of its own.
 * `children` are the sections; each marks itself with `data-shot`, in order.
 */
export function Evening({ onShot, children }: { onShot: (shot: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useCamera(ref, onShot);

  return (
    <div ref={ref} className="lp-evening">
      <DoorSet />
      <div className="lp-scenes">{children}</div>
    </div>
  );
}
