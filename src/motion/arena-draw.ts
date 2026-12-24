import type { Arena, ArenaEvent, Point, Runner } from './arena-model';

/** Paints the arena on a 2D canvas: a floor seen in perspective, walls of light with their reflection,
 *  blocks with the logo's stripes. The near edge is the name's own grid. Everything here is plain math on a context. */
export type Rgb = readonly [number, number, number];
export interface Look { floor: Rgb; line: Rgb; ink: Rgb; out: Rgb; back: Rgb }
export interface Spark { u: number; z: number; h: number; vu: number; vz: number; vh: number; age: number; color: Rgb }
export interface Ring extends Point { age: number; color: Rgb; reach: number }
export interface Scene { arena: Arena; sparks: Spark[]; rings: Ring[] }

const FAR = 0.5;         // size of the far edge against the near one
const WALL = 0.56;       // heights, in tiles
const BLOCK = 0.72;
export const RING = 0.9; // seconds
export const SPARK = 0.95;

export interface View { w: number; h: number; tile: number; cols: number; rows: number; horizon: number; k: number }

/** `letter` is one tile of the name in pixels; the floor takes the same rhythm and ends flush with the name. */
export function view(w: number, h: number, letter: number): View {
  const cols = Math.max(8, Math.floor(w / letter + 0.05));
  const tile = w / cols;
  const top = tile * (WALL + 0.35) * FAR + 5; // room for a runner on the last row
  const horizon = (top - h * FAR) / (1 - FAR);
  // Rows as deep as they need to be for the cells to look like squares lying down.
  const rows = Math.min(11, Math.max(4, Math.round((h - top) / (tile * 0.62))));
  return { w, h, tile, cols, rows, horizon, k: (1 / FAR - 1) / rows };
}
export const scale = (v: View, z: number): number => 1 / (1 + z * v.k);
export function project(v: View, u: number, z: number, up = 0): readonly [number, number] {
  const s = scale(v, z);
  return [v.w / 2 + (u * v.tile - v.w / 2) * s, v.horizon + (v.h - 2 - v.horizon) * s - up * v.tile * s];
}
/** From a point on the canvas back to the floor. */
export function unproject(v: View, x: number, y: number): Point {
  const s = Math.max(0.05, (y - v.horizon) / (v.h - 2 - v.horizon));
  return { u: ((x - v.w / 2) / s + v.w / 2) / v.tile, z: (1 / s - 1) / v.k };
}

const css = (c: Rgb, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a.toFixed(3)})`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as unknown as Rgb;
const settle = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export function draw(g: CanvasRenderingContext2D, v: View, look: Look, { arena, sparks, rings }: Scene): void {
  const at = (u: number, z: number, up = 0) => project(v, u, z, up);
  const shape = (points: readonly (readonly [number, number])[]) => {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  };
  const face = (points: readonly (readonly [number, number])[], fill: string | CanvasGradient) => { shape(points); g.closePath(); g.fillStyle = fill; g.fill(); };
  const line = (a: readonly [number, number], b: readonly [number, number], color: string, width: number) => { shape([a, b]); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
  const { cols, rows, tile } = v;
  g.clearRect(0, 0, v.w, v.h);
  g.lineCap = 'butt';

  // Floor: covers the dot grid, a little light at the far edge.
  const far = at(0, rows)[1];
  const ground = g.createLinearGradient(0, far, 0, v.h);
  ground.addColorStop(0, css(mix(look.floor, look.out, 0.1), 0.95));
  ground.addColorStop(0.45, css(look.floor, 0.92));
  ground.addColorStop(1, css(look.floor, 0.8));
  face([at(0, 0), at(cols, 0), at(cols, rows), at(0, rows)], ground);
  for (let u = 1; u < cols; u++) line(at(u, 0), at(u, rows), css(look.line, u % 3 ? 0.55 : 1), 1);
  for (let z = 1; z < rows; z++) line(at(0, z), at(cols, z), css(look.line, 0.75), 1);

  g.save();
  shape([at(0, 0), at(cols, 0), at(cols, rows), at(0, rows)]);
  g.clip();
  for (const r of rings) {
    const t = r.age / RING, d = settle(t) * r.reach;
    shape([at(r.u - d, r.z), at(r.u, r.z - d * 0.8), at(r.u + d, r.z), at(r.u, r.z + d * 0.8)]);
    g.closePath();
    g.strokeStyle = css(r.color, 0.9 * (1 - t) ** 2);
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.restore();

  // Frame: the near edge is the brightest, the far one glows.
  line(at(0, 0), at(0, rows), css(look.ink, 0.35), 1);
  line(at(cols, 0), at(cols, rows), css(look.ink, 0.35), 1);
  line(at(0, 0), at(cols, 0), css(look.ink, 0.5), 1);
  for (const [w, a] of [[7, 0.08], [3, 0.18], [1, 0.9]] as const) {
    const glow = g.createLinearGradient(at(0, rows)[0], 0, at(cols, rows)[0], 0);
    glow.addColorStop(0, css(look.out, a));
    glow.addColorStop(1, css(look.back, a));
    shape([at(0, rows), at(cols, rows)]);
    g.strokeStyle = glow;
    g.lineWidth = w;
    g.stroke();
  }

  // Everything that stands up, far to near.
  const standing: { z: number; paint: () => void }[] = [];
  for (const r of arena.runners) wall(r);
  for (const b of arena.blocks) standing.push({ z: b.z - 0.01, paint: () => block(b.u, b.z, settle(b.age / 0.45) * settle((b.life - b.age) / 0.3)) });
  for (const s of sparks) standing.push({ z: s.z, paint: () => {
    const [x, y] = at(s.u, s.z, s.h), size = Math.max(1.5, tile * 0.13 * scale(v, s.z));
    g.fillStyle = css(s.color, 1 - s.age / SPARK);
    g.fillRect(x - size / 2, y - size / 2, size, size);
  } });
  for (const s of standing.sort((a, b) => b.z - a.z)) s.paint();

  function wall(r: Runner): void {
    const color = r.dir === 1 ? look.out : look.back;
    const last = Math.min(r.at, r.path.length - 1);
    const gone = r.state === 'dead' ? 1 - r.tail / r.path.length : 1;
    for (let i = Math.floor(r.tail); i < last; i++) {
      const a = r.path[i]!, next = r.path[i + 1];
      if (!next) break;
      const part = Math.min(1, last - i), from = Math.max(0, r.tail - i);
      const p = { u: a.u + (next.u - a.u) * from, z: a.z + (next.z - a.z) * from };
      const q = { u: a.u + (next.u - a.u) * part, z: a.z + (next.z - a.z) * part };
      const near = Math.exp(-(last - i) / 7) * (r.state === 'run' ? 1 : 0); // hot behind the head
      const bright = (0.62 + 0.38 * near) * gone;
      standing.push({ z: Math.min(p.z, q.z), paint: () => {
        const a0 = at(p.u, p.z), b0 = at(q.u, q.z), a1 = at(p.u, p.z, WALL), b1 = at(q.u, q.z, WALL);
        const sheet = g.createLinearGradient(0, Math.min(a1[1], b1[1]), 0, Math.max(a0[1], b0[1]));
        sheet.addColorStop(0, css(color, 0.55 * bright));
        sheet.addColorStop(1, css(color, 0.1 * bright));
        face([a0, b0, b1, a1], sheet);
        const mirror = g.createLinearGradient(0, Math.min(a0[1], b0[1]), 0, Math.max(a0[1], b0[1]) + tile * 0.34);
        mirror.addColorStop(0, css(color, 0.2 * bright));
        mirror.addColorStop(1, css(color, 0));
        face([a0, b0, at(q.u, q.z, -0.36), at(p.u, p.z, -0.36)], mirror);
        line(a1, b1, css(color, 0.13 * bright), 8 * scale(v, p.z));
        line(a1, b1, css(color, 0.3 * bright), 4 * scale(v, p.z));
        g.lineCap = 'square'; // opaque, or the joints would show
        line(a1, b1, css(mix(look.floor, mix(color, look.ink, 0.55 * near), bright)), 1.6);
        line(a0, b0, css(color, 0.6 * bright), 1);
        g.lineCap = 'butt';
      } });
    }
    if (r.state !== 'run') return;
    const h = arena.head(r), n = r.path.at(-1)!, b = r.path.at(-2)!;
    const du = Math.sign(n.u - b.u), dz = Math.sign(n.z - b.z);
    standing.push({ z: h.z - 0.02, paint: () => {
      const s = scale(v, h.z), [x, y] = at(h.u, h.z, WALL / 2), reach = tile * 1.7 * s;
      const pool = g.createRadialGradient(x, y, 0, x, y, reach);
      pool.addColorStop(0, css(color, 0.5));
      pool.addColorStop(0.35, css(color, 0.16));
      pool.addColorStop(1, css(color, 0));
      g.fillStyle = pool;
      g.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
      const beam = at(h.u + du * 2.2, h.z + dz), foot = at(h.u, h.z);
      const light = g.createLinearGradient(foot[0], foot[1], beam[0], beam[1]);
      light.addColorStop(0, css(color, 0.8));
      light.addColorStop(1, css(color, 0));
      shape([foot, beam]);
      g.strokeStyle = light;
      g.lineWidth = 1.5;
      g.stroke();
      // The message itself: the logo's square, standing up.
      const w = du ? 0.3 : 0.13;
      face([at(h.u - w, h.z), at(h.u + w, h.z), at(h.u + w, h.z, WALL + 0.06), at(h.u - w, h.z, WALL + 0.06)], css(mix(color, look.ink, 0.25)));
      face([at(h.u - w, h.z, WALL + 0.06), at(h.u + w, h.z, WALL + 0.06), at(h.u + w, h.z + 0.34, WALL + 0.06), at(h.u - w, h.z + 0.34, WALL + 0.06)], css(mix(color, look.ink, 0.7)));
    } });
  }

  function block(u: number, z: number, up: number): void {
    const r = 0.36, zn = Math.max(0, z - 0.34), zf = z + 0.34, h = BLOCK * up;
    const side = (u * tile < v.w / 2 ? 1 : -1) * r; // the side turned to the middle is the one we see
    face([at(u - r, zn, 0), at(u + r, zn, 0), at(u + r, zn, -0.3), at(u - r, zn, -0.3)], css(look.ink, 0.06));
    face([at(u + side, zn), at(u + side, zf), at(u + side, zf, h), at(u + side, zn, h)], css(mix(look.floor, look.ink, 0.3)));
    face([at(u - r, zn), at(u + r, zn), at(u + r, zn, h), at(u - r, zn, h)], css(look.floor));
    for (let i = 0; i < 4; i++) face([at(u - r, zn, (h * (i + 0.12)) / 4), at(u + r, zn, (h * (i + 0.12)) / 4), at(u + r, zn, (h * (i + 0.66)) / 4), at(u - r, zn, (h * (i + 0.66)) / 4)], css(look.ink, 0.85));
    face([at(u - r, zn, h), at(u + r, zn, h), at(u + r, zf, h), at(u - r, zf, h)], css(look.ink));
  }
}

/** What an event looks like. */
export function react(scene: Scene, look: Look, events: readonly ArenaEvent[], random: () => number = Math.random): void {
  for (const e of events) {
    const color = e.type === 'block' ? look.ink : e.dir === 1 ? look.out : look.back;
    scene.rings.push({ u: e.u, z: e.z, age: 0, color, reach: e.type === 'block' ? 1.6 : 3.4 });
    if (e.type !== 'crash') continue;
    for (let i = 0; i < 30; i++) scene.sparks.push({ u: e.u, z: e.z, h: random() * WALL, vu: (random() - 0.35) * 7 * e.dir, vz: (random() - 0.5) * 4, vh: 1 + random() * 3, age: 0, color: i % 4 ? color : look.ink });
  }
}
export function age(scene: Scene, dt: number): void {
  for (const r of scene.rings) r.age += dt;
  scene.rings = scene.rings.filter((r) => r.age < RING);
  for (const s of scene.sparks) {
    s.age += dt;
    s.vh -= 9 * dt;
    s.u += s.vu * dt;
    s.z += s.vz * dt;
    s.h += s.vh * dt;
    if (s.h < 0) { s.h = 0; s.vh *= -0.4; s.vu *= 0.6; }
  }
  scene.sparks = scene.sparks.filter((s) => s.age < SPARK && s.z > -0.5);
}
