import { struggling } from './pace';
import { pulse } from './pulse';

export const MODES = ['light', 'dark', 'neon', 'terminal'] as const;
export type Mode = (typeof MODES)[number];
const KEY = 'mode';
const EVENT = 'mode:change';

export const isMode = (value: unknown): value is Mode => MODES.includes(value as Mode);

/** A saved choice wins; a first visit follows the system. */
export function resolveMode(stored: string | null, systemDark: boolean): Mode {
  return isMode(stored) ? stored : systemDark ? 'dark' : 'light';
}

export const onModeChange = (fn: () => void, signal: AbortSignal): void => {
  window.addEventListener(EVENT, fn, { signal });
};

const read = (): string | null => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};

function apply(mode: Mode): void {
  const html = document.documentElement;
  html.dataset['mode'] = mode;
  const bg = getComputedStyle(html).getPropertyValue('--bg').trim();
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = bg;
  for (const i of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) i.checked = i.value === mode;
  for (const n of document.querySelectorAll('[data-mode-name]')) n.textContent = mode;
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Runs one page transition at a time. Overlapping ones crash the tab in Chrome, so a change made
 * during a transition joins it: the circle that is already growing shows the newest mode.
 * A click never waits longer than `patience` for the browser to take its picture of the old page.
 */
export function oneAtATime<T extends { finished: Promise<unknown> }>(start: (update: () => void) => T, patience = 300) {
  let latest = (): void => {};
  let running = false;
  let open = false; // the browser has taken its picture of the old page, so changes show at once
  const end = () => { running = false; };
  const go = () => { open = true; latest(); };
  return (update: () => void, animated: boolean): T | null => {
    latest = update;
    if (running) {
      if (open) update();
      return null;
    }
    if (!animated) {
      update();
      return null;
    }
    open = false;
    const transition = start(go);
    running = true;
    setTimeout(() => { if (running && !open) go(); }, patience);
    transition.finished.then(end, end);
    return transition;
  };
}

const change = oneAtATime((update) => document.startViewTransition(update));

/** Opens the new mode as a growing circle where the browser supports it; otherwise it just switches. */
function applyFrom(mode: Mode, origin: Element | null, animated: boolean): void {
  const transition = change(() => apply(mode), animated && !!origin && 'startViewTransition' in document && !struggling());
  if (!transition || !origin) return;
  const r = origin.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
      { duration: 620, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
    );
    pulse(x, y, 1.4);
  }).catch(() => { /* the browser skipped the animation, for example in a hidden tab; the mode is applied */ });
}

export function modeSwitch(animated: () => boolean): void {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  apply(resolveMode(read(), dark.matches));

  document.addEventListener('change', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.name !== 'mode' || !isMode(input.value)) return;
    try { localStorage.setItem(KEY, input.value); } catch { /* lasts for this page view */ }
    applyFrom(input.value, input.closest('label') ?? input, animated());
  });
  dark.addEventListener('change', () => { if (!isMode(read())) applyFrom(resolveMode(null, dark.matches), null, false); });
  // The same site open in another tab switches along.
  window.addEventListener('storage', (e) => { if (e.key === KEY) applyFrom(resolveMode(read(), dark.matches), null, false); });
}
