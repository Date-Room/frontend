import { useSyncExternalStore } from "react";

/**
 * Is anyone's camera on screen right now? The call sets it, the room's
 * backdrop reads it: anything moving behind live video makes the computer
 * redraw the whole window for as long as the call lasts.
 */
let live = false;
const listeners = new Set<() => void>();

export function setLiveVideo(next: boolean): void {
  if (next === live) return;
  live = next;
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function useLiveVideo(): boolean {
  return useSyncExternalStore(subscribe, () => live, () => false);
}
