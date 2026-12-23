/** How long the door takes to open and let you through. Matches .at-door in index.css. */
export const DOOR_MS = 900;

/**
 * Resolves once the door has opened, or at once for reduced motion. Timed from
 * the first painted frame, so a slow device still sees it open; the longer
 * timer is for a hidden tab, which paints nothing.
 */
export function throughTheDoor(): Promise<void> {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  return new Promise((resolve) => {
    requestAnimationFrame(() => window.setTimeout(resolve, DOOR_MS));
    window.setTimeout(resolve, DOOR_MS * 2);
  });
}
