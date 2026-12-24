/** Lets any effect ripple the backdrop without importing it. Coordinates are viewport pixels. */
export interface Pulse { x: number; y: number; power: number; wave: boolean }
const NAME = 'motion:pulse';

export const pulse = (x: number, y: number, power = 1, wave = false): void => {
  window.dispatchEvent(new CustomEvent<Pulse>(NAME, { detail: { x, y, power, wave } }));
};

export const pulseFrom = (el: Element, power = 1, wave = false): void => {
  const r = el.getBoundingClientRect();
  pulse(r.left + r.width / 2, r.top + r.height / 2, power, wave);
};

/** The logo has landed: light runs out from it across the whole grid. */
export const waveFrom = (el: Element): void => pulseFrom(el, 0.9, true);

export const onPulse = (fn: (p: Pulse) => void, signal: AbortSignal): void => {
  window.addEventListener(NAME, (e) => fn((e as CustomEvent<Pulse>).detail), { signal });
};
