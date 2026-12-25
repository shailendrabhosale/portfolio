/** The name in tiles. A light leaves the Kernel's hot square and runs through every letter the way a pen would write it:
 *  corners turn, straights slide, and each tile it crosses gets its next pattern. All times in milliseconds. */
import type { Way } from '../logo/letters';
import { glide, type Slice } from './glide';

const T = {
  letter: 105,      // from one letter to the next
  start: 420,       // a stroke takes this long, plus
  tile: 125,        // this much for every tile on it
  touch: 620,       // one tile on its own
  cool: 900,        // hot back to ink
  press: 420,       // the hot square dips as it sends the light
  lead: 660,        // the square has grown and the S has begun to open
  rest: 7000,       // between two runs of the light
  stir: 420,        // between two single tiles that change on their own, plus up to as much again
};
const CURVE = [0.4, 0, 0.3, 1] as const;
const AWAY = 106;   // percent: just past the clipped edge of a tile
const TURN = 92;    // degrees: the same for a corner

/** Lines become dots and dots become lines. Solid tiles stay solid: they hold the letter's shape together. */
export function nextTile(tile: string): string {
  if (tile.endsWith('-lines')) return tile.replace('lines', 'dots');
  return tile.replace('dots', 'lines');
}

/** Where a pattern stands on its way through a tile: -1 about to come in, 0 in place, 1 gone.
 *  Corners turn around their inner corner (transform-origin in name-art.css), so lines flow around the bend. */
export function through(way: Way, p: number): string {
  if (way === 'c' || way === 'a') return `rotate(${+((way === 'c' ? TURN : -TURN) * p).toFixed(2)}deg)`;
  const x = way === 'r' || way === 'x' ? 1 : way === 'l' ? -1 : 0;
  const y = way === 'd' || way === 'x' ? 1 : way === 'u' ? -1 : 0;
  return `translate(${+(x * AWAY * p).toFixed(2)}%, ${+(y * AWAY * p).toFixed(2)}%)`;
}

interface Letter { cells: HTMLElement[]; at: number; ms: number; slice: (step: number) => Slice; kernel: boolean }

export function headline(root: ParentNode, signal: AbortSignal): { light: () => void } | null {
  const art = root.querySelector<HTMLElement>('.na');
  const mark = art?.querySelector<HTMLElement>('.kernel');
  const core = mark?.querySelector<HTMLElement>('.k-core');
  if (!art || !mark || !core) return null;
  // The light runs along both lines at once; the second one starts three letters later.
  const letters: Letter[] = [...art.querySelectorAll('.na-row')].flatMap((row, line) =>
    [...row.children].map((l, i) => {
      const cells = [...l.querySelectorAll<HTMLElement>('.na-c')];
      const steps = Math.max(...cells.map((c) => Number(c.dataset['step']))) + 1;
      const ms = T.start + steps * T.tile;
      const run = glide(steps, ms, CURVE);
      return { cells, at: (i + 3 * line) * T.letter, ms, slice: (step: number) => run(step, 1), kernel: l === mark };
    }));
  const end = Math.max(...letters.map((l) => l.at + l.ms));
  const alone = glide(1, T.touch, CURVE)(0, 1);
  const moving = new Map<HTMLElement, () => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let seen = true;
  let over = false;
  let under: Element | null = null; // the tile the pointer is on

  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };
  const solid = (cell: HTMLElement) => !!cell.dataset['t']?.endsWith('solid');
  const heat = (cell: HTMLElement, delay = 0) => cell.animate([{ color: 'var(--hot)', offset: 0 }], { delay, duration: T.cool, easing: 'ease-in' });

  /** Brings the next pattern in, hot, and takes the old one out. `cover` leaves the old one lying underneath. */
  const slide = (cell: HTMLElement, tile: string, { delay, duration, steps }: Slice, cover = false) => {
    const old = cell.querySelector<HTMLElement>('.na-x');
    if (!old || moving.has(cell)) return;
    const next = old.cloneNode(true) as HTMLElement;
    next.querySelector('use')?.setAttribute('href', `#t-${tile}`);
    const way = (cell.dataset['way'] ?? 'r') as Way;
    const options = { delay, duration, fill: 'both' } as const;
    const runs = [next.animate(steps.map((p) => ({ transform: through(way, p - 1) })), options)];
    if (!cover) runs.push(old.animate(steps.map((p) => ({ transform: through(way, p) })), options));
    const settle = () => {
      if (!moving.delete(cell)) return;
      old.remove();
      for (const r of runs) r.cancel();
      cell.dataset['t'] = tile;
      cell.dataset['lit'] = '';
    };
    if (!('hot' in cell.dataset)) next.animate([{ color: 'var(--hot)' }, { color: 'var(--ink)' }], { delay, duration: T.cool, easing: 'ease-in', fill: 'backwards' });
    cell.append(next);
    moving.set(cell, settle);
    runs[0]?.finished.then(settle, () => { /* settled early: motion was switched off */ });
  };
  const change = (cell: HTMLElement, slice: Slice) => slide(cell, nextTile(cell.dataset['t'] ?? ''), slice);

  /** One run of the light, from the hot square to the last letter. */
  const run = () => {
    if (mark.dataset['state'] !== 'done') return; // still opening
    core.animate([{ transform: 'none' }, { transform: 'scale(.8)', offset: 0.4 }, { transform: 'none' }], { duration: T.press, easing: 'ease-in-out' });
    for (const { cells, at, slice } of letters) {
      later(() => {
        for (const c of cells) {
          const part = slice(Number(c.dataset['step']));
          if (!solid(c)) change(c, part);
          else if (!('hot' in c.dataset)) heat(c, part.delay);
        }
      }, at);
    }
  };
  const rest = () => later(() => {
    if (seen && !over && !document.hidden) run();
    rest();
  }, T.rest);

  /** Between the runs, one tile at a time changes its pattern, anywhere in the name. */
  const loose = letters.flatMap((l) => l.cells).filter((c) => !solid(c));
  const stirring = () => later(() => {
    const cell = loose[Math.floor(Math.random() * loose.length)];
    if (cell && seen && !over && !document.hidden) change(cell, alone);
    stirring();
  }, T.stir * (1 + Math.random()));

  /** First visit: the light writes the unlit letters while the S opens by itself, then the runs begin. */
  const light = () => {
    for (const { cells, at, slice, kernel } of letters) {
      if (!kernel) later(() => { for (const c of cells) slide(c, c.dataset['t'] ?? '', slice(Number(c.dataset['step'])), true); }, T.lead + at - T.letter);
    }
    later(() => { art.dataset['state'] = 'done'; stirring(); }, T.lead + end + T.cool);
    rest();
  };

  const touch = (e: PointerEvent) => {
    if (art.dataset['state'] !== 'done' || mark.dataset['state'] !== 'done' || !(e.target instanceof Element)) return;
    const cell = e.target.closest<HTMLElement>('.na-c');
    // A tile that slides in under a resting pointer counts as a new touch for the browser, not for us.
    if (!cell || (cell === under && e.type === 'pointerover')) return;
    under = cell;
    if (moving.has(cell)) return;
    if (solid(cell)) heat(cell);
    else change(cell, alone);
  };
  art.addEventListener('pointerover', touch, { signal });
  art.addEventListener('pointerdown', touch, { signal });
  art.addEventListener('pointerenter', () => { over = true; }, { signal });
  art.addEventListener('pointerleave', () => { over = false; under = null; }, { signal });
  // The hot square sends the light on request.
  for (const type of ['pointerenter', 'pointerdown'] as const) {
    core.addEventListener(type, () => { if (art.dataset['state'] === 'done' && !moving.size) run(); }, { signal });
  }

  const io = new IntersectionObserver((entries) => { seen = entries.at(-1)?.isIntersecting ?? true; });
  io.observe(art);

  signal.addEventListener('abort', () => {
    io.disconnect();
    for (const id of timers) clearTimeout(id);
    for (const settle of [...moving.values()]) settle();
    for (const a of art.getAnimations({ subtree: true })) a.cancel();
    art.dataset['state'] = 'done';
  }, { once: true });

  if ('intro' in document.documentElement.dataset) art.dataset['state'] = 'unlit';
  else { later(run, T.lead); rest(); stirring(); }
  return { light };
}
