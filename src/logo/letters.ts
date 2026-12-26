/**
 * The name, drawn from the Kernel's own tiles: SHAILENDRA over BHOSALE. The first S is the Kernel itself,
 * and the B under it is what the Kernel turns into on hover, so the initials stand on top of each other.
 * A letter is a 3x3 grid (the I is one column, the L two, or its empty corner would read as a space). A tile is a shape
 * filled with a pattern: solid, lines or dots. No DOM here.
 *
 * Every letter follows the Kernel's rules, so each could stand alone as a logo: lines run along the stroke and around
 * its bends without a break, and patterns stand on both sides of it, never all on one.
 */
import { BENDS, PATTERNS, bend, type Bend } from './bends';
import { FILLS, SHAPES, path, type Fill, type Shape as Basic } from './shapes';

export type Shape = Basic | Bend;

/** Every tile the name can show, once; letters refer to them by id. */
export const SHEET = [
  ...SHAPES.flatMap((s) => FILLS.map((f) => ({ id: `${s}-${f}`, d: path(s, f) }))),
  ...BENDS.flatMap((s) => PATTERNS.map((f) => ({ id: `${s}-${f}`, d: bend(s, f) }))),
];

/** How a tile is crossed: right, left, up, down, or around its corner, clockwise or against it. */
export type Way = 'r' | 'l' | 'u' | 'd' | 'c' | 'a';
/** core: the tile that lights up when the light arrives. step: its place on the stroke. */
export interface Cell { at: string; shape: Shape; fill: Fill; core: boolean; hot: boolean; step: number; way: Way }
export interface Letter { char: string; cols: number; cells: Cell[] }

/** The plan has two characters per tile, shape and fill. Shape: o square, i upright; 7 9 3 1 the rounded corner, as on a
 *  keypad; q e c z the same bends with the corner kept, as on a keyboard; x a diagonal, v and ^ its lower and upper half.
 *  Fill: # solid, = lines, : dots. An asterisk marks the tile that lights up, ! one that stays lit.
 *  The strokes say how the pen moves, tile by tile. A stroke that starts on a tile already drawn branches off there. */
type Plan = readonly [char: string, plan: string, ...strokes: string[]];
const A = ['20 10 00 01 02 12 22', '10 11'] as const;
const E = ['02 01 00 10 20 21 22', '10 11'] as const;
const L = ['00 10 20 21'] as const;
const S = ['11 10 00 01 02', '11 12 22 21 20'] as const;
const FIRST: readonly Plan[] = [
  ['S', '7# o= 9# / 1= o#! 9# / 1# o: 3=', ...S],
  ['H', 'i# .. i= / q= o:* c= / i= .. i#', '02 12 11 10 20', '12 22', '10 00'],
  ['A', '7= o= 9# / i= o:* i# / i# .. i=', ...A],
  ['I', 'i#* / i= / i:', '00 10 20'],
  ['L', 'i# .. / i= .. / 1= o#*', ...L],
  ['E', '7= o= o# / i= o#* .. / 1# o: o#', ...E],
  ['N', 'i# v= i: / i# x=* i# / i: ^= i#', '20 10 00 01 11 21 22 12 02'],
  ['D', 'i# o= 9= / i#* .. i= / i# o: 3#', '20 10 00 01 02 12 22 21'],
  ['R', 'i# o= 9= / i: o#* 3= / i= .. 9#', '20 10 00 01 02 12 11', '12 22'],
  ['A', '7# o= 9= / i: o#* i= / i# .. i#', ...A],
];
const LAST: readonly Plan[] = [
  ['B', 'i# o= 9# / i# o#! 9# / i# o: 3=', '11 10 00 01 02 12 22 21 20'],
  ['H', 'i= .. i# / z= o=* e= / i# .. i:', '00 10 11 12 22', '10 20', '12 02'],
  ['O', '7#* o= 9= / i: .. i: / 1= o= 3#', '00 01 02 12 22 21 20 10'],
  ['S', '7# o= 9# / 1= o#* 9# / 1# o: 3=', ...S],
  ['A', '7= o= 9# / i= o#* i: / i# .. i#', ...A],
  ['L', 'i#* .. / i= .. / 1= o:', ...L],
  ['E', '7# o: o# / i= o#* .. / 1= o= o#', ...E],
];
const SHAPE_OF: Record<string, Shape> = { o: 'sq', i: 'up', 7: 'tl', 9: 'tr', 3: 'br', 1: 'bl', q: 'btl', e: 'btr', c: 'bbr', z: 'bbl', x: 'di', v: 'lo', '^': 'hi' };
const FILL_OF: Record<string, Fill> = { '#': 'solid', '=': 'lines', ':': 'dots' };

/** The way from one tile to its neighbor. */
const toward = (from: string, to: string): Way =>
  to[0] === from[0] ? (to[1]! > from[1]! ? 'r' : 'l') : to[0]! > from[0]! ? 'd' : 'u';
/** Going round a corner clockwise, you enter it moving this way and leave it moving that way. */
const CLOCKWISE: Record<string, readonly [Way, Way]> = { tl: ['u', 'r'], tr: ['r', 'd'], br: ['d', 'l'], bl: ['l', 'u'] };

function wayThrough(shape: Shape, enter: Way | undefined, leave: Way | undefined): Way {
  if (shape === 'di' || shape === 'lo' || shape === 'hi') return 'd'; // along the slope, two thirds of the tile would stand empty halfway
  const round = CLOCKWISE[shape.slice(-2)];
  if (round && shape !== 'up' && shape !== 'sq') return enter === round[0] || leave === round[1] ? 'c' : 'a';
  // Lines slide along themselves where the stroke allows it.
  const along = [enter, leave].find((w) => w && (shape === 'up' ? 'ud' : 'lr').includes(w));
  return along ?? enter ?? leave ?? 'r';
}

const draw = ([char, plan, ...strokes]: Plan): Letter => {
  const rows = plan.split('/').map((r) => r.trim().split(/\s+/));
  const walk = new Map<string, { step: number; enter: Way | undefined; leave: Way | undefined }>();
  for (const stroke of strokes) {
    const path = stroke.split(' ');
    path.forEach((at, i) => {
      if (walk.has(at)) return;
      const from = path[i - 1], to = path[i + 1];
      walk.set(at, { step: from ? walk.get(from)!.step + 1 : 0, enter: from ? toward(from, at) : undefined, leave: to ? toward(at, to) : undefined });
    });
  }
  const cells = rows.flatMap((row, r) => row.flatMap((code, c) => {
    const shape = SHAPE_OF[code[0] ?? ''], fill = FILL_OF[code[1] ?? ''], at = `${r}${c}`, on = walk.get(at);
    if (!shape || !fill) return [];
    if (!on) throw new Error(`${char}: no stroke reaches tile ${at}`);
    return [{ at, shape, fill, core: code[2] === '*' || code[2] === '!', hot: code[2] === '!', step: on.step, way: wayThrough(shape, on.enter, on.leave) }];
  }));
  return { char, cols: rows[0]?.length ?? 0, cells };
};
export const FIRST_NAME: readonly Letter[] = FIRST.map(draw);
export const LAST_NAME: readonly Letter[] = LAST.map(draw);
