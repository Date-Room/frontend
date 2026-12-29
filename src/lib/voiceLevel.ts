/** How often the "who is speaking" ring moves: about 15 times a second. */
export const VOICE_RING_MS = 66;

/**
 * Pure: the ring's next level. Fast up, so a consonant lands at once; slower
 * down, so it falls away instead of flickering between syllables. Below what
 * anyone could see it is exactly 0, which lets silence cost nothing.
 */
export function nextVoiceLevel(level: number, energy: number): number {
  const next = level + (energy - level) * (energy > level ? 0.9 : 0.4);
  return next < 0.004 ? 0 : next;
}
