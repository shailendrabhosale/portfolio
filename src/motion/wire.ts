import { Wire, type WireEvent } from './wire-model';
import { nextTile } from './headline';
import { pulseFrom } from './pulse';

const COOL = 900;
const FALL = 420;
const EASE = 'cubic-bezier(0.45, 0, 0.12, 1)';

interface Lane { el: HTMLElement; box: HTMLElement; all: SVGElement[]; tiles: SVGElement[]; model: Wire; size: number; fate: number }

/** Plays the line between the text and the name. It breaks by itself now and then; visitors can break it too. */
export function wire(root: ParentNode, signal: AbortSignal, delay: number): void {
  const host = root.querySelector<HTMLElement>('[data-wire]');
  const hit = host?.querySelector('button');
  const count = host?.querySelector('[data-wire-count]');
  if (!host || !hit || !count) return;
  const lanes: Lane[] = [...host.querySelectorAll<HTMLElement>('.wire-lane')].map((el) => ({
    el, box: el.querySelector<HTMLElement>('.wire-box')!, all: [...el.querySelectorAll<SVGElement>('.wire-t')], tiles: [], model: new Wire(0), size: 0, fate: 0,
  }));
  const falls = new Map<SVGElement, Animation>();
  let raf = 0;
  let last = 0;
  let seen = true;

  const stats = () => {
    const sum = (k: 'delivered' | 'resent' | 'lost') => lanes.reduce((n, l) => n + l.model[k], 0);
    count.textContent = `${sum('delivered')} delivered · ${sum('resent')} resent · ${sum('lost')} lost`;
  };

  const play = (lane: Lane, events: WireEvent[]): void => {
    const { model, box, tiles } = lane;
    for (const e of events) {
      const tile = 'tile' in e ? tiles[e.tile] : undefined;
      if (e.type === 'send') {
        // Every second message meets a failure: a gap ahead of it, or, one time in three, the tile under it.
        const under = Math.random() < 1 / 3;
        const at = Math.floor(model.size * (0.3 + 0.5 * Math.random()));
        lane.fate = model.sent % 2 ? 0 : under ? -at : at;
      } else if (e.type === 'pass' && tile) {
        // The message covers the tile at this moment, so the pattern can change unseen.
        const use = tile.firstElementChild;
        use?.setAttribute('href', `#t-${nextTile((use.getAttribute('href') ?? '').slice(3))}`);
        tile.animate([{ color: 'var(--hot)', offset: 0 }], { duration: COOL, easing: 'ease-out' });
        const hole = Math.abs(lane.fate);
        if (hole && e.tile === (lane.fate < 0 ? hole : hole - 5)) { lane.fate = 0; play(lane, model.break(hole)); }
      } else if (e.type === 'break' && tile) {
        falls.set(tile, tile.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(130%) rotate(24deg)', opacity: 0 }], { duration: FALL, easing: 'ease-in', fill: 'forwards' }));
        pulseFrom(tile, 0.45);
      } else if (e.type === 'mend' && tile) {
        falls.get(tile)?.cancel();
        falls.delete(tile);
        tile.animate([{ transform: 'translateY(-130%)', opacity: 0, color: 'var(--hot)' }, { transform: 'none', opacity: 1, color: 'var(--hot)', offset: 0.45 }, {}], { duration: COOL, easing: EASE });
      } else if (e.type === 'drop') {
        box.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 170%', opacity: 0 }], { duration: FALL, easing: 'ease-in' });
        stats();
      } else if (e.type === 'deliver') {
        const end = tiles.at(-1);
        if (end) pulseFrom(end, 0.5);
        stats();
      }
    }
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    for (const lane of lanes) {
      if (!lane.tiles.length) continue;
      play(lane, lane.model.step(dt));
      lane.size += ((lane.model.flying ? 1 : 0) - lane.size) * Math.min(1, dt * 16);
      lane.box.style.transform = `translateX(${(lane.model.x * 100).toFixed(1)}%) scale(${lane.size.toFixed(3)})`;
    }
    wake();
  };
  const wake = () => {
    if (raf || !seen || document.hidden || signal.aborted || !lanes.some((l) => l.tiles.length)) return;
    raf = requestAnimationFrame((now) => { if (now - last > 200) last = now; frame(now); });
  };

  /** The stylesheet decides how many lanes and tiles fit. A changed lane starts over. */
  const measure = () => {
    lanes.forEach((lane, i) => {
      const tiles = lane.all.filter((t) => t.getBoundingClientRect().width > 0);
      if (tiles.length === lane.tiles.length) return;
      for (const t of lane.all) { falls.get(t)?.cancel(); falls.delete(t); }
      lane.tiles = tiles;
      lane.model = new Wire(tiles.length, delay + i * 0.9);
    });
    stats();
    wake();
  };

  hit.addEventListener('click', (e) => {
    const open = lanes.filter((l) => l.tiles.length);
    if (!e.detail) { // from the keyboard: the tile three ahead of the first message on its way
      const lane = open.find((l) => l.model.flying) ?? open[0];
      if (lane) play(lane, lane.model.break(Math.min(lane.model.size - 2, Math.round(lane.model.x) + 3)));
      return;
    }
    const near = (el: Element) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY); };
    const best = open.flatMap((lane) => lane.tiles.map((t, tile) => ({ lane, tile, far: near(t) }))).sort((a, b) => a.far - b.far)[0];
    if (best) play(best.lane, best.lane.model.break(Math.min(best.lane.model.size - 2, Math.max(1, best.tile))));
  }, { signal });
  document.addEventListener('visibilitychange', wake, { signal });
  const io = new IntersectionObserver((entries) => { seen = entries.at(-1)?.isIntersecting ?? true; wake(); });
  io.observe(host);
  const ro = new ResizeObserver(measure);
  ro.observe(host);

  host.dataset['on'] = '';
  hit.hidden = false;
  measure();

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    for (const a of host.getAnimations({ subtree: true })) a.cancel();
    for (const { box } of lanes) box.style.transform = '';
    delete host.dataset['on'];
    hit.hidden = true;
  }, { once: true });
}
