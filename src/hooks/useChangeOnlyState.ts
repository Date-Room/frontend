import { useCallback, useRef, useState } from "react";

/** How often the Watch and Music progress bars read the player. 500ms
 *  re-rendered both trees twice a second during a call, for a bar that
 *  moves a pixel or two (frontend#1); once a second looks the same. */
export const PROGRESS_POLL_MS = 1000;

/**
 * useState whose setter is a no-op when the value is unchanged (Object.is
 * against the last value set). For pollers: a paused player reports the
 * same position every tick, and React's own bail-out on an equal value is
 * not guaranteed to skip the render. Takes plain values only, no updater
 * functions, so the last value set is always known.
 */
export function useChangeOnlyState<T>(initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState(initial);
  const last = useRef(initial);
  const set = useCallback((next: T) => {
    if (Object.is(last.current, next)) return;
    last.current = next;
    setValue(next);
  }, []);
  return [value, set];
}
