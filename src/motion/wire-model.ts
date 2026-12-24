/**
 * The line on the first screen: a message crosses a row of tiles, tiles fall out, and it still arrives once.
 *   a tile ahead is gone      the message brakes at the edge and goes on when the spare is in (reconnect)
 *   the tile under it falls   the same message starts again (retry)
 * Units are tiles and seconds. No DOM, so it is unit tested.
 */
const SPEED = 13;
const PICKUP = 26;
const BRAKE = 34;
export const MEND = 1.1; // until a spare tile is in
const REST = 0.7;        // between two messages

export type WireEvent = { type: 'send' | 'deliver' } | { type: 'pass' | 'break' | 'mend' | 'drop'; tile: number };

export class Wire {
  x = 0;
  flying = false;
  sent = 0;
  delivered = 0;
  resent = 0;
  #v = 0;
  #rest: number;
  #retry = false;
  #down = new Map<number, number>();

  readonly size: number;

  constructor(size: number, delay = REST) { this.size = size; this.#rest = delay; }

  /** Messages that are neither delivered nor still on their way. */
  get lost(): number { return this.sent - this.delivered - (this.flying || this.#retry ? 1 : 0); }
  isDown(tile: number): boolean { return this.#down.has(tile); }

  step(dt: number): WireEvent[] {
    const events: WireEvent[] = [];
    for (const [tile, left] of this.#down) {
      if (left > dt) this.#down.set(tile, left - dt);
      else { this.#down.delete(tile); events.push({ type: 'mend', tile }); }
    }
    if (!this.flying) {
      this.#rest -= dt;
      if (this.#rest > 0) return events;
      if (!this.#retry) this.sent++;
      this.#retry = false;
      this.flying = true;
      this.x = this.#v = 0;
      events.push({ type: 'send' }, { type: 'pass', tile: 0 });
      return events;
    }
    const from = Math.round(this.x);
    const end = this.#edge(from);
    const room = end - this.x;
    this.#v = room > 0 ? Math.min(SPEED, this.#v + PICKUP * dt, Math.sqrt(2 * BRAKE * room)) : 0;
    this.x = room > 0 ? Math.min(end, this.x + this.#v * dt) : this.x + room * Math.min(1, dt * 12); // back from the edge
    for (let tile = from + 1; tile <= Math.round(this.x); tile++) events.push({ type: 'pass', tile });
    if (this.x > this.size - 1.02) {
      this.delivered++;
      this.#land();
      events.push({ type: 'deliver' });
    }
    return events;
  }

  /** Knocks one tile out. The two ends hold. */
  break(tile: number): WireEvent[] {
    if (tile < 1 || tile > this.size - 2 || this.#down.has(tile)) return [];
    this.#down.set(tile, MEND);
    const events: WireEvent[] = [{ type: 'break', tile }];
    if (this.flying && Math.round(this.x) === tile) {
      this.resent++;
      this.#retry = true;
      this.#land();
      events.push({ type: 'drop', tile });
    }
    return events;
  }

  #land(): void { this.flying = false; this.#rest = REST; }
  /** The last tile the message can reach right now. */
  #edge(from: number): number {
    for (let tile = from + 1; tile < this.size; tile++) if (this.#down.has(tile)) return tile - 1;
    return this.size - 1;
  }
}
