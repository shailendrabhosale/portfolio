import { Arena, type ArenaEvent } from './arena-model';
import { age, draw, react, unproject, view, type Look, type Rgb, type Scene, type View } from './arena-draw';
import { parseHex } from './hex';
import { onModeChange } from './mode';

/** Runs the arena on its canvas. `live: false` paints one still moment from the middle of a run. */
export function arena(host: HTMLElement, live: boolean, signal: AbortSignal, delay = 0): void {
  const canvas = host.querySelector('canvas');
  const hit = host.querySelector('button');
  const g = canvas?.getContext('2d');
  if (!canvas || !hit || !g) return;
  const count = (name: string) => host.querySelector(`[data-count="${name}"]`);
  const counts = { stored: count('stored'), rerouted: count('rerouted'), resent: count('resent'), lost: count('lost') };
  let v: View | undefined;
  let look: Look;
  let scene: Scene | undefined;
  let raf = 0;
  let last = 0;
  let seen = true;

  const paint = () => { if (v && scene) draw(g, v, look, scene); };
  const colors = () => {
    const css = getComputedStyle(document.documentElement);
    const read = (name: string) => parseHex(css.getPropertyValue(name)).map((c) => Math.round(c * 255)) as unknown as Rgb;
    const out = read('--hot'), ok = read('--ok');
    look = { floor: read('--bg'), line: read('--line'), ink: read('--ink'), out, back: ok.join() === out.join() ? read('--spark') : ok };
    paint();
  };
  const play = (events: readonly ArenaEvent[]) => {
    if (!scene || !events.length) return;
    react(scene, look, events);
    const { arena: a } = scene;
    for (const [name, n] of [['stored', a.stored.size], ['rerouted', a.rerouted], ['resent', a.resent], ['lost', a.lost]] as const) {
      const el = counts[name], text = String(n).padStart(3, '0');
      if (el && el.textContent !== text) el.textContent = text;
    }
  };
  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (scene) { play(scene.arena.step(dt)); age(scene, dt); paint(); }
    wake();
  };
  const wake = () => {
    if (!live || raf || !scene || !seen || document.hidden || signal.aborted) return;
    raf = requestAnimationFrame((now) => { if (now - last > 200) last = now; frame(now); });
  };

  /** The free space decides the size of the board. A board of another size starts over. */
  const measure = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || h < 60) { scene = undefined; return; }
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    v = view(w, h, w > 576 ? w / 33.4 : w / 17.4); // the name's own tile, see name-art.css
    if (scene?.arena.cols !== v.cols || scene.arena.rows !== v.rows) {
      let seed = 11; // the still picture is the same for everybody
      const still = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      scene = { arena: new Arena(v.cols, v.rows, live ? Math.random : still, live ? delay : 0), sparks: [], rings: [] };
      if (!live) for (let i = 0; i < 240; i++) scene.arena.step(1 / 60);
    }
    paint();
    wake();
  };

  colors();
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(canvas);
  onModeChange(colors, signal);
  signal.addEventListener('abort', () => { cancelAnimationFrame(raf); ro.disconnect(); hit.hidden = true; delete host.dataset['on']; }, { once: true });
  if (!live) return;

  hit.addEventListener('click', (e) => {
    if (!scene || !v) return;
    const { arena: a } = scene;
    if (!e.detail) { // from the keyboard: right in front of a message on its way
      const r = a.runners.find((q) => q.state === 'run');
      if (r) play(a.ahead(r, 3));
      return;
    }
    const box = canvas.getBoundingClientRect();
    const p = unproject(v, e.clientX - box.left, e.clientY - box.top);
    const u = Math.round(p.u), z = Math.min(v.rows, Math.max(0, Math.round(p.z)));
    const events = a.drop(u, z);
    play(events);
    if (!events.length) scene.rings.push({ u, z, age: 0, color: look.line, reach: 1.2 });
  }, { signal });
  document.addEventListener('visibilitychange', wake, { signal });
  const io = new IntersectionObserver((entries) => { seen = entries.at(-1)?.isIntersecting ?? true; wake(); });
  io.observe(host);
  signal.addEventListener('abort', () => io.disconnect(), { once: true });
  host.dataset['on'] = '';
  hit.hidden = false;
}
