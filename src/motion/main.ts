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
 *                 changing in between, and a slow current of light flows through the dot grid. When a message gets
 *                 around the visitor's block, the name lights up and one message leads down the page.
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
  const name = state === 'on' ? headline(document, signal) : null;
  // The canvases are decoration, so they load after the page is readable.
  idle(() => {
    if (signal.aborted) return;
    void import('./stage').then(({ arena, backdrop, courier }) => {
      if (signal.aborted) return;
      backdrop(state === 'on', signal);
      const mark = document.querySelector('.na .kernel, .brand .kernel');
      if (state === 'on' && !firstVisit && mark) waveFrom(mark);
      const board = document.querySelector<HTMLElement>('.intro');
      // A message got around the visitor's block: the name lights up in answer and sends it on, down the page.
      const send = state === 'on' ? courier(signal) : undefined;
      if (board) arena(board, state === 'on', signal, firstVisit ? 3.4 : 0.4, () => name?.answer(send)); // after the name, not during it
    });
  });
  if (state === 'off') return;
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
// The visitor starts this one, so the motion switch leaves it alone. The system's setting does not.
flow(document, () => state === 'on' || !reduced.matches, new AbortController().signal);
start();
