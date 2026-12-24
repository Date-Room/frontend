import { tx, useLang } from "@/i18n/tx";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRoomSession } from "@/context/RoomSessionContext";
import { useActivitySession } from "@/hooks/useActivitySession";
import {
  greetingFridgeNote,
  markPartnerNotesSeen,
  parseFridgeNotes,
  type FridgeNote,
} from "@/lib/roomWalls";

type Props = {
  enabled: boolean;
};

/**
 * First thing partners see when entering a persistent room — a pinned
 * note left on the fridge. Dismiss with "Take it in".
 */
export function PinnedNoteGate({ enabled }: Props) {
  useLang();
  const room = useRoomSession();
  const { session, state: durable, ready } = useActivitySession("pinned_note");

  const { notes } = useMemo(() => parseFridgeNotes(durable), [durable]);
  const note = useMemo(
    () => (enabled && ready ? greetingFridgeNote(notes, room.senderId) : null),
    [enabled, ready, notes, room.senderId],
  );
  const visible = !!note && !!session;

  if (!visible || !note || !session) return null;

  async function dismiss() {
    await session!.persist({
      notes: markPartnerNotesSeen(notes, room.senderId),
    } as unknown as Record<string, unknown>);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/85 backdrop-blur-md px-4 animate-fade-in">
      <div className="w-full max-w-md text-center">
        <p className="italic text-cream/90 text-title mb-4">
          {note.emergency ? tx("A note was waiting for you") : tx("Something was left for you")}
        </p>
        <div className="relative mx-auto max-w-sm">
          <span
            className="absolute -top-2 left-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_rgba(237,197,148,0.6)]"
            aria-hidden
          />
          <div className="rounded-2xl bg-[#F5E6D3] px-6 py-8 text-start shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            <p className="text-[#2A2018] text-title leading-relaxed whitespace-pre-wrap">
              {note.text}
            </p>
            <p className="mt-4 text-label text-[#2A2018]/45">
              {tx("From {{pinned_by_name}}", { pinned_by_name: note.pinned_by_name })}
            </p>
            <div className="mt-6 flex justify-center">
              <Button
                type="button"
                onClick={() => void dismiss()}
                className="rounded-full px-8 text-primary-foreground hover:opacity-90"
                style={{ backgroundColor: "var(--room-accent, hsl(var(--primary)))" }}
              >
                {tx("Take it in")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pin a note from the Bookshelf tab — shown to partner on next entry. */
export function PinNotePanel() {
  useLang();
  const room = useRoomSession();
  const { session, state: durable } = useActivitySession("pinned_note");
  const { notes } = useMemo(() => parseFridgeNotes(durable), [durable]);
  const [text, setText] = useState("");
  const [emergency, setEmergency] = useState(true);

  if (!room.canPersist || !session) return null;

  async function pin(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    const newNote: FridgeNote = {
      id: crypto.randomUUID(),
      text: body,
      pinned_by: room.senderId,
      pinned_by_name: room.displayName,
      pinned_at: new Date().toISOString(),
      emergency,
      seen_by: [room.senderId],
    };
    await session!.persist({ notes: [...notes, newNote] } as unknown as Record<string, unknown>, {
      event_type: "note_pinned",
      payload: { emergency },
    });
    setText("");
  }

  return (
    <form onSubmit={(e) => void pin(e)} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
      <p className="text-label text-muted-foreground">
        {tx("Pin a note for them")}
      </p>
      {notes.length > 0 && (
        <p className="text-label text-muted-foreground">
          {tx("{{count}} notes up — new ones are added, not replaced.", { count: notes.length })}
        </p>
      )}
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={tx("Thinking about you today…")}
        rows={3}
        className="bg-secondary/50 border-white/10 resize-none "
      />
      <label className="flex items-center gap-2 text-label text-muted-foreground cursor-pointer">
        <input
          type="checkbox"
          checked={emergency}
          onChange={(e) => setEmergency(e.target.checked)}
          className="rounded border-border"
        />
        {tx("Show as the first thing they see when they enter")}
      </label>
      <Button type="submit" className="rounded-full w-full" disabled={!text.trim()}>
        {tx("Pin note")}
      </Button>
    </form>
  );
}
