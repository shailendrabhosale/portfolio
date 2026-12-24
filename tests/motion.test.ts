import { describe, expect, it } from 'vitest';
import { GridSim, STRIDE, WAVE_SECONDS } from '../src/motion/grid-sim';
import { MessageStore, plan } from '../src/motion/flow-model';
import { resolveMotion } from '../src/motion/preference';
import { direction, nextTile } from '../src/motion/headline';
import { FIRST_NAME, LAST_NAME, SHEET } from '../src/logo/letters';
import { breath, parseHex } from '../src/motion/backdrop';
import { MEND, Wire } from '../src/motion/wire-model';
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

describe('the line on the first screen', () => {
  const run = (line: Wire, seconds: number, each?: (events: ReturnType<Wire['step']>) => void) => {
    for (let t = 0; t < seconds; t += 1 / 60) { const events = line.step(1 / 60); each?.(events); }
  };
  it('delivers each message once, whatever breaks', () => {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const size of [13, 33]) {
      const line = new Wire(size);
      let open = 0;
      const count = (events: ReturnType<Wire['step']>) => {
        for (const e of events) {
          if (e.type === 'send') open = 1;
          if (e.type === 'deliver') { expect(open).toBe(1); open = 0; }
          if (e.type === 'pass') expect(line.isDown(e.tile), 'never crosses a gap').toBe(false);
        }
        expect(line.lost).toBe(0);
        expect(line.x).toBeLessThanOrEqual(size - 1);
      };
      run(line, 240, (events) => { count(events); if (random() < 0.02) count(line.break(Math.floor(random() * size))); });
      expect(line.delivered).toBeGreaterThan(10);
      expect(line.resent).toBeGreaterThan(0);
      run(line, 20, count);
      expect(line.sent - line.delivered).toBeLessThanOrEqual(1);
    }
  });
  it('waits at a gap, and starts again when the tile under it falls', () => {
    const line = new Wire(33, 0);
    line.step(1 / 60);
    line.break(6);
    run(line, MEND * 0.9);
    expect(Math.round(line.x)).toBe(5);
    expect(line.resent).toBe(0);
    run(line, 0.6);
    expect(line.x).toBeGreaterThan(6);
    expect(line.break(Math.round(line.x)).map((e) => e.type)).toEqual(['break', 'drop']);
    expect(line).toMatchObject({ resent: 1, sent: 1, flying: false });
  });
  it('holds both ends and ignores a tile that is already out', () => {
    const line = new Wire(13);
    expect([line.break(0), line.break(12), line.break(99)]).toEqual([[], [], []]);
    expect(line.break(4)).toHaveLength(1);
    expect(line.break(4)).toHaveLength(0);
  });
});

describe('the glow around the dots', () => {
  it('starts dark, brightens, dims to nothing and moves on to the next pattern', () => {
    expect(breath(0)[0]).toBe(0);
    expect(breath(1.85)[0]).toBeCloseTo(1);
    expect(breath(4)[0]).toBe(0);
    expect(breath(5)[1]).toBe(1);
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
