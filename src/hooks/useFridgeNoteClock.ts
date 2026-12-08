import { useEffect, useState } from "react";
import { isFridgeNoteExpired, nextFridgeNoteExpiry, type FridgeNote } from "@/lib/roomWalls";

/** setTimeout overflows past ~24.8 days; re-arm in chunks below that. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * "Now", for filtering expired fridge notes at render time. Ticks once at
 * the next note's expiry so a note that runs out while the room is open
 * leaves without a reload — no polling, no server job.
 */
export function useFridgeNoteClock(notes: FridgeNote[]): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const current = Date.now();
    // New notes can arrive already past their date (written on another
    // device); catch up so they're filtered on this render pass.
    if (notes.some((n) => isFridgeNoteExpired(n, current) && !isFridgeNoteExpired(n, now))) {
      setNow(current);
      return;
    }
    const next = nextFridgeNoteExpiry(notes, current);
    if (next === null) return;
    const id = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(next - current + 50, MAX_TIMEOUT_MS),
    );
    return () => window.clearTimeout(id);
  }, [notes, now]);

  return now;
}
