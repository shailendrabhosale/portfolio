/** The name in tiles. The Kernel's hot square sends a light through the letters: it lights each one and
 *  slides new patterns into its tiles. All times in milliseconds. */
const T = {
  letter: 105,      // from one letter to the next
  tile: 55,         // from one tile to the next inside a letter
  slide: 620,
  cool: 1100,       // hot back to ink
  lead: 660,        // the square has grown and the S has begun to open
  rest: 3800,       // between two runs of the light
  stir: 420,        // between two single tiles that change on their own, plus up to as much again
};
const EASE = 'cubic-bezier(0.45, 0, 0.12, 1)';
const AWAY = 106;   // percent: just past the clipped edge of a tile

/** Lines become dots and dots become lines. Solid tiles stay solid: they hold the letter's shape together. */
export function nextTile(tile: string): string {
  if (tile.endsWith('-lines')) return tile.replace('lines', 'dots');
  return tile.replace('dots', 'lines');
}

/** Lines slide along themselves, so they flow instead of flickering. The rest alternates. */
export function direction(tile: string, turn: number): readonly [number, number] {
  const sign = turn % 2 ? 1 : -1;
  if (tile.startsWith('up')) return [0, sign];
  if (tile.startsWith('sq')) return [sign, 0];
  return turn % 4 < 2 ? [sign, 0] : [0, sign];
}

export function headline(root: ParentNode, signal: AbortSignal): { light: () => void } | null {
  const art = root.querySelector<HTMLElement>('.na');
  const mark = art?.querySelector<HTMLElement>('.kernel');
  if (!art || !mark) return null;
  // The light runs along both lines at once; the second one starts two letters later.
  const letters = [...art.querySelectorAll('.na-row')].flatMap((row, line) =>
    [...row.querySelectorAll('.na-l')].map((l, i) => ({ cells: [...l.querySelectorAll<HTMLElement>('.na-c')], at: (i + 2 * line) * T.letter })));
  const end = Math.max(...letters.map((l) => l.at));
  const moving = new Map<HTMLElement, () => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let turn = 0;
  let seen = true;
  let over = false;
  let under: Element | null = null; // the tile the pointer is on

  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };
  const heat = (cell: HTMLElement) => cell.animate([{ color: 'var(--hot)', offset: 0 }], { duration: T.cool, easing: 'ease-in' });

  /** Slides the next pattern in and the old one out. `cover` leaves the old one lying underneath. */
  const slide = (cell: HTMLElement, tile: string, cover = false) => {
    const old = cell.querySelector<HTMLElement>('.na-x');
    if (!old || moving.has(cell)) return;
    const next = old.cloneNode(true) as HTMLElement;
    next.querySelector('use')?.setAttribute('href', `#t-${tile}`);
    const [x, y] = direction(tile, turn++);
    const options = { duration: T.slide, easing: EASE, fill: 'both' } as const;
    const runs = [next.animate([{ transform: `translate(${-x * AWAY}%, ${-y * AWAY}%)` }, { transform: 'none' }], options)];
    if (!cover) runs.push(old.animate([{ transform: 'none' }, { transform: `translate(${x * AWAY}%, ${y * AWAY}%)` }], options));
    const settle = () => {
      if (!moving.delete(cell)) return;
      old.remove();
      for (const r of runs) r.cancel();
      cell.dataset['t'] = tile;
      cell.dataset['lit'] = '';
    };
    if (cover && !('hot' in cell.dataset)) next.animate([{ color: 'var(--hot)', offset: 0 }, { color: 'var(--ink)' }], { duration: T.cool, easing: 'ease-in' });
    cell.append(next);
    moving.set(cell, settle);
    runs[0]?.finished.then(settle, () => { /* settled early: motion was switched off */ });
  };

  /** One run of the light from the Kernel to the last letter. */
  const run = () => {
    letters.forEach(({ cells, at }) => later(() => {
      const core = cells.find((c) => 'core' in c.dataset);
      if (core) heat(core);
      cells.filter((c) => !c.dataset['t']?.endsWith('solid')).forEach((c, k) => later(() => slide(c, nextTile(c.dataset['t'] ?? '')), k * T.tile));
    }, at));
  };
  const rest = () => later(() => {
    if (seen && !over && !document.hidden) run();
    rest();
  }, T.rest);

  /** Between the runs, one tile at a time changes its pattern, anywhere in the name. */
  const loose = letters.flatMap((l) => l.cells).filter((c) => !c.dataset['t']?.endsWith('solid'));
  const stirring = () => later(() => {
    const cell = loose[Math.floor(Math.random() * loose.length)];
    if (cell && seen && !over && !document.hidden) { heat(cell); slide(cell, nextTile(cell.dataset['t'] ?? '')); }
    stirring();
  }, T.stir * (1 + Math.random()));

  /** First visit: the light fills the unlit letters, then the runs begin. */
  const light = () => {
    letters.forEach(({ cells, at }) => {
      for (const c of cells) {
        const [r = 0, col = 0] = [...(c.dataset['at'] ?? '')].map(Number);
        later(() => slide(c, c.dataset['t'] ?? '', true), T.lead + at + (col + Math.abs(r - 1)) * T.tile);
      }
    });
    later(() => { art.dataset['state'] = 'done'; stirring(); }, T.lead + end + 4 * T.tile + T.slide + T.cool);
    rest();
  };

  const touch = (e: PointerEvent) => {
    if (art.dataset['state'] !== 'done' || !(e.target instanceof Element)) return;
    const cell = e.target.closest<HTMLElement>('.na-c');
    // A tile that slides in under a resting pointer counts as a new touch for the browser, not for us.
    if (!cell || (cell === under && e.type === 'pointerover')) return;
    under = cell;
    if (!moving.has(cell)) heat(cell);
    slide(cell, nextTile(cell.dataset['t'] ?? ''));
  };
  art.addEventListener('pointerover', touch, { signal });
  art.addEventListener('pointerdown', touch, { signal });
  art.addEventListener('pointerenter', () => { over = true; }, { signal });
  art.addEventListener('pointerleave', () => { over = false; under = null; }, { signal });
  mark.addEventListener('pointerenter', () => { if (art.dataset['state'] === 'done' && !moving.size) run(); }, { signal });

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
  else { rest(); stirring(); }
  return { light };
}
