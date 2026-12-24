/**
 * The arena on the first screen. Messages race over a grid and leave walls of light. A message goes out, is
 * stored at the far side, and an answer comes back. Blocks fall in the way:
 *   something ahead        turn off, find an open row and go on (reroute)
 *   no way out, or a hit   the runner breaks up and the same message starts again with the same id (resend)
 * So a message can be sent many times and is stored once. Units are grid cells and seconds. No DOM: unit tested.
 */
const SPEED = 9.5;
const RETRACT = 34;      // cells per second a finished wall is drawn in
const LIFE = 7;          // seconds a block stands
const MAX_BLOCKS = 9;
const REST = 0.5;

export interface Point { u: number; z: number }
export interface Runner {
  slot: number;
  dir: 1 | -1;           // 1: a message going out, -1: the answer coming back
  path: Point[];         // nodes; the head is on its way to the last one
  at: number;            // how far along the path the head is
  tail: number;          // the wall is gone up to here
  state: 'run' | 'done' | 'dead';
}
export interface Block extends Point { age: number; life: number }
export type ArenaEvent = { type: 'stored' | 'home' | 'crash' | 'block' } & Point & { dir: 1 | -1 };
interface Slot { id: number; wait: number; next: 1 | -1; row: number }

export class Arena {
  readonly cols: number;  // the last column; the first is 0
  readonly rows: number;
  runners: Runner[] = [];
  blocks: Block[] = [];
  sent = 0;
  delivered = 0;
  rerouted = 0;
  resent = 0;
  stored = new Set<number>();
  duplicates = 0;
  #slots: Slot[];
  #wall: Uint8Array;
  #random: () => number;
  #goal = new WeakMap<Runner, { row: number; hold: number }>();
  #fault = 2.2;

  constructor(cols: number, rows: number, random: () => number = Math.random, delay = 0) {
    this.cols = cols;
    this.rows = rows;
    this.#random = random;
    this.#wall = new Uint8Array((cols + 1) * (rows + 1));
    const count = rows >= 9 ? 4 : rows >= 6 ? 3 : 2;
    this.#slots = Array.from({ length: count }, (_, i) => ({ id: 0, wait: delay + i * 0.85, next: 1, row: -1 }));
  }

  /** Messages that are neither delivered nor still being worked on. */
  get lost(): number { return this.sent - this.delivered - this.#slots.filter((s) => s.id).length; }

  step(dt: number): ArenaEvent[] {
    const events: ArenaEvent[] = [];
    for (const b of this.blocks) b.age += dt;
    this.blocks = this.blocks.filter((b) => b.age < b.life);

    this.#slots.forEach((slot, i) => {
      if (this.runners.some((r) => r.slot === i && r.state === 'run')) return;
      slot.wait -= dt;
      if (slot.wait > 0) return;
      const row = this.#gate(slot);
      if (row < 0) return;
      if (!slot.id) slot.id = ++this.sent;
      const u = slot.next === 1 ? 0 : this.cols;
      const runner: Runner = { slot: i, dir: slot.next, path: [{ u, z: row }, { u: u + slot.next, z: row }], at: 0, tail: 0, state: 'run' };
      for (const p of runner.path) this.#set(p, 1);
      this.#goal.set(runner, { row, hold: 3 + Math.floor(this.#random() * 4) });
      this.runners.push(runner);
    });

    for (const r of this.runners) {
      if (r.state !== 'run') {
        const from = Math.floor(r.tail);
        r.tail = Math.min(r.path.length, r.tail + RETRACT * dt);
        for (let i = from; i < Math.floor(r.tail); i++) this.#set(r.path[i]!, 0);
        continue;
      }
      r.at += SPEED * dt;
      while (r.state === 'run' && r.at >= r.path.length - 1) this.#turn(r, events);
    }
    this.runners = this.runners.filter((r) => r.state === 'run' || r.tail < r.path.length);

    this.#fault -= dt;
    if (this.#fault <= 0) {
      this.#fault = 1.6 + this.#random() * 1.8;
      const running = this.runners.filter((r) => r.state === 'run');
      const r = running[Math.floor(this.#random() * running.length)];
      if (r) events.push(...this.ahead(r, this.#random() < 0.1 ? 0 : 3 + Math.floor(this.#random() * 4)));
    }
    return events;
  }

  /** Drops a block on a node. On a runner's nose it is a hit. A wall of light or a full board takes no block. */
  drop(u: number, z: number): ArenaEvent[] {
    if (u < 0 || z < 0 || u > this.cols || z > this.rows) return [];
    const r = this.runners.find((q) => q.state === 'run' && q.path.slice(-2).some((p) => p.u === u && p.z === z));
    if (r) { const events: ArenaEvent[] = []; this.#crash(r, events); return events; }
    if (u < 2 || u > this.cols - 2 || !this.#free(u, z) || this.blocks.length >= MAX_BLOCKS) return [];
    this.blocks.push({ u, z, age: 0, life: LIFE });
    return [{ type: 'block', u, z, dir: 1 }];
  }
  /** The same, so many cells in front of a runner. */
  ahead(r: Runner, cells: number): ArenaEvent[] {
    const p = r.path.at(-1)!;
    return this.drop(p.u + r.dir * cells, p.z);
  }

  #key(u: number, z: number): number { return z * (this.cols + 1) + u; }
  #set(p: Point, v: 0 | 1): void { this.#wall[this.#key(p.u, p.z)] = v; }
  #free(u: number, z: number): boolean {
    return u >= 0 && z >= 0 && u <= this.cols && z <= this.rows && !this.#wall[this.#key(u, z)] && !this.blocks.some((b) => b.u === u && b.z === z);
  }
  #gate(slot: Slot): number {
    const u = slot.next === 1 ? 0 : this.cols;
    const open: number[] = [];
    const [low, high] = this.#band(this.#slots.indexOf(slot));
    for (let z = low; z <= high; z++) if (this.#free(u, z) && this.#free(u + slot.next, z)) open.push(z);
    return open.length ? open[Math.floor(this.#random() * open.length)]! : -1;
  }
  /** Each slot roams in its own rows, so the walls seldom shut one another in. Detours may leave them. */
  #band(slot: number): readonly [number, number] {
    const n = this.#slots.length, all = this.rows + 1;
    return [Math.floor((slot * all) / n), Math.floor(((slot + 1) * all) / n) - 1];
  }
  /** Is there still a way to the far side from here? Runners never go back, so one pass is enough. */
  #open(u: number, z: number, dir: number, seen = new Set<number>()): boolean {
    if (!this.#free(u, z) || seen.has(this.#key(u, z))) return false;
    if (u === (dir === 1 ? this.cols : 0)) return true;
    seen.add(this.#key(u, z));
    return this.#open(u + dir, z, dir, seen) || this.#open(u, z - 1, dir, seen) || this.#open(u, z + 1, dir, seen);
  }

  /** The head has reached its node: score, or choose the next one. */
  #turn(r: Runner, events: ArenaEvent[]): void {
    const here = r.path.at(-1)!;
    const slot = this.#slots[r.slot]!;
    if (here.u === (r.dir === 1 ? this.cols : 0)) {
      r.state = 'done';
      r.at = r.path.length - 1;
      if (r.dir === 1) {
        if (this.stored.has(slot.id)) this.duplicates++; else this.stored.add(slot.id);
        slot.next = -1;
        slot.wait = 0.25;
      } else {
        this.delivered++;
        slot.id = 0;
        slot.next = 1;
        slot.wait = REST + this.#random();
      }
      events.push({ type: r.dir === 1 ? 'stored' : 'home', ...here, dir: r.dir });
      return;
    }
    const goal = this.#goal.get(r)!;
    const before = r.path.at(-2)!;
    const heading = Math.sign(here.z - before.z);
    const ahead = this.#open(here.u + r.dir, here.z, r.dir);
    let turn = 0;
    // Its own idea: every few columns it changes lanes.
    if (!heading && --goal.hold <= 0) {
      goal.hold = 3 + Math.floor(this.#random() * 7);
      const [low, high] = this.#band(r.slot);
      goal.row = low + Math.floor(this.#random() * (high - low + 1));
    }
    const wish = Math.sign(goal.row - here.z);
    if (wish && wish !== -heading && this.#open(here.u, here.z + wish, r.dir)) turn = wish;
    else goal.row = here.z;
    if (!turn && !ahead) {
      turn = this.#detour(here, r.dir, heading);
      if (turn) {
        if (this.blocks.some((b) => b.u === here.u + r.dir && b.z === here.z)) this.rerouted++;
        goal.hold = 3;
      }
    }
    // No way through right now: go on while there is room, something may clear.
    if (!turn && !this.#free(here.u + r.dir, here.z)) return this.#crash(r, events);
    const next = turn ? { u: here.u, z: here.z + turn } : { u: here.u + r.dir, z: here.z };
    r.path.push(next);
    this.#set(next, 1);
  }

  /** Up or down: whichever finds a row that is open ahead first. 0 when there is none. */
  #detour(from: Point, dir: number, heading: number): -1 | 0 | 1 {
    let best: -1 | 0 | 1 = 0;
    let least = Infinity;
    for (const side of [-1, 1] as const) {
      if (side === -heading) continue;
      for (let n = 1; this.#free(from.u, from.z + side * n); n++) {
        if (!this.#open(from.u + dir, from.z + side * n, dir)) continue;
        if (n < least) { least = n; best = side; }
        break;
      }
    }
    return best;
  }

  #crash(r: Runner, events: ArenaEvent[]): void {
    r.state = 'dead';
    r.at = Math.min(r.at, r.path.length - 1);
    this.resent++;
    const slot = this.#slots[r.slot]!;
    slot.next = 1;
    slot.wait = 0.9;
    events.push({ type: 'crash', ...this.head(r), dir: r.dir });
  }

  head(r: Runner): Point {
    const i = Math.min(Math.floor(r.at), r.path.length - 2);
    const a = r.path[i]!, b = r.path[i + 1]!, t = r.at - i;
    return { u: a.u + (b.u - a.u) * t, z: a.z + (b.z - a.z) * t };
  }
}
