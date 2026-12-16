import { useEffect, useState } from "react";

/**
 * The current time, refreshed every `intervalMs`. Only the component that
 * calls this re-renders on each tick, so keep it in a small leaf (the
 * countdown text), never at the top of a page: a page-level 1 Hz ticker
 * re-rendered whole rooms every second for one changing number
 * (frontend#1).
 */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

// setTimeout overflows past 2^31-1 ms (~24.8 days) and fires at once, so
// waits longer than this are taken in steps.
const MAX_TIMEOUT_MS = 2_147_000_000;

/**
 * Whether the clock has reached `targetMs` (false for null). Event-driven:
 * one timer for the moment it flips, instead of re-checking every second,
 * so the caller re-renders once at the crossing rather than on every tick.
 * Rechecks when the tab comes back into view, as a backgrounded tab may
 * have its timers held.
 */
export function useTimeReached(targetMs: number | null): boolean {
  // An unparseable stamp (NaN) is never reached, as `now >= NaN` never was.
  const target = targetMs == null || Number.isNaN(targetMs) ? null : targetMs;
  const reachedNow = target != null && Date.now() >= target;
  // Only here to re-render at the crossing; the answer is read fresh below.
  const [, setReached] = useState(reachedNow);

  useEffect(() => {
    if (target == null) {
      setReached(false);
      return;
    }
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      const wait = target - Date.now();
      if (wait <= 0) {
        setReached(true);
        return;
      }
      setReached(false);
      timer = window.setTimeout(check, Math.min(wait, MAX_TIMEOUT_MS));
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [target]);

  // Read at render time, so a new targetMs is right in its first render,
  // before the effect has caught up.
  return reachedNow;
}
