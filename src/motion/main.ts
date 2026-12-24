import { pointerEffects } from './pointer';
import { decode } from './decode';
import { reveal } from './reveal';
import { flow } from './flow';
import { logo } from './logo';
import { modeSwitch } from './mode';
import { readStored, resolveMotion, store, type MotionState } from './preference';

/**
 * Entry point. The page is complete without this file: it only adds motion on top.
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

  // The canvas is decoration, so it loads after the page is readable.
  idle(() => {
    if (signal.aborted) return;
    void import('./backdrop').then(({ backdrop }) => { if (!signal.aborted) backdrop(state === 'on', signal); });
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
