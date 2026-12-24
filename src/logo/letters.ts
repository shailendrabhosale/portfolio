/**
 * The rest of the name, drawn from the Kernel's own tiles: SHAILENDRA. The S is the Kernel itself.
 * A letter is a 3x3 grid (the I is one column). A tile is a shape, a square or one rounded corner,
 * filled with a pattern: solid, lines or dots. No DOM here.
 */
import { GAP, dots, range, round2, seg, stripes, type TileId } from './tiles';

export type Shape = 'sq' | 'up' | 'tl' | 'tr' | 'br' | 'bl';
export type Fill = 'solid' | 'lines' | 'dots';
export const FILLS: readonly Fill[] = ['solid', 'lines', 'dots'];
const SHAPES: readonly Shape[] = ['sq', 'up', 'tl', 'tr', 'br', 'bl'];
const CORNER: Partial<Record<Shape, TileId>> = { tl: '00', tr: '02', br: '22', bl: '10' };

const S = 100 - 2 * GAP;
const upright = `M${GAP} ${GAP}H${100 - GAP}V${100 - GAP}H${GAP}Z`;
/** Six upright lines, spaced like the Kernel's stripes. */
const columns = (): string => {
  const p = S / 5.5;
  return range(6, (i) => `M${round2(GAP + i * p)} ${GAP}h${round2(p / 2)}v${S}h${round2(-p / 2)}Z`).join('');
};

export function path(shape: Shape, fill: Fill): string {
  const id = CORNER[shape] ?? '01';
  if (fill === 'solid') return CORNER[shape] ? seg(id, 0, S) : upright;
  if (fill === 'dots') return dots(id, true).map((l) => l.d).join('');
  return shape === 'up' ? columns() : stripes(id).map((l) => l.d).join('');
}
/** Every tile the name can show, once; letters refer to them by id. */
export const SHEET = SHAPES.flatMap((s) => FILLS.map((f) => ({ id: `${s}-${f}`, d: path(s, f) })));

export interface Cell { at: string; shape: Shape; fill: Fill; core: boolean }
export interface Letter { char: string; cols: number; cells: Cell[] }

/** Two characters per tile: shape (o square, i upright, 7 9 3 1 the rounded corner as on a keypad) and
 *  fill (# solid, = lines, : dots). An asterisk marks the tile that lights up. */
const DRAWN: readonly [string, string][] = [
  ['H', 'i# .. i= / o# o#* o# / i: .. i#'],
  ['A', '7# o= 9# / i# o:* i# / i= .. i#'],
  ['I', 'o#* / i= / o#'],
  ['L', 'i# .. .. / i: .. .. / 1# o=* o#'],
  ['E', 'i# o# o# / i# o=* .. / i: o# o#'],
  ['N', 'i# o#* 9# / i= .. i# / i: .. i#'],
  ['D', 'i# o= 9# / i#* .. i: / i= o# 3#'],
  ['R', 'i# o# 9= / i# o:* 3# / i= .. 9#'],
  ['A', '7= o# 9# / i# o=* i# / i# .. i:'],
];
const SHAPE_OF: Record<string, Shape> = { o: 'sq', i: 'up', 7: 'tl', 9: 'tr', 3: 'br', 1: 'bl' };
const FILL_OF: Record<string, Fill> = { '#': 'solid', '=': 'lines', ':': 'dots' };

export const LETTERS: readonly Letter[] = DRAWN.map(([char, plan]) => {
  const rows = plan.split('/').map((r) => r.trim().split(/\s+/));
  const cells = rows.flatMap((row, r) => row.flatMap((code, c) => {
    const shape = SHAPE_OF[code[0] ?? ''];
    const fill = FILL_OF[code[1] ?? ''];
    return shape && fill ? [{ at: `${r}${c}`, shape, fill, core: code[2] === '*' }] : [];
  }));
  return { char, cols: rows[0]?.length ?? 0, cells };
});
