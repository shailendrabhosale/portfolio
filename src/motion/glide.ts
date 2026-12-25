/** One velocity curve for a whole path. Every tile on it reads its own slice, so nothing stops at a tile edge. */
import { range } from '../logo/tiles';

export function bezier([x1, y1, x2, y2]: readonly [number, number, number, number]): (x: number) => number {
  const f = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (f(x1, x2, m) < x) lo = m; else hi = m; }
    return f(y1, y2, (lo + hi) / 2);
  };
}

/** steps: how far the light is through this slice, 0 to 1, one value every 16 ms. */
export interface Slice { delay: number; duration: number; steps: number[] }

/** `total` is the length of the path. Ask the result for the slice that begins at `from` and is `length` long. */
export function glide(total: number, ms: number, curve: readonly [number, number, number, number]): (from: number, length: number) => Slice {
  const frames = Math.ceil(ms / 16);
  const ease = bezier(curve);
  const travelled = range(frames + 1, (i) => ease(i / frames) * total);
  return (from, length) => {
    const progress = (i: number) => Math.min(1, Math.max(0, ((travelled[i] ?? total) - from) / length));
    let a = 0, b = frames;
    while (a < frames && progress(a + 1) <= 0) a++;
    while (b > a + 1 && progress(b - 1) >= 1) b--;
    return { delay: (a / frames) * ms, duration: ((b - a) / frames) * ms, steps: range(b - a + 1, (i) => progress(a + i)) };
  };
}
