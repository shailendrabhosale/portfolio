import { pointerEffects } from './pointer';
import { decode } from './decode';
import { reveal } from './reveal';
import { flow } from './flow';
import { logo } from './logo';
import { waveFrom } from './pulse';
import { modeSwitch } from './mode';
import { readStored, resolveMotion, store, type MotionState } from './preference';

/**
 * Entry point. The page is complete without this file: it only adds motion on top.
 *
 * First load, one thing at a time:
 *   first visit   the text is readable and the grid is still. The logo builds (0 to 3.7 s), then light
 *                 runs out from it across the grid (3.7 to 4.9 s). Nothing else plays by itself.
 *   later visits  the logo is already there; only the light runs (1.2 s).
 *
 * Everything hangs off one AbortController, so switching motion off removes it all.
 */
const html = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let state: MotionState = resolveMotion(readStored(), reduced.matches);
let effects = new AbortController();

const idle = (fn: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 200);

function start(): void {
  effects.abort();
  effects = new AbortController();
  const { signal } = effects;
  html.dataset['motion'] = state;
  for (const b of document.querySelectorAll('[data-motion-toggle]')) b.setAttribute('aria-pressed', String(state === 'on'));

  const firstVisit = 'intro' in html.dataset; // read before logo() clears it
  // The canvas is decoration, so it loads after the page is readable.
  idle(() => {
    if (signal.aborted) return;
    void import('./backdrop').then(({ backdrop }) => {
      if (signal.aborted) return;
      backdrop(state === 'on', signal);
      const mark = document.querySelector('.brand .kernel');
      if (state === 'on' && !firstVisit && mark) waveFrom(mark);
    });
  });
  if (state === 'off') return;
  const name = document.querySelector<HTMLElement>('[data-decode]');
  if (name) decode(name, signal);
  logo(document, signal);
  reveal(document, signal);
  pointerEffects(document, signal);
}

document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element) || !e.target.closest('[data-motion-toggle]')) return;
  state = state === 'on' ? 'off' : 'on';
  store(state);
  start();
});
reduced.addEventListener('change', () => {
  const next = resolveMotion(readStored(), reduced.matches);
  if (next !== state) { state = next; start(); }
});

modeSwitch(() => state === 'on');
flow(document, () => state === 'on', new AbortController().signal);
start();
