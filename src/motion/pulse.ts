/** Lets any effect ripple the backdrop without importing it. Coordinates are viewport pixels. */
export interface Pulse { x: number; y: number; power: number }
const NAME = 'motion:pulse';

export const pulse = (x: number, y: number, power = 1): void => {
  window.dispatchEvent(new CustomEvent<Pulse>(NAME, { detail: { x, y, power } }));
};

export const pulseFrom = (el: Element, power = 1): void => {
  const r = el.getBoundingClientRect();
  pulse(r.left + r.width / 2, r.top + r.height / 2, power);
};

export const onPulse = (fn: (p: Pulse) => void, signal: AbortSignal): void => {
  window.addEventListener(NAME, (e) => fn((e as CustomEvent<Pulse>).detail), { signal });
};
