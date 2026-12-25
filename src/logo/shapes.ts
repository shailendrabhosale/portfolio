/** One tile as a path: a square, one rounded corner or half a square, filled with a pattern. No DOM here. */
import { GAP, dots, range, round2, seg, stripes, type TileId } from './tiles';

export type Shape = 'sq' | 'up' | 'tl' | 'tr' | 'br' | 'bl' | 'lo' | 'hi';
export type Fill = 'solid' | 'lines' | 'dots';
export const FILLS: readonly Fill[] = ['solid', 'lines', 'dots'];
export const SHAPES: readonly Shape[] = ['sq', 'up', 'tl', 'tr', 'br', 'bl', 'lo', 'hi'];
/** The halves below and above a falling diagonal. Only the N needs them, and only solid. */
const HALF: Partial<Record<Shape, string>> = { lo: `M${GAP} ${GAP}L${100 - GAP} ${100 - GAP}H${GAP}Z`, hi: `M${GAP} ${GAP}H${100 - GAP}V${100 - GAP}Z` };
export const fillsOf = (shape: Shape): readonly Fill[] => (HALF[shape] ? ['solid'] : FILLS);
const CORNER: Partial<Record<Shape, TileId>> = { tl: '00', tr: '02', br: '22', bl: '10' };

const S = 100 - 2 * GAP;
const upright = `M${GAP} ${GAP}H${100 - GAP}V${100 - GAP}H${GAP}Z`;
/** Six upright lines, spaced like the Kernel's stripes. */
const columns = (): string => {
  const p = S / 5.5;
  return range(6, (i) => `M${round2(GAP + i * p)} ${GAP}h${round2(p / 2)}v${S}h${round2(-p / 2)}Z`).join('');
};

export function path(shape: Shape, fill: Fill): string {
  const half = HALF[shape];
  if (half) return half;
  const id = CORNER[shape] ?? '01';
  if (fill === 'solid') return CORNER[shape] ? seg(id, 0, S) : upright;
  if (fill === 'dots') return dots(id, true).map((l) => l.d).join('');
  return shape === 'up' ? columns() : stripes(id).map((l) => l.d).join('');
}
