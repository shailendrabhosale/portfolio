/**
 * Spring-lattice physics for the dot grid, ported and trimmed from React Bits'
 * DotGrid (see NOTICE.md). Changes: no React, theme aware, capped dot count,
 * scroll "wind", ripples from other effects. No DOM here, so it is unit tested.
 */
const CELL = 22;           // px between dots
const MAX_DOTS = 4000;     // keeps a 1440p or 4K screen as cheap as a laptop one
const STIFFNESS = 100;
const DAMPING = 9.8;
const COUPLING = 190;      // pull between neighbours: makes a push travel like cloth
const VISCOSITY = 0.8;
const RADIUS = 150;        // pointer reach, px
const TRAVEL = 650;        // ripple speed, px/s
export const WAVE_SECONDS = 1.2;

const smoother = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

interface Shock { x: number; y: number; age: number; power: number; radius: number }

/** Pixels drawn per CSS pixel: those of the screen, up to two. */
export const sharpness = (): number => Math.min(devicePixelRatio || 1, 2);

/** Floats per dot sent to the GPU: x, y, vx, vy, energy, scale. */
export const STRIDE = 6;

/** Where the dots are on a screen of this size. The messages on the first screen travel on the same grid. `ratio`: screen
 *  pixels per CSS pixel. Every dot stands in the middle of one, so all of them are equally sharp. */
export function lattice(width: number, height: number, ratio = 1): { cell: number; cols: number; rows: number; x0: number; y0: number } {
  const cell = Math.ceil(Math.max(CELL, Math.sqrt((width * height) / MAX_DOTS)) * ratio - 0.001) / ratio;
  const on = (v: number) => (Math.floor(v * ratio) + 0.5) / ratio;
  const cols = Math.max(1, Math.floor(width / cell)), rows = Math.max(1, Math.floor(height / cell));
  return { cell, cols, rows, x0: on((width - (cols - 1) * cell) / 2), y0: on((height - (rows - 1) * cell) / 2) };
}

export class GridSim {
  cols = 0;
  rows = 0;
  count = 0;
  cell = CELL;
  instances = new Float32Array(0);
  pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false, presence: 0 };
  wind = 0; // scroll speed, px/s
  #rest = new Float32Array(0);
  #off = new Float32Array(0);
  #vel = new Float32Array(0);
  #force = new Float32Array(0);
  #next = new Float32Array(0);
  #shocks: Shock[] = [];
  #wave = { x: 0, y: 0, age: Infinity }; // the light that runs out from the logo
  #reach = 1;

  resize(width: number, height: number, ratio = 1): void {
    const { cell, cols, rows, x0, y0 } = lattice(width, height, ratio);
    this.cell = cell;
    this.cols = cols;
    this.rows = rows;
    this.count = this.cols * this.rows;
    this.#reach = Math.hypot(width, height);
    const n = this.count * 2;
    this.#rest = new Float32Array(n);
    this.#off = new Float32Array(n);
    this.#vel = new Float32Array(n);
    this.#force = new Float32Array(n);
    this.#next = new Float32Array(n);
    this.instances = new Float32Array(this.count * STRIDE);
    for (let i = 0; i < this.count; i++) {
      this.#rest[i * 2] = x0 + (i % this.cols) * this.cell;
      this.#rest[i * 2 + 1] = y0 + Math.floor(i / this.cols) * this.cell;
    }
    this.#write();
  }

  /** One ring of light across the whole screen. It lights dots up and moves none of them. */
  wave(x: number, y: number): void { this.#wave = { x, y, age: 0 }; }

  shock(x: number, y: number, power = 1): void {
    this.#shocks.push({ x, y, age: 0, power, radius: 200 + 160 * power });
    if (this.#shocks.length > 6) this.#shocks.shift();
  }

  /** Advances by dt seconds. Returns false once everything is at rest, so the caller can stop drawing. */
  step(dt: number): boolean {
    const { cols, rows, count, cell, pointer: p } = this;
    const rest = this.#rest, off = this.#off, vel = this.#vel, force = this.#force, next = this.#next;
    const speed = Math.hypot(p.vx, p.vy);
    const drive = p.inside ? 5200 * Math.tanh(speed / 900) : 0;
    const ux = speed > 0.001 ? p.vx / speed : 0;
    const uy = speed > 0.001 ? p.vy / speed : 0;
    const gust = Math.max(-1, Math.min(1, this.wind / 3500)) * 2600;
    const band = cell * 1.4;

    for (const s of this.#shocks) s.age += dt;
    for (let i = 0; i < count; i++) {
      const k = i * 2;
      const rx = rest[k]!, ry = rest[k + 1]!;
      let ax = 0;
      let ay = gust === 0 ? 0 : -gust * (0.65 + 0.35 * Math.sin(rx * 0.011 + ry * 0.006));
      if (drive > 0) {
        const ex = rx + off[k]! - p.x, ey = ry + off[k + 1]! - p.y;
        const d = Math.hypot(ex, ey);
        if (d < RADIUS) {
          const w = smoother(1 - d / RADIUS) * drive;
          const inv = d > 0.001 ? 1 / d : 0;
          ax += w * (ux + ex * inv * 0.6);
          ay += w * (uy + ey * inv * 0.6);
        }
      }
      for (const s of this.#shocks) {
        const ex = rx - s.x, ey = ry - s.y;
        const d = Math.hypot(ex, ey);
        const front = s.age * TRAVEL;
        const u = (d - front) / band;
        if (Math.abs(u) > 3 || d < 0.001) continue;
        const push = 6000 * s.power * smoother(1 - front / s.radius) * Math.exp(-u * u) / d;
        ax += ex * push;
        ay += ey * push;
      }
      force[k] = ax;
      force[k + 1] = ay;
    }

    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    const row2 = cols * 2;
    for (let n = 0; n < steps; n++) {
      for (let r = 0, k = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          for (let axis = 0; axis < 2; axis++, k++) {
            const o = off[k]!, v = vel[k]!;
            let lo = -4 * o, lv = -4 * v;
            if (c > 0) { lo += off[k - 2]!; lv += vel[k - 2]!; }
            if (c < cols - 1) { lo += off[k + 2]!; lv += vel[k + 2]!; }
            if (r > 0) { lo += off[k - row2]!; lv += vel[k - row2]!; }
            if (r < rows - 1) { lo += off[k + row2]!; lv += vel[k + row2]!; }
            next[k] = v + (force[k]! - STIFFNESS * o - DAMPING * v + COUPLING * lo + VISCOSITY * lv) * h;
          }
        }
      }
      for (let k = 0; k < off.length; k++) {
        vel[k] = next[k]!;
        off[k] = off[k]! + next[k]! * h;
      }
    }

    this.#shocks = this.#shocks.filter((s) => s.age * TRAVEL < s.radius + band * 3);
    const fade = Math.exp(-dt / 0.08);
    p.vx *= fade;
    p.vy *= fade;
    this.wind *= fade;
    const want = p.inside ? 1 : 0;
    p.presence += (want - p.presence) * (1 - Math.exp(-dt / 0.2));
    this.#wave.age += dt;
    this.#write();
    return !this.#settled(want);
  }

  #settled(want: number): boolean {
    const p = this.pointer;
    if (this.#shocks.length || this.#waving()) return false;
    if (Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(this.wind) > 1 || Math.abs(want - p.presence) > 0.002) return false;
    for (let k = 0; k < this.#off.length; k++) {
      if (Math.abs(this.#off[k]!) > 0.02 || Math.abs(this.#vel[k]!) > 0.5) return false;
    }
    return true;
  }

  #waving(): boolean { return this.#wave.age < WAVE_SECONDS; }

  #write(): void {
    const p = this.pointer;
    const out = this.instances;
    const waving = this.#waving();
    const band = this.cell * 5;
    const front = (this.#wave.age / WAVE_SECONDS) * (this.#reach + band);
    for (let i = 0; i < this.count; i++) {
      const k = i * 2, t = i * STRIDE;
      const x = this.#rest[k]! + this.#off[k]!, y = this.#rest[k + 1]! + this.#off[k + 1]!;
      const vx = this.#vel[k]!, vy = this.#vel[k + 1]!;
      let energy = Math.min(1, Math.hypot(vx, vy) / 380 * 0.85 + Math.hypot(this.#off[k]!, this.#off[k + 1]!) / (this.cell * 2.2) * 0.35);
      if (p.presence > 0.001) {
        const d = Math.hypot(x - p.x, y - p.y);
        if (d < RADIUS) energy = Math.max(energy, smoother(1 - d / RADIUS) * 0.4 * p.presence);
      }
      if (waving) {
        const passed = (front - Math.hypot(this.#rest[k]! - this.#wave.x, this.#rest[k + 1]! - this.#wave.y)) / band;
        if (passed > 0 && passed < 1) energy = Math.max(energy, Math.sin(passed * Math.PI) * 0.7);
      }
      out[t] = x; out[t + 1] = y; out[t + 2] = vx; out[t + 3] = vy; out[t + 4] = energy; out[t + 5] = 1;
    }
  }
}
