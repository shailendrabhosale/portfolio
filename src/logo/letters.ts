/**
 * The name, drawn from the Kernel's own tiles: SHAILENDRA over BHOSALE. The first S is the Kernel itself,
 * and the B under it is what the Kernel turns into on hover, so the initials stand on top of each other.
 * A letter is a 3x3 grid (the I is one column, the L two, or its empty corner would read as a space). A tile is a shape
 * filled with a pattern: solid, lines or dots. No DOM here.
 *
 * Every letter follows the Kernel's rules, so each could stand alone as a logo: lines run along the stroke and around
 * its bends without a break, solid tiles hold the shape, and a single dotted tile (at most) lets some air in.
 */
import { SHAPES, fillsOf, path, type Fill, type Shape } from './shapes';

/** Every tile the name can show, once; letters refer to them by id. */
export const SHEET = SHAPES.flatMap((s) => fillsOf(s).map((f) => ({ id: `${s}-${f}`, d: path(s, f) })));

export interface Cell { at: string; shape: Shape; fill: Fill; core: boolean; hot: boolean }
export interface Letter { char: string; cols: number; cells: Cell[] }

/** Two characters per tile: shape (o square, i upright, 7 9 3 1 the rounded corner as on a keypad,
 *  v and ^ the halves below and above a falling diagonal) and
 *  fill (# solid, = lines, : dots). An asterisk marks the tile that lights up, ! one that stays lit. */
const FIRST: readonly [string, string][] = [
  ['H', 'i# .. i: / i# o#* i= / i# .. i='],
  ['A', '7= o= 9# / i= o#* i# / i: .. i#'],
  ['I', 'i#* / i= / i:'],
  ['L', 'i# .. / i= .. / 1= o#*'],
  ['E', '7= o= o# / i= o#* .. / 1# o: o#'],
  ['N', 'i# v# i# / i= o#* i: / i= ^# i#'],
  ['D', 'i# o= 9= / i#* .. i= / i# o: 3#'],
  ['R', 'i# o= 9= / i# o#* 3# / i: .. 9#'],
  ['A', '7# o= 9= / i# o:* i= / i# .. i#'],
];
/** The S is the Kernel without its hot square: when the light reaches it, it becomes the logo. */
const LAST: readonly [string, string][] = [
  ['B', 'i# o= 9# / i# o#! 9# / i# o: 3='],
  ['H', 'i= .. i# / i= o#* i# / i: .. i#'],
  ['O', '7# o= 9= / i: .. i=* / 1# o# 3#'],
  ['S', '7# o= 9# / 1= o#* 9# / 1# o: 3='],
  ['A', '7= o= 9# / i= o#* i: / i# .. i#'],
  ['L', 'i# .. / i=* .. / 1= o:'],
  ['E', '7# o: o# / i= o#* .. / 1= o= o#'],
];
const SHAPE_OF: Record<string, Shape> = { o: 'sq', i: 'up', 7: 'tl', 9: 'tr', 3: 'br', 1: 'bl', v: 'lo', '^': 'hi' };
const FILL_OF: Record<string, Fill> = { '#': 'solid', '=': 'lines', ':': 'dots' };

const draw = ([char, plan]: readonly [string, string]): Letter => {
  const rows = plan.split('/').map((r) => r.trim().split(/\s+/));
  const cells = rows.flatMap((row, r) => row.flatMap((code, c) => {
    const shape = SHAPE_OF[code[0] ?? ''];
    const fill = FILL_OF[code[1] ?? ''];
    return shape && fill ? [{ at: `${r}${c}`, shape, fill, core: code[2] === '*' || code[2] === '!', hot: code[2] === '!' }] : [];
  }));
  return { char, cols: rows[0]?.length ?? 0, cells };
};
export const FIRST_NAME: readonly Letter[] = FIRST.map(draw);
export const LAST_NAME: readonly Letter[] = LAST.map(draw);
