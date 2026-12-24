import { pointerEffects } from './pointer';
import { headline } from './headline';
import { stir } from './stir';
import { reveal, type } from './reveal';
import { flow } from './flow';
import { logo } from './logo';
import { waveFrom } from './pulse';
import { modeSwitch } from './mode';
import { readStored, resolveMotion, store, type MotionState } from './preference';

/**
 * Entry point. The page is complete without this file: it only adds motion on top.
 *
 * First load, one thing at a time:
 *   first visit   everything is readable, the name in unlit tiles. The Kernel S in the name opens and its
 *                 light fills the other letters (0 to 3 s), then runs out across the grid (3 to 4.2 s).
 *   later visits  the name is already lit; only the light runs across the grid (1.2 s).
 *   after that    messages race across the dots of the first screen, the light runs through the name every four seconds with single tiles
 *                 changing in between, and a slow current of light flows through the dot grid.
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
      const mark = document.querySelector('.na .kernel, .brand .kernel');
      if (state === 'on' && !firstVisit && mark) waveFrom(mark);
    });
  });
  const board = document.querySelector<HTMLElement>('.intro');
  if (board) idle(() => {
    if (signal.aborted) return;
    void import('./arena').then(({ arena }) => {
      if (!signal.aborted) arena(board, state === 'on', signal, firstVisit ? 3.4 : 0.4); // after the name, not during it
    });
  });
  if (state === 'off') return;
  const name = headline(document, signal);
  logo(document, signal, name?.light);
  stir(document, signal);
  const intro = document.querySelector('.intro');
  if (intro) type(intro);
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
