import { tx, useLang } from "@/i18n/tx";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Copy, Loader2, Palette, Share2 } from "lucide-react";
import { toast } from "sonner";
import { useRoomSession } from "@/context/RoomSessionContext";
import { useRoomCustomization } from "@/context/RoomCustomizationContext";
import { listMyRooms, updateRoom } from "@/lib/rooms";
import { AMBIANCE_PRESETS, PLAIN_MOOD } from "@/lib/ambiance";
import { backgroundMoodLabel } from "@/lib/roomAmbiance";
import { cn } from "@/lib/utils";

type CopiedKey = "code" | "pin" | "link" | null;

/**
 * Room info + customization, mounted on the stage from the Room menu. Shows the
 * invite the same way the pre-room screen does (ID + PIN copy tiles, a copy-link
 * and a share button) and lets members change the background preset — which
 * already carries the accent. Changes persist and broadcast so the partner
 * updates live.
 */
export function RoomSettings() {
  useLang();
  const session = useRoomSession();
  const custom = useRoomCustomization();
  const qc = useQueryClient();
  const [copied, setCopied] = useState<CopiedKey>(null);
  const [busy, setBusy] = useState(false);

  const { data: rooms } = useQuery({
    queryKey: ["my-rooms"],
    queryFn: listMyRooms,
    enabled: session.canPersist,
  });
  const row = rooms?.find((r) => r.id === session.roomId);
  const code = row?.code ?? "";
  const pin = row?.pin ?? "";
  // No `#k=` recap tail on share links — see PreRoom.inviteUrl.
  const inviteUrl = row ? `${window.location.origin}/i/${code}/${pin}` : "";

  const bgId = custom.backgroundId ?? PLAIN_MOOD;
  const bgOptions = [
    { id: PLAIN_MOOD as string, label: tx("None") },
    ...AMBIANCE_PRESETS.map((p) => ({ id: p.id as string, label: p.label })),
  ];

  async function copy(value: string, key: Exclude<CopiedKey, null>) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied((k) => (k === key ? null : k)), 2000);
    } catch {
      toast.error(tx("Couldn't copy — long-press to select."));
    }
  }

  async function share() {
    if (!inviteUrl) return;
    const msg = tx("Join me on DateRoom: {{inviteUrl}}\n\nRoom ID: {{code}}   PIN: {{pin}}", { inviteUrl, code, pin });
    if (navigator.share) {
      try {
        await navigator.share({ title: tx("DateRoom invite"), text: msg });
        return;
      } catch {
        /* fall through to clipboard */
      }
    }
    await navigator.clipboard.writeText(msg).then(
      () => toast.success(tx("Invite copied.")),
      () => toast.error(tx("Couldn't share.")),
    );
  }

  async function pickBackground(id: string) {
    if (!session.canPersist) {
      toast.error(tx("Only members can change the room."));
      return;
    }
    setBusy(true);
    try {
      await updateRoom(session.roomId, { background_id: id });
      await qc.invalidateQueries({ queryKey: ["my-rooms"] });
      if (code) await qc.invalidateQueries({ queryKey: ["invite-card", code] });
      // Carry who + what so the partner's client can announce the change
      // ("Josh set the room to Ocean hush") rather than swapping silently.
      void session.channel.broadcast("customize", {
        background_id: id,
        from: session.senderId,
        by: session.displayName,
      });
      toast.success(tx("Room set to {{backgroundMoodLabel}}.", { backgroundMoodLabel: backgroundMoodLabel(id) }));
    } catch (e) {
      toast.error(e instanceof Error ? tx(e.message) : tx("Couldn't update the room."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-4 sm:p-6">
      {/* Theme — it used to sit permanently on top of the stage; it belongs
          with the room's own settings, where you come to change the room. */}
      <section className="flex flex-col gap-3">
        <p className="px-1 text-label font-semibold text-muted-foreground">
          {tx("Room")}
        </p>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("dr:room:open-theme"))}
          className="focus-ring group flex w-full items-center gap-3 rounded-2xl border border-primary/[0.12] bg-primary/[0.03] px-4 py-3.5 text-start transition hover:border-primary/30 hover:bg-primary/[0.07]"
        >
          <Palette className="h-[18px] w-[18px] shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body text-cream">{tx("Theme")}</span>
            <span className="block truncate text-label text-muted-foreground">
              {tx("Set the mood and colour of the room.")}
            </span>
          </span>
          <ChevronRight
            className="h-4 w-4 shrink-0 text-primary/70 transition group-hover:translate-x-0.5"
            aria-hidden
          />
        </button>
      </section>

      {/* Invite — mirrors the pre-room share block. */}
      <section className="flex flex-col gap-3">
        <p className="px-1 text-label font-semibold text-muted-foreground">
          {tx("Invite")}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <CodeCopyTile label={tx("Room ID")} value={code} copied={copied === "code"} onCopy={() => copy(code, "code")} />
          <CodeCopyTile label={tx("Passcode (PIN)")} value={pin} copied={copied === "pin"} onCopy={() => copy(pin, "pin")} />
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => copy(inviteUrl, "link")}
            disabled={!inviteUrl}
            className={cn(
              "flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.02] py-2.5 text-label font-medium text-cream transition hover:bg-white/5 disabled:opacity-50",
              copied === "link" && "border-emerald-500/40 bg-emerald-500/5 text-emerald-300",
            )}
          >
            {copied === "link" ? (
              <>
                <Check className="h-3.5 w-3.5" /> {" "}{tx("Link copied")}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> {" "}{tx("Copy invite link")}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={share}
            disabled={!inviteUrl}
            className="flex items-center justify-center gap-2 rounded-full py-2.5 text-label font-semibold text-primary-foreground shadow-md transition hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            <Share2 className="h-3.5 w-3.5" /> {" "}{tx("Invite partner…")}
          </button>
        </div>
      </section>

      {/* Background — the chosen preset also sets the room accent. */}
      <section className="flex flex-col gap-2">
        <p className="px-1 text-label font-semibold text-muted-foreground">
          {tx("Background")}{" "} {busy && <Loader2 className="ms-1 inline h-3 w-3 animate-spin" />}
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {bgOptions.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => void pickBackground(b.id)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-body capitalize transition",
                bgId === b.id
                  ? "border-primary/50 bg-primary/[0.08] text-cream"
                  : "border-white/[0.08] bg-white/[0.02] text-muted-foreground hover:text-cream",
              )}
            >
              {tx(b.label)}
            </button>
          ))}
        </div>
      </section>

      {!session.canPersist && (
        <p className="px-1 text-label text-muted-foreground">{tx("Sign in as a member to change the room.")}</p>
      )}
    </div>
  );
}

function CodeCopyTile({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  useLang();
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={tx("Copy {{label}}", { label })}
      className={cn(
        "group rounded-2xl border border-primary/20 bg-black/25 px-4 py-2 text-start transition hover:border-primary/40 hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        copied && "border-emerald-400/40 bg-emerald-400/5",
      )}
    >
      <div className="flex items-center justify-between">
        <p className="text-label font-semibold text-muted-foreground">{label}</p>
        {copied ? (
          <Check className="h-3 w-3 text-emerald-300" />
        ) : (
          <Copy className="h-3 w-3 text-muted-foreground" />
        )}
      </div>
      <p className="select-all text-title font-semibold tracking-wider text-primary tabular-nums">{tx(value) || "—"}</p>
    </button>
  );
}
