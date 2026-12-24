/**
 * The name, drawn from the Kernel's own tiles: SHAILENDRA over BHOSALE. The first S is the Kernel itself,
 * and the B under it is what the Kernel turns into on hover, so the initials stand on top of each other.
 * A letter is a 3x3 grid (the I is one column, the L two, or its empty corner would read as a space). A tile is a shape, a square or one rounded corner,
 * filled with a pattern: solid, lines or dots. No DOM here.
 */
import { FILLS, SHAPES, path, type Fill, type Shape } from './shapes';

/** Every tile the name can show, once; letters refer to them by id. */
export const SHEET = SHAPES.flatMap((s) => FILLS.map((f) => ({ id: `${s}-${f}`, d: path(s, f) })));

export interface Cell { at: string; shape: Shape; fill: Fill; core: boolean; hot: boolean }
export interface Letter { char: string; cols: number; cells: Cell[] }

/** Two characters per tile: shape (o square, i upright, 7 9 3 1 the rounded corner as on a keypad) and
 *  fill (# solid, = lines, : dots). An asterisk marks the tile that lights up, ! one that stays lit. */
const FIRST: readonly [string, string][] = [
  ['H', 'i# .. i= / o# o#* o# / i: .. i#'],
  ['A', '7# o= 9# / i# o:* i# / i= .. i#'],
  ['I', 'o#* / i= / o#'],
  ['L', 'i# .. / i: .. / 1# o=*'],
  ['E', 'i# o# o# / i# o=* .. / i: o# o#'],
  ['N', 'i# o#* 9# / i= .. i# / i: .. i#'],
  ['D', 'i# o= 9# / i#* .. i: / i= o# 3#'],
  ['R', 'i# o# 9= / i# o:* 3# / i= .. 9#'],
  ['A', '7= o# 9# / i# o=* i# / i# .. i:'],
];
const LAST: readonly [string, string][] = [
  ['B', 'i# o= 9# / i# o#! 9# / i# o: 3='],
  ['H', 'i= .. i# / o# o=* o# / i# .. i:'],
  ['O', '7# o# 9= / i: .. i#* / 1# o= 3#'],
  ['S', '7# o: 9# / 1= o#* 9# / 1# o= 3#'],
  ['A', '7# o= 9# / i# o#* i: / i# .. i='],
  ['L', 'i# .. / i=* .. / 1# o:'],
  ['E', 'i# o# o# / i# o=* .. / i= o# o#'],
];
const SHAPE_OF: Record<string, Shape> = { o: 'sq', i: 'up', 7: 'tl', 9: 'tr', 3: 'br', 1: 'bl' };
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
