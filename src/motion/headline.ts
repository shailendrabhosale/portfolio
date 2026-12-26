/** The name in tiles. The Kernel's hot square sends a light through the letters, its own S first: it lights each one
 *  and slides new patterns into its tiles, along the stroke. The pointer does the same to every tile it crosses, in the
 *  direction it moves. All times in milliseconds. */
import type { Way } from '../logo/letters';

const T = {
  letter: 105,      // from one letter to the next
  tile: 55,         // from one tile to the next inside a letter
  slide: 620,
  cool: 1100,       // hot back to ink
  lead: 660,        // the square has grown and the S has begun to open
  press: 460,       // a hot square dips when the light leaves it
  rest: 3800,       // between two runs of the light
  flash: 560,       // the same as cool, for the whole name at once: shorter, so it stays a wave
  stir: 420,        // between two single tiles that change on their own, plus up to as much again
};
const EASE = 'cubic-bezier(0.45, 0, 0.12, 1)';
const AWAY = 106;   // percent: just past the clipped edge of a tile
const TURN = 92;    // degrees: the same for a corner

/** Lines become dots and dots become lines. Solid tiles stay solid: they hold the letter's shape together. */
export function nextTile(tile: string): string {
  if (tile.endsWith('-lines')) return tile.replace('lines', 'dots');
  return tile.replace('dots', 'lines');
}

const BACK: Record<Way, Way> = { r: 'l', l: 'r', u: 'd', d: 'u', c: 'a', a: 'c', x: 'z', z: 'x' };

/** Where a pattern stands on its way through a tile: -1 about to come in, 0 in place, 1 gone. Corners turn around their
 *  inner corner (transform-origin in name-art.css), so the letter keeps its outline while they move. */
export function through(way: Way, p: number): string {
  if (way === 'c' || way === 'a') return `rotate(${way === 'c' ? TURN * p : -TURN * p}deg)`;
  const x = 'rx'.includes(way) ? 1 : 'lz'.includes(way) ? -1 : 0;
  const y = 'dx'.includes(way) ? 1 : 'uz'.includes(way) ? -1 : 0;
  return `translate(${x * AWAY * p}%, ${y * AWAY * p}%)`;
}

/** The way a tile goes when the pointer crosses it by (dx, dy): with the hand, but lines only along themselves. */
export function pushed(tile: string, natural: Way, dx: number, dy: number): Way {
  const [shape = '', fill] = tile.split('-');
  const pick = (along: number, there: Way): Way => (along === 0 ? natural : along > 0 ? there : BACK[there]);
  if (shape === 'di' || shape === 'lo' || shape === 'hi') return pick(dx + dy, 'x');
  if (shape !== 'sq' && shape !== 'up') { // clockwise around the inner corner?
    const right = shape.endsWith('r') ? 1 : -1, down = shape.at(-2) === 'b' ? 1 : -1;
    return pick(right * dy - down * dx, 'c');
  }
  if (fill === 'lines') return shape === 'up' ? pick(dy, 'd') : pick(dx, 'r');
  return Math.abs(dx) >= Math.abs(dy) ? pick(dx, 'r') : pick(dy, 'd');
}

export function headline(root: ParentNode, signal: AbortSignal): { light: () => void; answer: (then?: () => void) => void } | null {
  const art = root.querySelector<HTMLElement>('.na');
  const mark = art?.querySelector<HTMLElement>('.kernel');
  const square = mark?.querySelector<HTMLElement>('.k-core');
  if (!art || !mark || !square) return null;
  // The light runs along both lines at once; the second one starts three letters after the S.
  const letters = [...art.querySelectorAll('.na-row')].flatMap((row, line) => [...row.children].map((l, i) => ({
    cells: [...l.querySelectorAll<HTMLElement>('.na-c')], at: (i + 3 * line) * T.letter, kernel: l === mark,
  })));
  const end = Math.max(...letters.map((l) => l.at));
  const moving = new Map<HTMLElement, () => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let runs = 0;
  let until = 0;    // when the run under way is over
  let seen = true;
  let over = false;
  let under: Element | null = null; // the tile the pointer is on
  let hand: { x: number; y: number } | null = null;

  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };
  const pattern = (cell: HTMLElement) => !cell.dataset['t']?.endsWith('solid');
  const natural = (cell: HTMLElement) => (cell.dataset['way'] ?? 'r') as Way;
  const dip = (el: Element | null) => el?.animate([{ transform: 'none' }, { transform: 'scale(.78)', offset: 0.35 }, { transform: 'none' }], { duration: T.press, easing: 'ease-in-out' });
  const heat = (cell: HTMLElement, duration = T.cool) => cell.animate([{ color: 'var(--hot)', offset: 0 }], { duration, easing: 'ease-in' });

  /** Slides the next pattern in and the old one out. `cover` leaves the old one lying underneath. */
  const slide = (cell: HTMLElement, tile: string, way: Way, cover = false) => {
    const old = cell.querySelector<HTMLElement>('.na-x');
    if (!old || moving.has(cell)) return;
    const next = old.cloneNode(true) as HTMLElement;
    next.querySelector('use')?.setAttribute('href', `#t-${tile}`);
    const options = { duration: T.slide, easing: EASE, fill: 'both' } as const;
    const parts = [next.animate([{ transform: through(way, -1) }, { transform: through(way, 0) }], options)];
    if (!cover) parts.push(old.animate([{ transform: through(way, 0) }, { transform: through(way, 1) }], options));
    const settle = () => {
      if (!moving.delete(cell)) return;
      old.remove();
      for (const a of parts) a.cancel();
      cell.dataset['t'] = tile;
      cell.dataset['lit'] = '';
    };
    if (cover && !('hot' in cell.dataset)) next.animate([{ color: 'var(--hot)', offset: 0 }, { color: 'var(--ink)' }], { duration: T.cool, easing: 'ease-in' });
    cell.append(next);
    moving.set(cell, settle);
    parts[0]?.finished.then(settle, () => { /* settled early: motion was switched off */ });
  };

  /** One run of the light from the Kernel to the last letter. Patterns flow along the stroke, back again next time.
   *  `all` lights every tile on the way, not just one per letter. */
  const run = (all = false) => {
    if (mark.dataset['state'] !== 'done') return; // still opening
    until = performance.now() + end + 4 * T.tile + T.slide;
    const back = runs++ % 2 === 1;
    dip(square);
    for (const { cells, at } of letters) later(() => {
      if (all) for (const c of cells) later(() => heat(c, T.flash), Number(c.dataset['at']?.[1]) * T.tile * 0.6);
      const core = cells.find((c) => 'core' in c.dataset);
      if (core) { heat(core); if ('hot' in core.dataset) dip(core.firstElementChild); }
      const flow = cells.filter(pattern).sort((a, b) => Number(a.dataset['step']) - Number(b.dataset['step']));
      if (back) flow.reverse();
      flow.forEach((c, k) => later(() => slide(c, nextTile(c.dataset['t'] ?? ''), back ? BACK[natural(c)] : natural(c)), k * T.tile));
    }, at);
  };
  const rest = () => later(() => {
    if (seen && !over && !document.hidden && performance.now() > until) run();
    rest();
  }, T.rest);

  /** Between the runs, one tile at a time changes its pattern, anywhere in the name. */
  const loose = letters.flatMap((l) => l.cells).filter(pattern);
  const stirring = () => later(() => {
    const cell = loose[Math.floor(Math.random() * loose.length)];
    if (cell && seen && !over && !document.hidden) { heat(cell); slide(cell, nextTile(cell.dataset['t'] ?? ''), natural(cell)); }
    stirring();
  }, T.stir * (1 + Math.random()));

  /** First visit: the S opens by itself while the light fills the unlit letters, then the runs begin. */
  const light = () => {
    for (const { cells, at, kernel } of letters) {
      if (kernel) continue;
      for (const c of cells) {
        const [r = 0, col = 0] = [...(c.dataset['at'] ?? '')].map(Number);
        later(() => slide(c, c.dataset['t'] ?? '', natural(c), true), T.lead + at - T.letter + (col + Math.abs(r - 1)) * T.tile);
      }
    }
    later(() => { art.dataset['state'] = 'done'; stirring(); }, T.lead + end + 4 * T.tile + T.slide + T.cool);
    rest();
  };

  /** The answer to the visitor: the whole name lights up, letter by letter, one run on top of the usual ones. When the
   *  light has left the last letter, `then` is called. */
  const answer = (then?: () => void) => {
    const wait = ready() ? until - performance.now() : 300;
    if (wait > 0) { later(() => answer(then), wait); return; }
    run(true);
    if (then) later(then, end + 2 * T.tile);
  };

  const ready = () => art.dataset['state'] === 'done' && mark.dataset['state'] === 'done';
  /** The tile at this point takes its turn, once each time the pointer comes to it. */
  const touch = (x: number, y: number, dx: number, dy: number) => {
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('.na-c') ?? null;
    if (cell === under) return;
    under = cell;
    if (!cell || moving.has(cell)) return;
    const tile = cell.dataset['t'] ?? '';
    heat(cell);
    slide(cell, nextTile(tile), pushed(tile, natural(cell), dx, dy));
  };
  art.addEventListener('pointerenter', (e) => { over = true; hand = { x: e.clientX, y: e.clientY }; }, { signal });
  art.addEventListener('pointerleave', () => { over = false; under = null; hand = null; }, { signal });
  art.addEventListener('pointerdown', (e) => { if (ready()) { under = null; touch(e.clientX, e.clientY, 0, 0); } }, { signal });
  art.addEventListener('pointermove', (e) => {
    const from = hand ?? { x: e.clientX, y: e.clientY };
    hand = { x: e.clientX, y: e.clientY };
    if (!ready()) return;
    // A quick hand jumps over tiles between two events, so walk the line in steps shorter than a tile.
    const dx = hand.x - from.x, dy = hand.y - from.y;
    const steps = Math.min(40, Math.max(1, Math.ceil(Math.hypot(dx, dy) / (square.offsetWidth * 0.6))));
    for (let i = 1; i <= steps; i++) touch(from.x + (dx * i) / steps, from.y + (dy * i) / steps, dx, dy);
  }, { signal, passive: true });
  // The hot square of the S sends the light on request.
  for (const type of ['pointerenter', 'pointerdown'] as const) {
    square.addEventListener(type, () => { if (ready() && !moving.size) run(); }, { signal });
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
  return { light, answer };
}
