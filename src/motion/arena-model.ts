/**
 * The messages on the first screen. They race over the background's dots from one edge of the screen to the other
 * and leave walls of light. The page itself is in the way: text, buttons and letters are solid. A message goes
 * out, is stored at the far side, and an answer comes back.
 *   Each runner plans its whole way and reserves it, so runners never meet.
 *   A block on the way ahead   it plans again from where it is (reroute)
 *   No way left, or a hit      it breaks up and the same message starts again with the same id (resend)
 * So a message can be sent many times and is stored once. Units are dots and seconds. No DOM: unit tested.
 */
const SPEED = 15;
const RETRACT = 42;      // dots per second a finished wall is drawn in
const LIFE = 7;          // seconds a block stands
const MAX_BLOCKS = 10;
const TURN = 1.6;        // what a corner costs against going straight on
const PULL = 0.3;        // how strongly a runner leans to the lane it has in mind

export interface Point { u: number; z: number }
export interface Runner {
  slot: number;
  dir: 1 | -1;           // 1: a message going out, -1: the answer coming back
  path: Point[];         // the plan, from edge to edge
  at: number;            // how far along the path the head is
  tail: number;          // the wall is gone up to here
  state: 'run' | 'done' | 'dead';
}
export interface Block extends Point { age: number; life: number }
/** `past`: a message that met a block of the visitor's has got around it. */
export type ArenaEvent = { type: 'stored' | 'home' | 'crash' | 'block' | 'past' } & Point & { dir: 1 | -1 };
interface Slot { id: number; wait: number; next: 1 | -1 }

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
  #asked = new Map<number, number>(); // the visitor's blocks: which message has to pass which column; 0 is whichever comes next
  #solid: Uint8Array;
  #tight: Uint8Array;     // free for a message, but a block would run under the text beside it
  #taken: Uint8Array;     // reserved by a runner
  #clear: number[] = [];  // rows with nothing solid in them
  #random: () => number;
  #fault = 2.4;
  #narrow: number;        // 1 with room to pass, up to 4 with a single lane: blocks come less often and go sooner

  /** `solid` tells which dots the page covers, `tight` where a block has no room. */
  constructor(cols: number, rows: number, solid: (u: number, z: number) => boolean = () => false, random: () => number = Math.random, delay = 0, tight = solid) {
    this.cols = cols;
    this.rows = rows;
    this.#random = random;
    this.#taken = new Uint8Array((cols + 1) * (rows + 1));
    this.#solid = new Uint8Array(this.#taken.length);
    for (let z = 0; z <= rows; z++) {
      let covered = 0;
      for (let u = 0; u <= cols; u++) if (solid(u, z)) covered = this.#solid[this.#key(u, z)] = 1;
      if (!covered) this.#clear.push(z);
    }
    // With no roomy row at all a block may stand anywhere: better a snug one than none.
    this.#tight = this.#solid.slice();
    const roomy = this.#clear.some((z) => { for (let u = 3; u < cols - 2; u++) if (!tight(u, z)) return true; return false; });
    if (roomy) for (let z = 0; z <= rows; z++) for (let u = 0; u <= cols; u++) if (tight(u, z)) this.#tight[this.#key(u, z)] = 1;
    this.#narrow = Math.min(4, Math.max(1, 5 / Math.max(1, this.#clear.length)));
    const count = Math.min(4, Math.max(2, Math.round(this.#clear.length / 1.6))); // few at a time: the name leads
    this.#slots = Array.from({ length: count }, (_, i) => ({ id: 0, wait: delay + i * 0.7, next: 1 }));
  }

  /** Messages that are neither delivered nor still being worked on. */
  get lost(): number { return this.sent - this.delivered - this.#slots.filter((s) => s.id).length; }

  step(dt: number): ArenaEvent[] {
    const events: ArenaEvent[] = [];
    for (const b of this.blocks) b.age += dt;
    this.blocks = this.blocks.filter((b) => b.age < b.life);

    this.#slots.forEach((slot, i) => {
      slot.wait -= dt;
      if (slot.wait > 0 || this.runners.some((r) => r.slot === i && r.state === 'run')) return;
      const path = this.#start(slot.next);
      if (!path) { slot.wait = 0.3; return; } // full right now
      if (!slot.id) slot.id = ++this.sent;
      this.#reserve(path, 1);
      this.runners.push({ slot: i, dir: slot.next, path, at: 0, tail: 0, state: 'run' });
    });

    for (const r of this.runners) {
      if (r.state !== 'run') {
        const from = Math.floor(r.tail);
        r.tail = Math.min(r.path.length, r.tail + RETRACT * dt);
        this.#reserve(r.path.slice(from, Math.floor(r.tail)), 0);
        continue;
      }
      const before = this.head(r);
      r.at = Math.min(r.path.length - 1, r.at + SPEED * dt);
      const now = this.head(r);
      for (const id of [this.#slots[r.slot]!.id, 0]) {
        const edge = (this.#asked.get(id) ?? NaN) + r.dir * 1.5;
        if ((before.u - edge) * r.dir < 0 && (now.u - edge) * r.dir >= 0) { this.#asked.delete(id); events.push({ type: 'past', ...now, dir: r.dir }); }
      }
      if (r.at < r.path.length - 1) continue;
      if (r.path.at(-1)!.u === (r.dir === 1 ? this.cols : 0)) this.#arrive(r, events);
      else if (!this.#replan(r, r.path.length - 1)) this.#crash(r, events);
    }
    this.runners = this.runners.filter((r) => r.state === 'run' || r.tail < r.path.length);

    this.#fault -= dt;
    if (this.#fault <= 0) {
      this.#fault = (2.6 + this.#random() * 2) * Math.sqrt(this.#narrow);
      const running = this.runners.filter((r) => r.state === 'run');
      const r = running[Math.floor(this.#random() * running.length)];
      if (r) events.push(...this.ahead(r, this.#random() < 0.1 ? 0 : 4 + Math.floor(this.#random() * 7)));
    }
    return events;
  }

  /** Drops a block on a dot. On a runner's nose it is a hit. A wall of light, the page or a full board takes none.
   *  `snug`: a dot close to the text will do. */
  drop(u: number, z: number, visitor = false, snug = false): ArenaEvent[] {
    if (u < 0 || z < 0 || u > this.cols || z > this.rows || this.#solid[this.#key(u, z)]) return [];
    const events: ArenaEvent[] = [];
    let way: { r: Runner; i: number } | undefined;
    for (const r of this.runners) {
      const i = r.path.findIndex((p) => p.u === u && p.z === z);
      if (i < 0) continue;
      const head = Math.floor(r.at);
      if (r.state === 'run' && (i === head || i === head + 1)) { if (visitor) this.#asked.set(this.#slots[r.slot]!.id, u); this.#crash(r, events); return events; }
      if (r.state !== 'run' || i < head) return [];
      way = { r, i };
    }
    if ((!snug && this.#tight[this.#key(u, z)]) || u < 2 || u > this.cols - 2 || this.blocks.length >= MAX_BLOCKS || this.blocks.some((b) => b.u === u && b.z === z)) return [];
    this.blocks.push({ u, z, age: 0, life: LIFE / Math.sqrt(this.#narrow) });
    events.push({ type: 'block', u, z, dir: 1 });
    if (visitor) this.#asked.set(way ? this.#slots[way.r.slot]!.id : 0, u);
    // It turns off a little before the block. With no other way it runs up to it and looks again.
    if (way && !this.#replan(way.r, Math.max(Math.floor(way.r.at) + 1, way.i - 2)) && !this.#replan(way.r, Math.floor(way.r.at) + 1)) {
      this.#reserve(way.r.path.splice(way.i), 0);
    }
    return events;
  }
  /** A visitor's click on a dot. Close to the text the block goes to the next dot with room around it, or stands there all
   *  the same; at the edge of the screen, where messages start, it goes two columns in. */
  click(u: number, z: number): ArenaEvent[] {
    const inside = Math.max(2, Math.min(this.cols - 2, u));
    if (inside !== u && u >= 0 && u <= this.cols && this.#free(u, z)) return this.click(inside, z);
    if (this.#free(u, z) && this.#tight[this.#key(u, z)]) {
      const next = [[u, z - 1], [u, z + 1], [u - 1, z], [u + 1, z]].find(([x, y]) => this.#free(x!, y!) && !this.#tight[this.#key(x!, y!)] && x! > 1 && x! < this.cols - 1);
      if (next) return this.drop(next[0]!, next[1]!, true);
    }
    return this.drop(u, z, true, true);
  }
  /** The same, so many dots in front of a runner. */
  ahead(r: Runner, dots: number, visitor = false, snug = false): ArenaEvent[] {
    const p = r.path[Math.floor(r.at) + 1 + dots];
    return p ? this.drop(p.u, p.z, visitor, snug) : [];
  }

  /** Somebody waits: the next message starts now. */
  hurry(): void { for (const s of this.#slots) s.wait = Math.min(s.wait, 0.1); }

  head(r: Runner): Point {
    const i = Math.max(0, Math.min(Math.floor(r.at), r.path.length - 2));
    const a = r.path[i]!, b = r.path[i + 1] ?? a, t = Math.min(1, r.at - i);
    return { u: a.u + (b.u - a.u) * t, z: a.z + (b.z - a.z) * t };
  }

  #key(u: number, z: number): number { return z * (this.cols + 1) + u; }
  #reserve(path: readonly Point[], v: 0 | 1): void { for (const p of path) this.#taken[this.#key(p.u, p.z)] = v; }
  #free(u: number, z: number): boolean {
    const k = this.#key(u, z);
    return z >= 0 && z <= this.rows && !this.#taken[k] && !this.#solid[k] && !this.blocks.some((b) => b.u === u && b.z === z);
  }

  /** Most start where nothing is in the way; some take the scenic route past the text. */
  #start(dir: 1 | -1): Point[] | null {
    const u = dir === 1 ? 0 : this.cols;
    for (let tries = 0; tries < 6; tries++) {
      const z = this.#row(0.75);
      const path = this.#free(u, z) ? this.#plan({ u, z }, dir) : null;
      if (path) return path;
    }
    return null;
  }
  #row(clear: number): number {
    const list = this.#clear;
    return list.length && this.#random() < clear ? list[Math.floor(this.#random() * list.length)]! : Math.floor(this.#random() * (this.rows + 1));
  }

  /** Keeps the way up to node `i` and finds a new one from there. */
  #replan(r: Runner, i: number): boolean {
    const from = r.path[i];
    if (!from) return false;
    const rest = r.path.slice(i + 1);
    this.#reserve(rest, 0);
    const path = this.#plan(from, r.dir);
    if (!path) { this.#reserve(rest, 1); return false; }
    r.path.splice(i, Infinity, ...path);
    this.#reserve(path, 1);
    this.rerouted++;
    return true;
  }

  /** The cheapest way to the far side, column by column: runners never go back. In mind it has a lane that
   *  changes every so often, which gives long straights and a few sharp corners. */
  #plan(from: Point, dir: 1 | -1): Point[] | null {
    const n = dir === 1 ? this.cols - from.u : from.u;
    const size = this.rows + 1;
    let enter = new Float64Array(size).fill(Infinity);
    enter[from.z] = 0;
    const came: Int16Array[] = []; // per column: from which row a row was reached
    let lane = this.#row(0.8);
    let left = 4 + Math.floor(this.#random() * 10);
    let stay = enter;
    for (let i = 0; i <= n; i++) {
      const u = from.u + dir * i;
      stay = enter.slice();
      const origin = Int16Array.from({ length: size }, (_, z) => z);
      for (const side of [1, -1] as const) {
        let cost = Infinity, start = 0;
        for (let k = 0, z = side === 1 ? 0 : size - 1; k < size; k++, z += side) {
          if (!this.#free(u, z) && !(i === 0 && z === from.z)) { cost = Infinity; continue; }
          cost += 1;
          if (cost < stay[z]!) { stay[z] = cost; origin[z] = start; }
          if (enter[z]! + TURN < cost) { cost = enter[z]! + TURN; start = z; }
        }
      }
      came.push(origin);
      if (i === n) break;
      if (--left < 0) { lane = this.#row(0.8); left = 6 + Math.floor(this.#random() * 14); }
      enter = new Float64Array(size).fill(Infinity);
      for (let z = 0; z < size; z++) if (this.#free(u + dir, z)) enter[z] = stay[z]! + 1 + PULL * Math.min(8, Math.abs(z - lane));
    }
    let z = stay.indexOf(Math.min(...stay));
    if (stay[z] === Infinity) return null;
    const path: Point[] = [];
    for (let i = n; i >= 0; i--) {
      const u = from.u + dir * i, start = came[i]![z]!;
      for (let q = z; q !== start; q += Math.sign(start - q)) path.push({ u, z: q });
      path.push({ u, z: start });
      z = start;
    }
    return path.reverse();
  }

  #arrive(r: Runner, events: ArenaEvent[]): void {
    const slot = this.#slots[r.slot]!;
    r.state = 'done';
    if (r.dir === 1) {
      if (this.stored.has(slot.id)) this.duplicates++; else this.stored.add(slot.id);
      slot.next = -1;
      slot.wait = 0.25;
    } else {
      this.delivered++;
      slot.id = 0;
      slot.next = 1;
      slot.wait = (1.6 + 2 * this.#random()) / this.#narrow;
    }
    events.push({ type: r.dir === 1 ? 'stored' : 'home', ...r.path.at(-1)!, dir: r.dir });
  }

  #crash(r: Runner, events: ArenaEvent[]): void {
    events.push({ type: 'crash', ...this.head(r), dir: r.dir });
    r.state = 'dead';
    this.#reserve(r.path.splice(Math.floor(r.at) + 1), 0);
    r.at = Math.min(r.at, r.path.length - 1);
    this.resent++;
    const slot = this.#slots[r.slot]!;
    slot.next = 1;
    slot.wait = 0.9;
  }
}
