/** The way of the message down the page. It comes out of the last letter, goes to the margin, runs down beside the
 *  text and calls at every command's square; the last stop is the big logo. Only right angles, like the messages on
 *  the first screen. Units are pixels on the page. No DOM: unit tested. */
export interface Spot { x: number; y: number }
/** `leave`: once the reader's line is past this, the message moves on. */
export interface Stop extends Spot { leave: number }

const RISE = 22; // it turns in this far above a command, where nothing is written

export class Way {
  readonly points: Spot[] = [];
  readonly at: number[] = [];      // how far along the way each point is
  readonly docks: number[] = [];   // how far along the stops are
  /** Where it has left the name and reached the margin. */
  readonly out: number;
  #stops: readonly Stop[];
  #legs: { s: number; y: number }[] = []; // where a stretch down the margin starts
  #over: boolean;

  constructor(from: Spot, under: number, margin: number, stops: readonly Stop[], end: Spot) {
    this.#stops = stops;
    this.#go(from.x, from.y);
    this.#go(from.x, under);
    this.#go(margin, under);
    this.out = this.length;
    this.#legs.push({ s: this.length, y: under });
    for (const stop of stops) {
      const top = stop.y - RISE;
      this.#go(margin, top);
      this.#go(stop.x, top);
      this.#go(stop.x, stop.y);
      this.docks.push(this.length);
      this.#go(stop.x, top);
      if (stop === stops.at(-1)) break;
      this.#go(margin, top);
      this.#legs.push({ s: this.length, y: top });
    }
    // The logo stands beside the last stop, or under its text on a narrow screen: then back to the margin first.
    const last = stops.at(-1);
    this.#over = !last || end.x > last.x + 200;
    if (last && !this.#over) {
      this.#go(margin, last.y - RISE);
      this.#legs.push({ s: this.length, y: last.y - RISE });
      this.#go(margin, end.y);
    } else this.#go(end.x, this.points.at(-1)!.y);
    this.#go(end.x, end.y);
  }

  get length(): number { return this.at.at(-1) ?? 0; }

  #go(x: number, y: number): void {
    const p = this.points.at(-1);
    this.at.push(p ? this.length + Math.abs(x - p.x) + Math.abs(y - p.y) : 0);
    this.points.push({ x, y });
  }

  /** The place this far along. */
  place(s: number): Spot {
    let i = this.at.findIndex((v) => v > s) - 1;
    if (i < -1) return this.points.at(-1)!;
    i = Math.max(0, i);
    const a = this.points[i]!, b = this.points[i + 1]!, t = (s - this.at[i]!) / (this.at[i + 1]! - this.at[i]!);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** How far along it belongs when the reader is at `line`. */
  goal(line: number, atEnd = false): number {
    if (atEnd) return this.length;
    if (line <= this.#legs[0]!.y) return 0;
    for (const [i, stop] of this.#stops.entries()) {
      const leg = this.#legs[i]!;
      if (line < stop.y - RISE) return leg.s + Math.max(0, line - leg.y);
      if (line < stop.leave) return this.docks[i]!;
    }
    const leg = this.#legs[this.#stops.length], end = this.points.at(-1)!;
    return this.#over || !leg || line >= end.y ? this.length : leg.s + Math.max(0, line - leg.y);
  }
}
