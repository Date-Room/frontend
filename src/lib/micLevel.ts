/**
 * Mic level maths for the level meter. Kept pure so it can be tested
 * without an AudioContext.
 */

/** Speech sits well below full scale, so the raw RMS is boosted until a
 *  normal speaking voice fills most of the meter. */
const GAIN = 4;

/** 0..1 loudness of one AnalyserNode time-domain frame (bytes centred on
 *  128). Silence, and a muted track, read as 0. */
export function levelFromTimeDomain(frame: ArrayLike<number>): number {
  if (frame.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i++) {
    const v = (frame[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / frame.length) * GAIN);
}

/** Rise instantly, fall gently, so a word reads as a pulse rather than a
 *  flicker. */
export function smoothLevel(previous: number, next: number, decay = 0.85): number {
  return Math.max(next, previous * decay);
}
