import { Arena, type ArenaEvent, type Runner } from './arena-model';
import { age, draw, nearest, react, REACH, TALL, type Board, type Look, type Rgb, type Scene } from './arena-draw';
import { lattice, sharpness } from './grid-sim';
import { parseHex } from './hex';
import { onModeChange } from './mode';
import { pace, soon } from './pace';

/** What the messages have to go around, and how much room it wants. */
const SOLID = '.eyebrow, .tagline, .btn, .facts, .na-l, .na .kernel, .hud, .motion-here';
const ROOM = 7;
const SHOW = 8; // seconds until the page drops a block itself, once, for a visitor who hasn't
const NEAR = [5, 6, 4, 7, 3]; // so many dots in front of a message a block may land
const SOON = 0.3; // seconds a block waits for a dot with room around it; then a snug one will do
const ANSWER = 6; // seconds: usually a message is past the block after one, but it can be hit and start again

/** Runs the messages across the first screen. `live: false` paints one still moment. */
export function arena(host: HTMLElement, live: boolean, signal: AbortSignal, delay = 0, answer: () => void = () => {}): void {
  const canvas = host.querySelector<HTMLCanvasElement>('[data-arena]');
  const hud = host.querySelector<HTMLElement>('.hud');
  const g = canvas?.getContext('2d');
  if (!canvas || !hud || !g) return;
  const counts = (['stored', 'rerouted', 'resent', 'lost'] as const).map((name) => [name, hud.querySelector(`[data-count="${name}"]`)] as const);
  let board: Board;
  let look: Look;
  let scene: Scene | undefined;
  let layout = '';
  const touch = matchMedia('(pointer: coarse)').matches; // a phone or a tablet, on battery
  let raf = 0;
  let nap: ReturnType<typeof setTimeout> | undefined;
  let last = 0; // when the last picture was drawn; 0 after a pause
  let light = false; // fewer pixels on a slow machine
  let seen = true;
  let wanted = false; // a block to drop in front of the next message that has room for one
  let waited = 0; // seconds that block has waited
  let alone = SHOW + delay;
  let owed = Infinity; // seconds until the visitor gets the answer in any case

  const paint = () => { if (scene) draw(g, board, look, scene); };
  const colors = () => {
    const css = getComputedStyle(document.documentElement);
    const read = (name: string) => parseHex(css.getPropertyValue(name)).map((c) => Math.round(c * 255)) as unknown as Rgb;
    const out = read('--hot'), ok = read('--ok');
    look = { floor: read('--bg'), line: read('--line'), ink: read('--ink'), out, back: ok.join() === out.join() ? read('--spark') : ok };
    paint();
  };
  const play = (events: readonly ArenaEvent[]) => {
    if (!scene) return;
    const { arena: a } = scene;
    react(scene, look, events);
    if (owed < Infinity && (owed < 0 || events.some((e) => e.type === 'past'))) { owed = Infinity; answer(); }
    for (const [name, el] of counts) {
      const text = String(name === 'stored' ? a.stored.size : a[name]).padStart(3, '0');
      if (el && el.textContent !== text) el.textContent = text;
    }
  };
  /** In front of the message that arrives first, so the answer comes soon. */
  const block = () => {
    if (!scene) return;
    const { arena: a } = scene, left = (r: Runner) => r.path.length - r.at;
    let events: ArenaEvent[] = [];
    if (!wanted) waited = 0;
    for (const r of a.runners.filter((q) => q.state === 'run' && left(q) > 8).sort((p, q) => q.dir - p.dir || left(p) - left(q)))
      for (const n of NEAR) if (!events.length) events = a.ahead(r, n, true, waited > SOON);
    if (!events.length && !wanted) a.hurry();
    wanted = !events.length;
    if (!wanted) owed = ANSWER;
    play(events);
  };
  const frame = (now: number) => {
    // Small steps, so messages keep their speed when pictures come slowly.
    let time = last ? Math.min(1, (now - last) / 1000) : 0.016;
    last = now;
    if (scene) {
      for (; time > 0; time -= 0.05) { const dt = Math.min(0.05, time); play(scene.arena.step(dt)); age(scene, dt); alone -= dt; owed -= dt; waited += dt; }
      if (alone < 0) { alone = Infinity; wanted = true; waited = 0; }
      if (wanted) block();
      paint();
    }
    raf = 0;
    wake();
  };
  const wake = () => {
    if (!live || raf || !scene || signal.aborted) return;
    if (!seen || document.hidden) { last = 0; return; }
    raf = requestAnimationFrame((now) => {
      if (touch && soon(last, now)) { raf = 0; wake(); return; }
      const wait = last ? pace(now - last) : 0;
      if (!wait) { frame(now); return; }
      if (!light) { light = true; size(); }
      nap = setTimeout(() => { raf = requestAnimationFrame(frame); }, wait);
    });
  };

  const size = () => {
    const { w, h } = board, ratio = Math.min(sharpness(), Math.sqrt((light ? 1.3e6 : 5e6) / (w * h)));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  /** Reads the page: where the dots are and what stands on them. A changed page starts over. */
  const measure = () => {
    const home = host.getBoundingClientRect();
    const w = home.width, h = canvas.clientHeight;
    if (!w || !h) return;
    // The same dots as the backdrop, which fills the screen while this scrolls: they match at the top of the page.
    const dots = lattice(w, document.querySelector('.backdrop')?.clientHeight || innerHeight, sharpness());
    const top = home.top + scrollY;
    const fade = Math.min(3 * dots.cell, 67); // the 4.2rem below the section or the screen: no messages there
    const first = Math.ceil((top + 9 - dots.y0) / dots.cell);
    const rows = Math.floor((top + h - fade - 6 - dots.y0) / dots.cell) - first;
    if (rows < 3) return;
    board = { w, h, cell: dots.cell, x0: dots.x0, y0: dots.y0 + first * dots.cell - top, fade };
    const boxes = [...host.querySelectorAll(SOLID)].map((el) => el.getBoundingClientRect()).filter((b) => b.width)
      .map((b) => [b.left - home.left - ROOM, b.right - home.left + ROOM, b.top - home.top - ROOM, b.bottom - home.top + ROOM + dots.cell * TALL] as const);
    const now = [w, h, 100 * sharpness(), ...boxes.flat()].map(Math.round).join();
    if (now === layout) return;
    layout = now;
    size();
    const solid = (u: number, z: number, side = 0, up = 0, down = 0) => {
      const x = board.x0 + u * board.cell, y = board.y0 + z * board.cell;
      return boxes.some(([l, r, t, b]) => x > l - side && x < r + side && y > t - down && y < b + up);
    };
    // A block keeps 3 pixels away from the text. Below a text the room for walls is already in the box.
    const more = (reach: number, has = 0) => Math.max(0, reach * dots.cell + 3 - ROOM - has);
    const tight = (u: number, z: number) => solid(u, z, more(REACH.side), more(REACH.up, dots.cell * TALL), more(REACH.down));
    let seed = 11; // the still picture is the same for everybody
    const still = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    scene = { arena: new Arena(dots.cols - 1, rows, (u, z) => solid(u, z), live ? Math.random : still, live ? delay : 0, tight), sparks: [], rings: [] };
    if (!live) for (let i = 0; i < 300; i++) scene.arena.step(1 / 60);
    paint();
    wake();
  };

  colors();
  if (live) hud.hidden = false; // before measuring: messages go around it too
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(host);
  void document.fonts?.ready.then(() => { if (!signal.aborted) measure(); });
  onModeChange(() => { colors(); measure(); }, signal); // terminal mode sets the text in another font
  signal.addEventListener('abort', () => { cancelAnimationFrame(raf); clearTimeout(nap); ro.disconnect(); hud.hidden = true; g.clearRect(0, 0, canvas.width, canvas.height); }, { once: true });
  if (!live) return;

  host.addEventListener('click', (e) => {
    if (!scene || !(e.target instanceof Element)) return;
    const { arena: a } = scene;
    if (e.target.closest('[data-drop]')) { alone = Infinity; block(); return; }
    if (e.target.closest('a, button, .na-c, .kernel') || String(getSelection())) return;
    const home = canvas.getBoundingClientRect();
    const p = nearest(board, e.clientX - home.left, e.clientY - home.top);
    const events = a.click(p.u, p.z);
    if (events.length) { alone = Infinity; owed = ANSWER; }
    play(events);
  }, { signal });
  document.addEventListener('visibilitychange', wake, { signal });
  const io = new IntersectionObserver((entries) => { seen = entries.at(-1)?.isIntersecting ?? true; wake(); });
  io.observe(host);
  signal.addEventListener('abort', () => io.disconnect(), { once: true });
}
