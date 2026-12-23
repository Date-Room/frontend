import { tx, useLang } from "@/i18n/tx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pin } from "lucide-react";
import { isTapNotDrag, pickVisionGradient, visionMediaType, type VisionBoardItem } from "@/lib/roomWalls";
import { cn } from "@/lib/utils";

const PIN_W = 148;
const PIN_H = 188;

type Insets = { edge: number; top: number; bottom: number };

/** A vision item pinned to the room — a small polaroid-ish card that floats
 *  free of the stage and can be dragged anywhere. Position persists locally.
 *  A tap (less than DRAG_THRESHOLD_PX of travel) opens it instead. */
export function PinnedVisionCard({
  roomId,
  item,
  index,
  insets,
  onOpen,
}: {
  roomId: string;
  item: VisionBoardItem;
  index: number;
  insets: Insets;
  onOpen: () => void;
}) {
  useLang();
  const { t } = useTranslation();
  const { edge, top, bottom } = insets;
  const key = `dr:pincard:${roomId}:${item.id}`;
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved) as { x: number; y: number };
    } catch {
      /* ignore */
    }
    return { x: edge + index * 18, y: top + 8 + index * (PIN_H + 14) };
  });
  /** Listeners for the press in progress; aborted on release or unmount. */
  const press = useRef<AbortController | null>(null);
  useEffect(() => () => press.current?.abort(), []);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(pos));
    } catch {
      /* ignore */
    }
  }, [key, pos]);

  function startDrag(e: React.PointerEvent) {
    press.current?.abort();
    const ac = new AbortController();
    press.current = ac;
    const startX = e.clientX;
    const startY = e.clientY;
    const grabX = e.clientX - pos.x;
    const grabY = e.clientY - pos.y;
    let moved = false;

    window.addEventListener(
      "pointermove",
      (ev) => {
        // Below the threshold it may still be a tap — don't nudge the card.
        if (!moved && isTapNotDrag(ev.clientX - startX, ev.clientY - startY)) return;
        moved = true;
        setPos({
          x: Math.min(Math.max(ev.clientX - grabX, edge), Math.max(edge, window.innerWidth - PIN_W - edge)),
          y: Math.min(Math.max(ev.clientY - grabY, top), Math.max(top, window.innerHeight - PIN_H - bottom)),
        });
      },
      { signal: ac.signal },
    );
    window.addEventListener(
      "pointerup",
      () => {
        ac.abort();
        if (!moved) onOpen();
      },
      { signal: ac.signal },
    );
    window.addEventListener("pointercancel", () => ac.abort(), { signal: ac.signal });
  }

  const media = visionMediaType(item);
  const gradient = item.gradient ?? pickVisionGradient(item.caption || item.id);
  const showImage = media === "image" && item.image_url.trim();
  const label = item.caption || item.filename || (media === "pdf" ? "Document" : "Dream");

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t("room.visionLightbox.view", { label })}
      onPointerDown={startDrag}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      style={{ left: pos.x, top: pos.y, width: PIN_W }}
      className="fixed z-30 cursor-grab touch-none select-none rounded-2xl border border-white/15 bg-card/90 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.5)] backdrop-blur-md transition active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative overflow-hidden rounded-xl" style={{ height: PIN_H - 52 }}>
        {showImage ? (
          <img
            src={item.image_url}
            alt={label}
            className="h-full w-full object-cover"
            draggable={false}
            loading="lazy"
          />
        ) : (
          <div className={cn("flex h-full w-full items-center justify-center bg-gradient-to-br", gradient)}>
            {media === "pdf" && (
              <span className="rounded-full bg-black/45 px-2 py-0.5 text-label font-semibold text-amber">
                {tx("PDF")}
              </span>
            )}
          </div>
        )}
        <span className="absolute start-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-fill text-fill-foreground shadow">
          <Pin className="h-3 w-3 fill-current" />
        </span>
      </div>
      <p className="truncate px-0.5 pt-1.5 text-center text-label font-medium text-cream/90">{label}</p>
    </div>
  );
}
