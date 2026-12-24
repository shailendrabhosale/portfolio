import { describe, expect, it } from 'vitest';
import { GridSim, STRIDE, WAVE_SECONDS } from '../src/motion/grid-sim';
import { MessageStore, plan } from '../src/motion/flow-model';
import { resolveMotion } from '../src/motion/preference';
import { direction, nextTile } from '../src/motion/headline';
import { FIRST_NAME, LAST_NAME, SHEET } from '../src/logo/letters';
import { current } from '../src/motion/backdrop';
import { parseHex } from '../src/motion/hex';
import { Arena } from '../src/motion/arena-model';
import { project, scale, unproject, view } from '../src/motion/arena-draw';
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
      if (s.type === 'move') expect(svg).toContain(`data-edge="${s.edge}"`);
      if (s.type === 'at') expect(svg).toContain(`data-node="${s.node}"`);
    }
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

describe('the arena', () => {
  const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  it('stores each message once and loses none, whatever falls in the way', () => {
    for (const [cols, rows] of [[33, 11], [33, 5], [17, 9]] as const) {
      const random = dice(7);
      const a = new Arena(cols, rows, random);
      let quiet = 0;
      for (let i = 0; i < 60 * 240; i++) {
        const before = a.delivered;
        a.step(1 / 60);
        if (random() < 0.01) a.drop(Math.floor(random() * (cols + 1)), Math.floor(random() * (rows + 1)));
        quiet = a.delivered > before ? 0 : quiet + 1;
        expect(a.lost).toBe(0);
        expect(quiet, 'never stuck').toBeLessThan(60 * 60);
      }
      expect(a.delivered).toBeGreaterThan(20);
      expect(a.resent).toBeGreaterThan(0);
      expect(a.duplicates, 'a second copy arrives').toBeGreaterThan(0);
      expect(a.stored.size).toBeLessThanOrEqual(a.sent);
      expect(a.stored.size).toBeGreaterThanOrEqual(a.delivered);
    }
  });
  it('never runs through a wall of light or a block', () => {
    const a = new Arena(33, 9, dice(3));
    for (let i = 0; i < 60 * 120; i++) {
      a.step(1 / 60);
      const taken = a.runners.flatMap((r) => r.path.slice(Math.floor(r.tail)).map((p) => `${p.u},${p.z}`));
      expect(new Set(taken).size).toBe(taken.length);
      for (const b of a.blocks) expect(taken).not.toContain(`${b.u},${b.z}`);
      for (const r of a.runners) for (const p of r.path) expect(p.u >= 0 && p.u <= 33 && p.z >= 0 && p.z <= 9).toBe(true);
    }
  });
  it('goes around a block, and starts again after a hit', () => {
    const a = new Arena(33, 9, dice(5));
    while (!a.runners.length) a.step(1 / 60);
    const r = a.runners[0]!;
    expect(a.ahead(r, 2).map((e) => e.type)).toEqual(['block']);
    for (let i = 0; i < 40; i++) a.step(1 / 60);
    expect(a.rerouted).toBe(1);
    expect(r.state).toBe('run');
    expect(a.ahead(r, 0).map((e) => e.type)).toEqual(['crash']);
    expect([r.state, a.resent, a.lost]).toEqual(['dead', 1, 0]);
  });
  it('puts a tap on the node the visitor sees', () => {
    for (const [w, h, tile] of [[1088, 236, 32.57], [350, 160, 20.1]] as const) {
      const v = view(w, h, tile);
      expect(scale(v, v.rows)).toBeCloseTo(0.5);
      for (const [u, z] of [[0, 0], [v.cols, v.rows], [7, 3]] as const) {
        const [x, y] = project(v, u, z);
        expect(y).toBeGreaterThan(0);
        expect(unproject(v, x, y).u).toBeCloseTo(u);
        expect(unproject(v, x, y).z).toBeCloseTo(z);
      }
    }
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

describe('helpers', () => {
  it('reads long and minified hex', () => {
    expect(parseHex(' #fff')).toEqual([1, 1, 1]);
    expect(parseHex('#0b6b4f')[1]).toBeCloseTo(107 / 255);
  });
});

describe('the name in tiles', () => {
  const LETTERS = [...FIRST_NAME, ...LAST_NAME];
  it('spells the name after its S', () => {
    expect(FIRST_NAME.map((l) => l.char).join('')).toBe('HAILENDRA');
    expect(LAST_NAME.map((l) => l.char).join('')).toBe('BHOSALE');
  });
  it('gives every letter one light, tiles inside its grid and no tile twice', () => {
    for (const { char, cols, cells } of LETTERS) {
      expect(cells.filter((c) => c.core), char).toHaveLength(1);
      expect(new Set(cells.map((c) => c.at)).size, char).toBe(cells.length);
      for (const c of cells) expect(Number(c.at[1]), char).toBeLessThan(cols);
    }
  });
  it('only ever shows tiles that are on the sheet', () => {
    const ids = SHEET.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { shape, fill } of LETTERS.flatMap((l) => l.cells)) {
      let tile = `${shape}-${fill}`;
      for (let i = 0; i < 3; i++) { expect(ids).toContain(tile); tile = nextTile(tile); }
    }
  });
  it('keeps solid tiles, swaps patterns and slides along the lines', () => {
    expect(nextTile('tl-solid')).toBe('tl-solid');
    expect(nextTile(nextTile('up-lines'))).toBe('up-lines');
    expect(direction('up-dots', 1)).toEqual([0, 1]);
    expect(direction('sq-lines', 2)).toEqual([-1, 0]);
  });
});
