/**
 * Keeps the page usable on a machine that draws slowly, for example one without a graphics card. The first screen
 * reports how long each picture took to reach the glass. When that stays slow, it pauses as long as it draws, so half
 * the time is free for clicks, and everything that asks `struggling()` does less. It recovers by itself.
 */
const SLOW = 50;   // ms: above the 33 of a phone that saves power
const FULL = 12;
let load = 0;

/** Takes the time of the last picture; returns how long to wait before the next one. One slow picture is no trend. */
export function pace(took: number): number {
  load = Math.min(FULL, Math.max(0, load + (took > SLOW ? Math.min(4, took / SLOW) : -0.25)));
  return struggling() ? Math.min(1000, took) : 0;
}
export const struggling = (): boolean => load >= FULL;
