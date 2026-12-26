import { path as tilePath } from '../logo/shapes';
import type { Arena, ArenaEvent, Point, Runner } from './arena-model';

/** Paints the messages on a 2D canvas over the page's dots, seen from straight above: walls of light with a little
 *  height, blocks that are tiles of the logo, and the grid itself, which only shows where light falls on it. */
export type Rgb = readonly [number, number, number];
export interface Look { floor: Rgb; line: Rgb; ink: Rgb; out: Rgb; back: Rgb }
export interface Spark { x: number; y: number; vx: number; vy: number; age: number; color: Rgb }
export interface Ring extends Point { age: number; color: Rgb; reach: number }
export interface Scene { arena: Arena; sparks: Spark[]; rings: Ring[] }
/** Where dot (0, 0) is on the canvas, and how far apart the dots are. `fade`: the picture runs out over this much at
 *  the bottom, because the page goes on below it. */
export interface Board { w: number; h: number; cell: number; x0: number; y0: number; fade?: number }

const RING = 0.8; // seconds
const SPARK = 0.8;
const TILES = ['lines', 'dots', 'solid'] as const;
const SHAPES = ['sq', 'tl', 'br', 'up', 'tr', 'bl'] as const;

const css = (c: Rgb, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a.toFixed(3)})`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as unknown as Rgb;
const settle = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** The height of a wall, in cells. It stands up from its row of dots, so what is above a message needs this much more room. */
export const TALL = 0.42;
/** A block, in cells, and its front, in heights of a wall. */
const BLOCK = 1.06, FRONT = 0.35;
/** How far a block reaches from its dot, in cells: to the sides, up and down. */
export const REACH = { side: BLOCK / 2, up: (BLOCK + TALL) / 2, down: (BLOCK - TALL) / 2 + TALL * FRONT };

/** The dot nearest to a place on the canvas. */
export const nearest = (b: Board, x: number, y: number): Point => ({ u: Math.round((x - b.x0) / b.cell), z: Math.round((y - b.y0) / b.cell) });

const cut = new Map<string, Path2D>();
const tile = (u: number, z: number): Path2D => {
  const id = `${SHAPES[(u * 7 + z * 3) % 6]!}-${TILES[(u + z * 5) % 3]!}`;
  let p = cut.get(id);
  if (!p) {
    const [shape, fill] = id.split('-') as [(typeof SHAPES)[number], (typeof TILES)[number]];
    cut.set(id, (p = new Path2D(tilePath(shape, fill))));
  }
  return p;
};

export function draw(g: CanvasRenderingContext2D, b: Board, look: Look, { arena, sparks, rings }: Scene): void {
  const { cell } = b;
  // Lines are whole pixels wide and start on one: between two they would be twice as wide at half the light.
  const k = g.getTransform().a;
  const whole = (v: number) => Math.round(v * k) / k, wide = (w: number) => Math.max(1, Math.round(w * k)) / k;
  const on = (v: number, w: number) => whole(v - w / 2) + w / 2;
  const tall = whole(cell * TALL), thin = wide(1), t = wide(2);
  const x = (u: number) => b.x0 + u * cell, y = (z: number) => b.y0 + z * cell;
  g.clearRect(0, 0, b.w, b.h);

  /** Grid lines that fade with the distance from a light. */
  const lit = (cx: number, cy: number, reach: number, color: Rgb, a: number) => {
    const fade = g.createRadialGradient(cx, cy, 0, cx, cy, reach);
    fade.addColorStop(0, css(color, a));
    fade.addColorStop(1, css(color, 0));
    g.beginPath();
    for (let u = Math.ceil((cx - reach - b.x0) / cell); x(u) < cx + reach; u++) { const at = on(x(u), thin); g.moveTo(at, cy - reach); g.lineTo(at, cy + reach); }
    for (let z = Math.ceil((cy - reach - b.y0) / cell); y(z) < cy + reach; z++) { const at = on(y(z), thin); g.moveTo(cx - reach, at); g.lineTo(cx + reach, at); }
    g.strokeStyle = fade;
    g.lineWidth = thin;
    g.stroke();
  };
  const heads = arena.runners.filter((r) => r.state === 'run').map((r) => ({ r, at: arena.head(r), color: r.dir === 1 ? look.out : look.back }));
  for (const { at, color } of heads) lit(x(at.u), y(at.z), cell * 5.5, color, 0.5);
  for (const r of rings) {
    const p = r.age / RING;
    lit(x(r.u), y(r.z), cell * r.reach * (0.4 + 0.6 * settle(p)), r.color, 0.7 * (1 - p));
    const d = cell * r.reach * settle(p);
    g.strokeStyle = css(r.color, 0.8 * (1 - p) ** 2);
    g.lineWidth = 1.5;
    g.strokeRect(x(r.u) - d / 2, y(r.z) - d / 2, d, d);
  }

  for (const r of arena.runners) wall(r);

  for (const k of arena.blocks) {
    const up = settle(k.age / 0.3) * settle((k.life - k.age) / 0.3), size = wide(cell * BLOCK * up), front = whole(tall * FRONT * up);
    g.save();
    g.translate(whole(x(k.u) - size / 2), whole(y(k.z) - size / 2 - tall * 0.5 * up));
    g.fillStyle = css(look.floor);
    g.fillRect(-2, -2, size + 4, size + 4 + front);
    g.fillStyle = css(mix(look.floor, look.ink, 0.32)); // its front, in shade
    g.fillRect(size * 0.03, size, size * 0.94, front);
    g.scale(size / 100, size / 100);
    g.fillStyle = css(look.ink);
    g.fill(tile(k.u, k.z));
    g.restore();
  }

  // The message: the logo's square.
  for (const { at, color } of heads) {
    const s = wide(cell * 0.62), cx = on(x(at.u), s), cy = on(y(at.z) - tall / 2, s), reach = cell * 2.6;
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, reach);
    glow.addColorStop(0, css(color, 0.5));
    glow.addColorStop(0.35, css(color, 0.15));
    glow.addColorStop(1, css(color, 0));
    g.fillStyle = glow;
    g.fillRect(cx - reach, cy - reach, 2 * reach, 2 * reach);
    g.fillStyle = css(mix(color, look.floor, 0.35));
    g.fillRect(cx - s / 2, cy + s / 2, s, whole(tall * 0.7) - thin);
    g.fillStyle = css(mix(color, look.ink, 0.35));
    g.fillRect(cx - s / 2, cy - s / 2, s, s);
  }
  for (const s of sparks) {
    const size = cell * 0.2 * (1 - s.age / SPARK) + 1;
    g.fillStyle = css(s.color, 1 - s.age / SPARK);
    g.fillRect(b.x0 + s.x * cell - size / 2, b.y0 + s.y * cell - size / 2, size, size);
  }

  if (b.fade) {
    const out = g.createLinearGradient(0, b.h - b.fade, 0, b.h);
    out.addColorStop(0, 'rgb(0 0 0 / 0)');
    out.addColorStop(1, 'rgb(0 0 0 / 1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = out;
    g.fillRect(0, b.h - b.fade, b.w, b.fade);
    g.globalCompositeOperation = 'source-over';
  }

  function wall(r: Runner): void {
    const color = r.dir === 1 ? look.out : look.back;
    const last = Math.min(r.at, r.path.length - 1);
    const fade = r.state === 'dead' ? 1 - r.tail / Math.max(1, r.path.length) : 1;
    // Straight stretches, from the tail to the head; the first and the last one reach past the edge of the screen.
    const stops: Point[] = [];
    const place = (s: number): Point => {
      const i = Math.min(Math.floor(s), r.path.length - 1), a = r.path[i], n = r.path[i + 1] ?? a;
      return a && n ? { u: a.u + (n.u - a.u) * (s - i), z: a.z + (n.z - a.z) * (s - i) } : { u: 0, z: 0 };
    };
    if (last <= r.tail || !r.path.length) return;
    stops.push(place(r.tail));
    for (let i = Math.floor(r.tail) + 1; i < last; i++) {
      const p = r.path[i - 1]!, q = r.path[i]!, n = r.path[i + 1];
      if (n && (n.u - q.u !== q.u - p.u || n.z - q.z !== q.z - p.z)) stops.push(q);
    }
    stops.push(place(last));
    if (r.tail === 0) stops.unshift({ u: stops[0]!.u - r.dir * 2, z: stops[0]!.z });
    if (r.state === 'done') stops.push({ u: stops.at(-1)!.u + r.dir * 2, z: stops.at(-1)!.z });
    const ridge = (z: number) => on(y(z) - tall, t);
    const top = () => { g.beginPath(); stops.forEach((p, i) => (i ? g.lineTo(on(x(p.u), t), ridge(p.z)) : g.moveTo(on(x(p.u), t), ridge(p.z)))); };
    // The sheet of light under the edge. Both stay dim: the head of a message is the bright part.
    const going = r.tail > 0;
    const sheet = (a: number) => {
      let skip = going ? 1.5 : 0; // while it goes, the sheet starts later than the line
      for (let i = 1; i < stops.length; i++) {
        let p = stops[i - 1]!;
        const q = stops[i]!, long = Math.abs(p.u - q.u) + Math.abs(p.z - q.z), part = Math.min(1, skip / Math.max(long, 0.001));
        skip -= part * long;
        p = { u: p.u + (q.u - p.u) * part, z: p.z + (q.z - p.z) * part };
        if (Math.abs(p.u - q.u) < 0.001) continue;
        const edge = ridge(p.z), left = whole(Math.min(x(p.u), x(q.u))), face = g.createLinearGradient(0, edge, 0, edge + tall);
        face.addColorStop(0, css(color, 0.28 * a));
        face.addColorStop(1, css(color, 0.06 * a));
        g.fillStyle = face;
        g.fillRect(left, edge, whole(Math.max(x(p.u), x(q.u))) - left, tall);
      }
    };
    sheet(fade);
    g.lineJoin = 'miter';
    g.lineCap = 'butt';
    g.strokeStyle = css(color);
    if (going) { // the end that is drawn in fades out, like the light at the head
      const cx = x(stops[0]!.u), cy = y(stops[0]!.z) - tall, run = g.createRadialGradient(cx, cy, 0, cx, cy, 3 * cell);
      run.addColorStop(0, css(color, 0));
      run.addColorStop(1, css(color));
      g.strokeStyle = run;
    }
    top(); // one path and one light for all strokes: phones draw this at every picture
    for (const [w, a] of [[5 * t, 0.05], [3 * t, 0.1], [t, 0.45]] as const) {
      g.globalAlpha = a * fade;
      g.lineWidth = w;
      g.stroke();
    }
    g.globalAlpha = 1;
    if (r.state !== 'run') return;
    // White-hot right behind the head
    const h = stops.at(-1)!;
    const hot = g.createRadialGradient(x(h.u), y(h.z), 0, x(h.u), y(h.z), cell * 7);
    hot.addColorStop(0, css(mix(color, look.ink, 0.75), 0.95));
    hot.addColorStop(1, css(mix(color, look.ink, 0.75), 0));
    g.strokeStyle = hot;
    g.lineWidth = t;
    g.stroke();
  }
}

/** What an event looks like. */
export function react(scene: Scene, look: Look, events: readonly ArenaEvent[], random: () => number = Math.random): void {
  for (const e of events) {
    const color = e.type === 'block' ? look.ink : e.dir === 1 ? look.out : look.back;
    scene.rings.push({ u: e.u, z: e.z, age: 0, color, reach: e.type === 'block' ? 3 : 7 });
    if (e.type !== 'crash') continue;
    for (let i = 0; i < 34; i++) scene.sparks.push({ x: e.u, y: e.z - 0.2, vx: (random() - 0.35) * 14 * e.dir, vy: (random() - 0.5) * 12, age: 0, color: i % 4 ? color : look.ink });
  }
}
export function age(scene: Scene, dt: number): void {
  for (const r of scene.rings) r.age += dt;
  scene.rings = scene.rings.filter((r) => r.age < RING);
  const drag = Math.exp(-dt * 3.2);
  for (const s of scene.sparks) {
    s.age += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= drag;
    s.vy *= drag;
  }
  scene.sparks = scene.sparks.filter((s) => s.age < SPARK);
}
