import { describe, expect, it } from 'vitest';
import { pace, soon, struggling } from '../src/motion/pace';
import { GridSim, STRIDE, WAVE_SECONDS, lattice } from '../src/motion/grid-sim';
import { MessageStore, plan } from '../src/motion/flow-model';
import { resolveMotion } from '../src/motion/preference';
import { nextTile, pushed, through } from '../src/motion/headline';
import { FIRST_NAME, LAST_NAME, SHEET } from '../src/logo/letters';
import { current } from '../src/motion/backdrop';
import { parseHex } from '../src/motion/hex';
import { Arena } from '../src/motion/arena-model';
import { PIECES, Way, seconds } from '../src/motion/courier-model';
import { nearest } from '../src/motion/arena-draw';
import { readFileSync } from 'node:fs';

const settle = (sim: GridSim, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) if (!sim.step(1 / 60)) return i / 60;
  return null;
};

describe('motion preference', () => {
  it('follows the OS until the visitor chooses', () => {
    expect(resolveMotion(null, true)).toBe('off');
    expect(resolveMotion(null, false)).toBe('on');
    expect(resolveMotion('on', true)).toBe('on');
    expect(resolveMotion('off', false)).toBe('off');
    expect(resolveMotion('junk', true)).toBe('off');
  });
});

describe('message simulation', () => {
  it('stores one row when the reply is lost and the client retries', () => {
    const store = new MessageStore();
    const steps = plan(store, 'm-1', true);
    expect(steps.filter((s) => s.type === 'attempt')).toHaveLength(2);
    expect(store.rows).toBe(1);
    expect(steps.at(-1)).toMatchObject({ say: 'client: got seq 1. Sent twice, stored once.' });
  });
  it('keeps the sequence gapless across retries', () => {
    const store = new MessageStore();
    plan(store, 'm-1', true);
    plan(store, 'm-2', false);
    expect(store.insert('m-3')).toEqual({ seq: 3, replayed: false });
    expect(store.insert('m-2')).toEqual({ seq: 2, replayed: true });
  });
  it('only uses edges and nodes the diagram draws', () => {
    const svg = readFileSync('src/components/ArchDiagram.astro', 'utf8');
    for (const s of plan(new MessageStore(), 'm', true)) {
      if (s.type === 'move') expect(svg.split(`data-edge="${s.edge}"`), 'in both drawings').toHaveLength(3);
      if (s.type === 'at') expect(svg.split(`data-node="${s.node}"`), 'in both drawings').toHaveLength(3);
    }
  });
  it('shows the same boxes, arrows and words stacked on a phone', () => {
    const [wide, tall] = readFileSync('src/components/ArchDiagram.astro', 'utf8').split('<svg ').slice(1).map((s) => s.split('</svg>')[0]!) as [string, string];
    const words = (s: string) => [...s.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]);
    const count = (s: string, what: RegExp) => s.match(what)?.length;
    expect(words(tall)).toEqual(words(wide));
    for (const what of [/<rect/g, /<ellipse/g, /marker-end/g, /class="dash"/g, /class="node hl"/g]) expect(count(tall, what), `${what}`).toBe(count(wide, what));
  });
});

describe('dot grid', () => {
  it('caps the dot count on large screens', () => {
    const sim = new GridSim();
    for (const [w, h] of [[360, 780], [1440, 900], [2560, 1440], [3840, 2160]] as const) {
      sim.resize(w, h);
      expect(sim.count).toBeLessThanOrEqual(4000);
      expect(sim.instances).toHaveLength(sim.count * STRIDE);
    }
  });
  it('comes to rest after a hard shake, so drawing can stop', () => {
    const sim = new GridSim();
    sim.resize(1440, 900);
    sim.wave(20, 20);
    for (let i = 0; i < 6; i++) sim.shock(700, 400, 1);
    sim.wind = 9000;
    Object.assign(sim.pointer, { x: 600, y: 400, vx: 6000, vy: -4000, inside: true });
    expect(settle(sim, 8)).not.toBeNull();
    expect(sim.instances.every(Number.isFinite)).toBe(true);
  });
  it('sends light from the logo to the far corner without moving a dot', () => {
    const sim = new GridSim();
    sim.resize(1440, 900);
    const still = sim.instances.slice();
    sim.wave(40, 30);
    const lit = new Set<number>();
    for (let t = 0; t < WAVE_SECONDS; t += 1 / 60) {
      sim.step(1 / 60);
      for (let i = 0; i < sim.count; i++) {
        if (sim.instances[i * STRIDE + 4]! > 0.3) lit.add(i);
        expect(sim.instances[i * STRIDE]).toBe(still[i * STRIDE]);
      }
    }
    expect(lit.has(0)).toBe(true);
    expect(lit.has(sim.count - 1)).toBe(true);
    expect(sim.step(1 / 60)).toBe(false);
  });
  it('stays stable on dropped frames', () => {
    const sim = new GridSim();
    sim.resize(800, 600);
    sim.shock(400, 300, 1);
    for (let i = 0; i < 200; i++) sim.step(0.05);
    expect(Math.max(...sim.instances)).toBeLessThan(1000);
  });
});

describe('the messages on the first screen', () => {
  const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Text, facts and the name as boxes of dots, on a laptop, on a short window, on one with a single free lane and on a phone. The name goes from edge to edge. */
  const PAGES = {
    laptop: [64, 38, [[7, 2, 29, 13], [41, 2, 57, 15], [1, 21, 63, 26], [1, 28, 63, 37]]],
    short: [64, 28, [[7, 2, 29, 12], [41, 2, 57, 9], [1, 15, 63, 19], [1, 21, 63, 28]]],
    low: [61, 26, [[7, 0, 29, 11], [41, 0, 57, 8], [1, 13, 60, 17], [1, 18, 60, 26]]],
    phone: [16, 33, [[1, 1, 15, 14], [1, 22, 15, 32]]],
  } as const;
  const page = (name: keyof typeof PAGES, seed: number) => {
    const [cols, rows, boxes] = PAGES[name];
    const solid = (u: number, z: number) => boxes.some(([l, t, r, b]) => u >= l && u <= r && z >= t && z <= b);
    return { a: new Arena(cols, rows, solid, dice(seed)), solid, cols, rows };
  };
  for (const name of ['laptop', 'short', 'phone'] as const) {
    it(`${name}: stores each message once and loses none, whatever falls in the way`, () => {
      const { a, solid, cols, rows } = page(name, 7);
      const random = dice(3);
      let quiet = 0;
      for (let i = 0; i < 60 * 150; i++) {
        const before = a.delivered;
        a.step(1 / 60);
        if (random() < 0.008) a.drop(Math.floor(random() * (cols + 1)), Math.floor(random() * (rows + 1)));
        quiet = a.delivered > before ? 0 : quiet + 1;
        if (a.lost || quiet > 60 * 60) throw new Error(`lost ${a.lost}, quiet for ${quiet / 60} s`);
        if (i % 20) continue;
        const taken = a.runners.flatMap((r) => r.path.slice(Math.floor(r.tail)));
        const keys = taken.map((p) => `${p.u},${p.z}`);
        expect(new Set(keys).size, 'no two walls cross').toBe(keys.length);
        expect(taken.some((p) => solid(p.u, p.z)), 'never over the page').toBe(false);
        for (const b of a.blocks) expect(solid(b.u, b.z)).toBe(false);
        for (const r of a.runners) r.path.slice(1).forEach((p, k) => expect(Math.abs(p.u - r.path[k]!.u) + Math.abs(p.z - r.path[k]!.z)).toBe(1));
      }
      expect(a.delivered).toBeGreaterThan(5);
      expect(a.resent).toBeGreaterThan(0);
      expect(a.duplicates, 'a second copy arrives').toBeGreaterThan(0);
      expect(a.stored.size).toBeLessThanOrEqual(a.sent);
      expect(a.stored.size).toBeGreaterThanOrEqual(a.delivered);
    });
  }
  it('keeps a single free lane busy', () => {
    for (const seed of [3, 5, 11]) {
      const { a } = page('low', seed);
      let busy = 0;
      for (let i = 0; i < 60 * 120; i++) { a.step(1 / 60); if (a.runners.length) busy++; }
      expect(busy / (60 * 120), `seed ${seed}`).toBeGreaterThan(0.75);
      expect(a.stored.size).toBeGreaterThan(5);
    }
  });
  it('goes around a block, and starts again after a hit', () => {
    const { a } = page('laptop', 5);
    while (!a.runners.length) a.step(1 / 60);
    const r = a.runners[0]!;
    const way = r.path[Math.floor(r.at) + 9]!;
    expect(a.drop(way.u, way.z).map((e) => e.type)).toEqual(['block']);
    expect(a.rerouted).toBe(1);
    expect(r.path).not.toContainEqual(way);
    expect(r.path.at(-1)!.u).toBe(64);
    expect(a.ahead(r, 0).map((e) => e.type)).toEqual(['crash']);
    expect([r.state, a.resent, a.lost]).toEqual(['dead', 1, 0]);
  });
  it('answers a visitor once: when the message that met their block has got past it, also after a hit', () => {
    for (const dots of [6, 0]) {
      const { a } = page('laptop', 5);
      while (!a.runners.length) a.step(1 / 60);
      const r = a.runners[0]!;
      const at = r.path[Math.floor(r.at) + 1 + dots]!.u;
      expect(a.ahead(r, dots, true).map((e) => e.type)).toEqual([dots ? 'block' : 'crash']);
      const answers = [];
      for (let i = 0; i < 60 * 30; i++) answers.push(...a.step(1 / 60).filter((e) => e.type === 'past'));
      expect(answers).toHaveLength(1);
      expect(answers[0]!.u).toBeCloseTo(at + 1.5, 0);
    }
    const { a } = page('laptop', 5); // blocks of the page's own ask for nothing
    for (let i = 0; i < 60 * 30; i++) expect(a.step(1 / 60).some((e) => e.type === 'past')).toBe(false);
  });
  it('gives a block more room than a message, unless there is none anywhere', () => {
    const solid = (_: number, z: number) => z > 6;
    const roomy = new Arena(40, 12, solid, dice(5), 0, (_, z) => z > 5);
    expect([roomy.drop(20, 6), roomy.drop(20, 5).map((e) => e.type)]).toEqual([[], ['block']]);
    const snug = new Arena(40, 12, solid, dice(5), 0, () => true);
    expect(snug.drop(20, 6).map((e) => e.type)).toEqual(['block']);
    expect(snug.drop(20, 7)).toEqual([]);
  });
  it('answers a click on every free dot, close to the text or at the edge of the screen too', () => {
    const board = (tight: (u: number, z: number) => boolean) => new Arena(40, 12, (_, z) => z > 6, dice(5), 0, tight);
    const at = (a: Arena, u: number, z: number) => a.click(u, z).map((e) => [e.type, e.u, e.z]);
    expect(board((_, z) => z > 5).drop(20, 6), 'a block of the page stays away').toEqual([]);
    expect(at(board((_, z) => z > 5), 20, 6), 'the next dot has room').toEqual([['block', 20, 5]]);
    expect(at(board((_, z) => z > 3), 20, 6), 'none around it has').toEqual([['block', 20, 6]]);
    expect(at(board((_, z) => z > 5), 0, 3)).toEqual([['block', 2, 3]]);
    expect(at(board((_, z) => z > 5), 40, 3)).toEqual([['block', 38, 3]]);
    for (const [u, z] of [[20, 7], [-1, 3], [41, 3], [20, -1], [20, 13]] as const) expect(at(board(() => false), u, z), `${u}, ${z}`).toEqual([]);
    const twice = board(() => false);
    expect([at(twice, 20, 3).length, at(twice, 20, 3).length]).toEqual([1, 0]);
  });
  it('takes no block on text or on a wall of light', () => {
    const { a } = page('laptop', 5);
    while (!a.runners.length) a.step(1 / 60);
    for (let i = 0; i < 60; i++) a.step(1 / 60);
    const behind = a.runners[0]!.path[2]!;
    expect(a.drop(behind.u, behind.z)).toEqual([]);
    expect(a.drop(10, 5)).toEqual([]);
    expect(a.drop(-3, 900)).toEqual([]);
  });
  it('puts every dot in the middle of a screen pixel, at any zoom', () => {
    for (const ratio of [1, 1.25, 1.5, 2]) for (const [w, h] of [[390, 844], [1088, 760], [1440, 900], [1920, 1080], [2560, 1440]] as const) {
      const { cell, cols, rows, x0, y0 } = lattice(w, h, ratio);
      expect(cell * ratio, `${w} at ${ratio}`).toBeCloseTo(Math.round(cell * ratio), 6);
      for (const v of [x0, y0, x0 + 7 * cell]) expect((v * ratio) % 1).toBeCloseTo(0.5, 6);
      expect(cols * rows).toBeLessThanOrEqual(4000);
      expect(x0).toBeGreaterThan(0);
      expect(x0 + (cols - 1) * cell).toBeLessThan(w);
    }
  });
  it('travels on the same dots as the background', () => {
    const sim = new GridSim();
    sim.resize(1440, 900);
    const dots = lattice(1440, 900);
    expect(sim.instances[0]).toBeCloseTo(dots.x0);
    expect(sim.instances[(sim.cols + 1) * STRIDE + 1]).toBeCloseTo(dots.y0 + dots.cell);
    expect(nearest({ w: 1440, h: 900, ...dots }, dots.x0 + 3.4 * dots.cell, dots.y0 + 6.6 * dots.cell)).toEqual({ u: 3, z: 7 });
  });
});

describe('the message down the page', () => {
  const stops = [{ x: 260, y: 1000, leave: 1090 }, { x: 260, y: 3000, leave: 3090 }];
  const wide = new Way({ x: 1300, y: 860 }, 880, 150, stops, { x: 1000, y: 3200 });
  const phone = new Way({ x: 330, y: 500 }, 520, 8, stops.map((s) => ({ ...s, x: 90 })), { x: 80, y: 3600 });
  it('turns only at right angles and never stands still for a stretch', () => {
    for (const way of [wide, phone]) way.points.slice(1).forEach((p, i) => {
      const q = way.points[i]!;
      expect(p.x === q.x || p.y === q.y, `${i}`).toBe(true);
    });
    expect(wide.place(0)).toEqual({ x: 1300, y: 860 });
    expect(wide.place(wide.length)).toEqual({ x: 1000, y: 3200 });
    expect(wide.place(wide.out)).toEqual({ x: 150, y: 880 });
  });
  it('keeps to the margin beside the reader, calls at every command and ends in the logo', () => {
    for (const way of [wide, phone]) {
      const x = way.place(way.out).x;
      expect(way.goal(300)).toBe(0);
      expect(way.place(way.goal(950))).toEqual({ x, y: 950 });
      expect(way.place(way.goal(1040))).toEqual({ x: way === wide ? 260 : 90, y: 1000 });
      expect(way.place(way.goal(2000))).toEqual({ x, y: 2000 });
      expect(way.goal(0, true)).toBe(way.length);
      let before = 0;
      for (let line = 0; line < 4000; line += 7) { const s = way.goal(line); expect(s, `at ${line}`).toBeGreaterThanOrEqual(before); before = s; }
      expect(before).toBe(way.length);
    }
    expect(phone.place(phone.goal(3300)), 'the logo is far below: back to the margin first').toEqual({ x: 8, y: 3300 });
  });
});

describe('the trail of the message down the page', () => {
  const way = new Way({ x: 1300, y: 860 }, 880, 150, [{ x: 260, y: 1000, leave: 1090 }, { x: 260, y: 3000, leave: 3090 }], { x: 1000, y: 3200 });
  it('is always a thin line of straight pieces, anywhere on the way, up and down', () => {
    for (let s = 0; s <= way.length; s += 13) for (const length of [0, 0.5, 40, 260]) for (const back of [false, true]) {
      const pieces = way.trail(s, length, back);
      expect(pieces.length).toBeLessThanOrEqual(PIECES);
      for (const p of pieces) {
        expect(Math.min(p.w, p.h), `at ${s}, ${length} long`).toBeLessThanOrEqual(2.5);
        expect(Math.max(p.w, p.h)).toBeLessThanOrEqual(24);
        expect(p.light).toBeLessThanOrEqual(0.75);
      }
    }
  });
  it('covers its way once: pieces meet, never overlap and fill the corners', () => {
    for (let s = 40; s <= way.length; s += 17) for (const back of [false, true]) {
      const pieces = way.trail(s, 260, back);
      for (const [i, p] of pieces.entries()) for (const q of pieces.slice(i + 1)) {
        const across = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), down = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
        expect(Math.max(0, across) * Math.max(0, down), `at ${s}: no part twice as bright`).toBeLessThan(0.01);
        if (q === pieces[i + 1]) expect(Math.min(across, down), `at ${s}: no gap`).toBeGreaterThan(-0.01);
      }
    }
  });
  it('draws nothing rather than a sheet when a number went wrong', () => {
    for (const [s, length] of [[2000, NaN], [NaN, 100], [NaN, NaN], [2000, -5]] as const) expect(way.trail(s, length, false)).toEqual([]);
  });
  it('draws the messages at most every 10 ms on a phone, and never slower than 60 a second', () => {
    const drawn = (rate: number) => { let last = 0, n = 0; for (let i = 1; i <= rate * 10; i++) { const now = (i * 1000) / rate; if (!soon(last, now)) { last = now; n++; } } return n / 10; };
    expect([60, 90, 120, 144].map((rate) => Math.round(drawn(rate)))).toEqual([60, 90, 60, 72]);
    expect(soon(0, 3), 'the first one after a pause').toBe(false);
  });
  it('never divides by a time of zero', () => {
    expect(seconds(1000, 1000)).toBe(0.001);
    expect(seconds(1000, 990)).toBe(0.001);
    expect(seconds(1000, 1016)).toBeCloseTo(0.016);
    expect(seconds(1000, 9000)).toBe(0.05);
  });
});

describe('the current in the grid', () => {
  it('flows on slowly and never goes dark or glaring', () => {
    for (let t = 0; t < 60; t++) {
      expect(current(t + 1)[0]).toBeGreaterThan(current(t)[0]);
      expect(current(t)[1]).toBeGreaterThan(0.25);
      expect(current(t)[1]).toBeLessThan(0.85);
    }
  });
});

describe('the pace on a slow machine', () => {
  it('leaves a normal one alone, also a phone that saves power, and forgives one hiccup', () => {
    for (const took of [8, 16, 33, 400, 33, 16]) expect(pace(took)).toBe(0);
    expect(struggling()).toBe(false);
  });
  it('rests as long as it draws while every picture is slow, and recovers', () => {
    for (let i = 0; i < 4; i++) pace(300);
    expect(struggling()).toBe(true);
    expect(pace(300)).toBe(300);
    expect(pace(5000), 'never longer than a second').toBe(1000);
    expect(pace(16)).toBe(0);
    expect(struggling()).toBe(false);
  });
});

describe('helpers', () => {
  it('reads long and minified hex', () => {
    expect(parseHex(' #fff')).toEqual([1, 1, 1]);
    expect(parseHex('#0b6b4f')[1]).toBeCloseTo(107 / 255);
  });
});

describe('the name in tiles', () => {
  const LETTERS = [...FIRST_NAME, ...LAST_NAME];
  it('spells the name', () => {
    expect(FIRST_NAME.map((l) => l.char).join('')).toBe('SHAILENDRA');
    expect(LAST_NAME.map((l) => l.char).join('')).toBe('BHOSALE');
  });
  it('gives every letter one light, tiles inside its grid and no tile twice, and only the initials stay hot', () => {
    for (const { char, cols, cells } of LETTERS) {
      expect(cells.filter((c) => c.core), char).toHaveLength(1);
      expect(new Set(cells.map((c) => c.at)).size, char).toBe(cells.length);
      for (const c of cells) expect(Number(c.at[1]), char).toBeLessThan(cols);
    }
    expect([FIRST_NAME, LAST_NAME].map((n) => n.filter((l) => l.cells.some((c) => c.hot)).map((l) => l.char).join(''))).toEqual(['S', 'B']);
  });
  it('writes every letter in one go: the light always comes from a tile it has just crossed', () => {
    for (const { char, cells } of LETTERS) {
      for (const c of cells.filter((x) => x.step > 0)) {
        const from = cells.filter((o) => o.step === c.step - 1 && Math.abs(Number(o.at[0]) - Number(c.at[0])) + Math.abs(Number(o.at[1]) - Number(c.at[1])) === 1);
        expect(from.length, `${char} ${c.at}`).toBeGreaterThan(0);
      }
    }
  });
  it('is as wide as the style sheet says, so each line fills the screen', () => {
    const width = (line: readonly { cols: number }[]) => line.reduce((w, l) => w + l.cols + 0.6, 0) - 0.6;
    expect(width(FIRST_NAME)).toBeCloseTo(32.4);
    expect(width(LAST_NAME)).toBeCloseTo(23.6);
  });
  it('only ever shows tiles that are on the sheet', () => {
    const ids = SHEET.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { shape, fill } of LETTERS.flatMap((l) => l.cells)) {
      let tile = `${shape}-${fill}`;
      for (let i = 0; i < 3; i++) { expect(ids).toContain(tile); tile = nextTile(tile); }
    }
  });
  it('sets the dots of a bend on the rows next door and lets none touch', () => {
    for (const { id, d } of SHEET.filter((t) => t.id.endsWith('-dots'))) {
      const dots = [...d.matchAll(/M([\d.-]+) ([\d.-]+)a([\d.]+) /g)].map((m) => ({ x: Number(m[1]) + Number(m[3]), y: Number(m[2]), r: Number(m[3]) }));
      for (const [i, p] of dots.entries()) {
        expect(Math.min(p.x, p.y, 100 - p.x, 100 - p.y) - p.r, `${id}: whole and inside the tile`).toBeGreaterThan(5.8);
        for (const q of dots.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y) - p.r - q.r, id).toBeGreaterThan(3);
      }
    }
  });
  it('balances every letter: solid tiles hold it, patterns stand on both sides', () => {
    for (const { char, cols, cells } of LETTERS) {
      expect(cells.some((c) => c.fill === 'solid'), char).toBe(true);
      expect(cells.filter((c) => c.fill === 'dots').length, char).toBeLessThanOrEqual(2);
      expect(cells.some((c) => c.fill !== 'solid' && c.at.endsWith('0')), `${char}, left`).toBe(!'DB'.includes(char)); // their stem is the solid side
      if (cols === 3) expect(cells.some((c) => c.fill !== 'solid' && !c.at.endsWith('0')), `${char}, right`).toBe(true);
    }
  });
  it('swaps patterns, keeps solid tiles and flows along the stroke', () => {
    expect(nextTile('tl-solid')).toBe('tl-solid');
    expect(nextTile(nextTile('up-lines'))).toBe('up-lines');
    expect(through('r', -1)).toBe('translate(-106%, 0%)');
    expect(through('u', 1)).toBe('translate(0%, -106%)');
    expect(through('c', -1)).toBe('rotate(-92deg)');
    expect(through('a', 1)).toBe('rotate(-92deg)');
    const h = LAST_NAME[1]!.cells.filter((c) => c.fill !== 'solid').sort((a, b) => a.step - b.step);
    expect(h.map((c) => c.at + c.way).join(' '), 'one ribbon runs through the H').toBe('00d 10a 11r 12c 22d');
    const n = FIRST_NAME[6]!.cells.filter((c) => ['di', 'lo', 'hi'].includes(c.shape));
    expect(n.map((c) => c.at + c.way).join(' '), 'the slope of the N moves as one column').toBe('01d 11d 21d');
  });
  it('moves tiles with the hand, lines only along themselves', () => {
    expect(pushed('sq-solid', 'r', -9, 3)).toBe('l');
    expect(pushed('sq-dots', 'r', 2, 9)).toBe('d');
    expect(pushed('up-lines', 'd', 30, -1)).toBe('u');
    expect(pushed('up-lines', 'd', 30, 0), 'straight across: its own way').toBe('d');
    expect(pushed('di-lines', 'd', 9, -1), 'the N keeps to its own upright way').toBe('u');
    expect(pushed('lo-dots', 'd', -5, 0)).toBe('u');
    // Around a bend: right over the top of the S is clockwise, whichever way the bend is drawn.
    for (const [tile, dx, dy] of [['tl-lines', 9, 0], ['tr-lines', 9, 0], ['btr-dots', 0, 9], ['br-solid', -9, 0], ['bl-lines', 0, -9]] as const) expect(pushed(tile, 'a', dx, dy), tile).toBe('c');
  });;
});
