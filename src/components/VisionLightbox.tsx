import { tx, useLang } from "@/i18n/tx";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileDown, Pencil, Trash2, X } from "lucide-react";
import {
  isSwipeDown,
  pickVisionGradient,
  visionMediaType,
  type VisionBoardItem,
} from "@/lib/roomWalls";
import { cn } from "@/lib/utils";

const FOCUSABLE =
  "a[href], button:not([disabled]), iframe, input:not([disabled]), [tabindex]:not([tabindex=\"-1\"])";

/** Pinch-zoomed in? Then a one-finger drag is panning the photo, not closing. */
function pageIsZoomed(): boolean {
  const scale = typeof window !== "undefined" ? window.visualViewport?.scale ?? 1 : 1;
  return scale > 1.01;
}

type Props = {
  item: VisionBoardItem;
  /** The viewer's sender id — their own items read "Added by you". */
  viewerId: string;
  onClose: () => void;
  /** Editors get Edit / Remove; omit both for a view-only lightbox. */
  onEdit?: () => void;
  onRemove?: () => void;
};

/**
 * Full-screen view of one vision-board item: the photo (pinch to zoom on a
 * phone) or PDF, its caption and who added it. Closes on a tap on the
 * backdrop, Escape, or a swipe down. Focus is trapped inside while open and
 * handed back to whatever opened it.
 */
export function VisionLightbox({ item, viewerId, onClose, onEdit, onRemove }: Props) {
  useLang();
  const { t } = useTranslation();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const [dragY, setDragY] = useState(0);

  const media = visionMediaType(item);
  const url = item.image_url.trim();
  const label = item.caption || item.filename || (media === "pdf" ? "Document" : "Dream");
  const mine = !!item.added_by && item.added_by === viewerId;
  const addedBy = mine
    ? t("room.visionLightbox.addedByYou")
    : item.added_by_name
      ? t("room.visionLightbox.addedBy", { name: item.added_by_name })
      : null;

  // Escape closes; Tab stays inside the dialog.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const nodes = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    if (!e.isPrimary || pageIsZoomed()) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function onPointerMove(e: React.PointerEvent) {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    setDragY(Math.max(0, e.clientY - s.y));
  }
  function onPointerEnd(e: React.PointerEvent) {
    const s = swipe.current;
    swipe.current = null;
    setDragY(0);
    if (!s || s.id !== e.pointerId || e.type === "pointercancel") return;
    if (isSwipeDown(e.clientX - s.x, e.clientY - s.y)) onClose();
  }

  /** Taps on the backdrop or the photo close; controls and the PDF don't. */
  const keepOpen = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="vision-lightbox"
      className="fixed inset-0 z-[100] flex flex-col bg-black/90 backdrop-blur-sm animate-fade-in"
      style={{ touchAction: "pinch-zoom" }}
      onClick={onClose}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <div
        className="flex shrink-0 items-center justify-end gap-1.5 px-4 pb-2 pt-[max(env(safe-area-inset-top),0.75rem)]"
        onClick={keepOpen}
      >
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-label text-cream hover:bg-white/10"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            {t("room.visionLightbox.edit")}
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 rounded-full border border-red-400/30 px-3 py-1.5 text-label text-red-300 hover:bg-red-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            {t("room.visionLightbox.remove")}
          </button>
        )}
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            download={item.filename || undefined}
            className="inline-flex items-center gap-1 rounded-full border border-amber/30 bg-amber/10 px-3 py-1.5 text-label text-amber hover:bg-amber/20"
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden />
            {t("common.open")}
          </a>
        )}
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="flex h-10 w-10 items-center justify-center rounded-full text-cream/80 hover:bg-white/10 hover:text-cream"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div
        className="flex min-h-0 flex-1 items-center justify-center px-3 transition-[transform,opacity] duration-150"
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          opacity: dragY ? Math.max(0.4, 1 - dragY / 400) : undefined,
        }}
      >
        {media === "pdf" && url ? (
          <iframe
            title={label}
            src={url}
            onClick={keepOpen}
            className="h-full max-h-[78vh] w-full max-w-4xl rounded-lg border border-white/10 bg-white"
          />
        ) : media === "image" && url ? (
          <img
            src={url}
            alt={label}
            draggable={false}
            className="max-h-full max-w-full select-none object-contain"
          />
        ) : (
          <div
            className={cn(
              "flex aspect-[4/5] w-full max-w-sm items-center justify-center rounded-2xl bg-gradient-to-br px-6 text-center text-title font-medium text-cream/90",
              item.gradient ?? pickVisionGradient(item.caption || item.id),
            )}
          >
            {item.caption || tx("Your dream")}
          </div>
        )}
      </div>

      <div className="shrink-0 px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-3 text-center">
        <h2 id={titleId} className="mx-auto max-w-2xl text-title italic text-cream">
          {label}
        </h2>
        {addedBy && (
          <p className="mt-1 text-label text-cream/75">{addedBy}</p>
        )}
      </div>
    </div>
  );
}
