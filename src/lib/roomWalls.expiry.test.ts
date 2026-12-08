/**
 * Fridge notes can be given a last day ("Gone after Friday"). Expiry is
 * evaluated at render time — no server job — and an expired note is
 * archived, not deleted: the row keeps it, the fridge and the arrival
 * greeting just stop showing it.
 */
import { describe, expect, it } from "vitest";
import {
  dateInputFromExpiry,
  describeFridgeNoteExpiry,
  expiryFromDateInput,
  greetingFridgeNote,
  isFridgeNoteExpired,
  liveFridgeNotes,
  markPartnerNotesSeen,
  nextFridgeNoteExpiry,
  parseFridgeNotes,
  type FridgeNote,
} from "@/lib/roomWalls";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const HOUR = 3_600_000;

function note(over: Partial<FridgeNote> = {}): FridgeNote {
  return {
    id: over.id ?? "n1",
    text: "Thinking about you",
    pinned_by: "partner",
    pinned_by_name: "Sam",
    pinned_at: "2026-12-07T10:00:00Z",
    seen_by: ["partner"],
    ...over,
  };
}

describe("isFridgeNoteExpired", () => {
  it("never expires a note without an end date", () => {
    expect(isFridgeNoteExpired(note(), NOW)).toBe(false);
  });

  it("keeps a note up until its expiry, then archives it", () => {
    const n = note({ expires_at: new Date(NOW + HOUR).toISOString() });
    expect(isFridgeNoteExpired(n, NOW)).toBe(false);
    expect(isFridgeNoteExpired(n, NOW + HOUR)).toBe(true);
  });

  it("does not hide a note whose date is garbage", () => {
    expect(isFridgeNoteExpired(note({ expires_at: "not a date" }), NOW)).toBe(false);
  });
});

describe("liveFridgeNotes", () => {
  it("drops expired notes and keeps the rest in order", () => {
    const notes = [
      note({ id: "a" }),
      note({ id: "gone", expires_at: new Date(NOW - 1).toISOString() }),
      note({ id: "soon", expires_at: new Date(NOW + HOUR).toISOString() }),
    ];
    expect(liveFridgeNotes(notes, NOW).map((n) => n.id)).toEqual(["a", "soon"]);
  });

  it("archives rather than deletes: re-persisting keeps the expired row", () => {
    const expired = note({ id: "gone", expires_at: new Date(NOW - 1).toISOString(), seen_by: [] });
    const next = markPartnerNotesSeen([note({ id: "a", seen_by: [] }), expired], "me");
    expect(next.map((n) => n.id)).toEqual(["a", "gone"]);
    expect(next[1].expires_at).toBe(expired.expires_at);
  });
});

describe("greetingFridgeNote with expiry", () => {
  it("does not greet with an expired note, even an urgent one", () => {
    const notes = [
      note({ id: "old", emergency: true, expires_at: new Date(NOW - 1).toISOString() }),
      note({ id: "fresh" }),
    ];
    expect(greetingFridgeNote(notes, "me", NOW)?.id).toBe("fresh");
  });

  it("greets with nothing when the only unread partner note has expired", () => {
    const notes = [note({ expires_at: new Date(NOW - 1).toISOString() })];
    expect(greetingFridgeNote(notes, "me", NOW)).toBeNull();
  });

  it("never greets the author with their own note", () => {
    expect(greetingFridgeNote([note({ pinned_by: "me", seen_by: [] })], "me", NOW)).toBeNull();
  });
});

describe("parseFridgeNotes", () => {
  it("round-trips expires_at and leaves it off notes that have none", () => {
    const at = "2026-12-12T00:00:00.000Z";
    const { notes } = parseFridgeNotes({
      notes: [
        { id: "a", text: "one", pinned_by: "p", pinned_at: "2026-12-08T01:00:00Z", expires_at: at },
        { id: "b", text: "two", pinned_by: "p", pinned_at: "2026-12-08T00:00:00Z" },
      ],
    });
    expect(notes[0].expires_at).toBe(at);
    expect(notes[1].expires_at).toBeUndefined();
    expect(JSON.parse(JSON.stringify(notes[1]))).not.toHaveProperty("expires_at");
  });
});

describe("composer date ↔ expires_at", () => {
  it("'Gone after Friday' lasts the whole of Friday, local time", () => {
    const iso = expiryFromDateInput("2026-12-11")!;
    const at = new Date(iso);
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours()]).toEqual([2026, 11, 12, 0]);
    expect(isFridgeNoteExpired({ expires_at: iso }, new Date(2026, 11, 11, 23, 59).getTime())).toBe(false);
    expect(isFridgeNoteExpired({ expires_at: iso }, new Date(2026, 11, 12, 0, 0).getTime())).toBe(true);
  });

  it("turns back into the same date for editing", () => {
    expect(dateInputFromExpiry(expiryFromDateInput("2026-12-31"))).toBe("2026-12-31");
    expect(dateInputFromExpiry(undefined)).toBe("");
  });

  it("treats an empty or malformed picker value as no end date", () => {
    expect(expiryFromDateInput("")).toBeUndefined();
    expect(expiryFromDateInput("12/11/2026")).toBeUndefined();
  });
});

describe("describeFridgeNoteExpiry", () => {
  const now = new Date(2026, 11, 8, 15, 0).getTime(); // Tuesday afternoon
  const when = (date: string) => describeFridgeNoteExpiry(expiryFromDateInput(date), now)?.when;

  it("reads today, tomorrow, a weekday this week, or a date further out", () => {
    expect(when("2026-12-08")).toBe("today");
    expect(when("2026-12-09")).toBe("tomorrow");
    expect(when("2026-12-11")).toBe("this_week");
    expect(when("2026-12-20")).toBe("later");
    expect(describeFridgeNoteExpiry(undefined, now)).toBeNull();
  });
});

describe("nextFridgeNoteExpiry", () => {
  it("finds the soonest future expiry so the view can re-render then", () => {
    const notes = [
      note({ expires_at: new Date(NOW - HOUR).toISOString() }),
      note({ expires_at: new Date(NOW + 2 * HOUR).toISOString() }),
      note({ expires_at: new Date(NOW + HOUR).toISOString() }),
      note(),
    ];
    expect(nextFridgeNoteExpiry(notes, NOW)).toBe(NOW + HOUR);
    expect(nextFridgeNoteExpiry([note()], NOW)).toBeNull();
  });
});
