import { tx, useLang } from "@/i18n/tx";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import type { Room } from "@/lib/rooms";
import { squadInviteUrl } from "@/lib/squad";
import { cn } from "@/lib/utils";

const SHARE_BTN = "lp-btn-line lp-btn-small";

/** Copy and share the squad's invite. In the room's header, because the call
 *  can't start until someone else is here, and at the top of the squad sheet,
 *  because that is where people look when they want to add someone. */
export function ShareRoom({ room, className }: { room: Room | undefined; className?: string }) {
  useLang();
  if (!room?.code || !room.pin) return null;
  const url = squadInviteUrl(room.code, room.pin);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tx("Link copied. Send it to your squad."));
    } catch {
      toast.error(tx("Couldn't copy. Select the link and copy it."));
    }
  }

  async function share() {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: room?.greeting_headline?.trim() || tx("Join our squad"), url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy();
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button type="button" onClick={() => void copy()} className={SHARE_BTN}>
        <Copy className="h-3.5 w-3.5 text-primary" aria-hidden /> {" "}{tx("Copy link")}
      </button>
      <button type="button" onClick={() => void share()} className={SHARE_BTN}>
        <Share2 className="h-3.5 w-3.5 text-primary" aria-hidden /> {" "}{tx("Share")}
      </button>
    </div>
  );
}
