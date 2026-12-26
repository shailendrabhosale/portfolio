/** Tiles that only the name needs, on top of shapes.ts. They are drawn at build time and never reach the browser as
 *  code: import this from letters.ts only. */
import { CENTRE, GAP, range, ring, round2 } from './tiles';

type Corner = 'tl' | 'tr' | 'br' | 'bl';
type Pattern = 'lines' | 'dots';
/** btl to bbl: a bend like the rounded corners, but its lines run on into the corner, so the tile stays a full square.
 *  di: a falling diagonal; lo, hi: the half below it and above it. */
export type Bend = `b${Corner}` | 'di' | 'lo' | 'hi';
export const BENDS: readonly Bend[] = ['btl', 'btr', 'bbr', 'bbl', 'di', 'lo', 'hi'];
/** Solid, they would be plain squares or lose the N its stripes. */
export const PATTERNS: readonly Pattern[] = ['lines', 'dots'];

const S = 100 - 2 * GAP;
const FAR = 100 - GAP;
const PITCH = S / 5.5;    // from one line to the next, as in the Kernel's stripes
const DOT = S / 5;        // from one dot to the next
const disc = (x: number, y: number): string => {
  const r = round2(DOT * 0.34), w = round2(2 * r);
  return `M${round2(x - r)} ${round2(y)}a${r} ${r} 0 1 1 ${w} 0a${r} ${r} 0 1 1 ${-w} 0Z`;
};

/** Rings around the inner corner, cut by the square instead of ending in a quarter circle. */
function round(corner: Corner, fill: Pattern): string {
  const [cx, cy] = CENTRE[corner];
  const at = (r: number, t: number): readonly [number, number] => [cx ? FAR - r * Math.cos(t) : GAP + r * Math.cos(t), cy ? FAR - r * Math.sin(t) : GAP + r * Math.sin(t)];
  const p = (r: number, t: number) => at(r, t).map(round2).join(' ');
  const reach = S * Math.SQRT2;
  if (fill === 'dots') {
    return range(7, (j) => {
      const r = (j + 0.5) * DOT, n = Math.round((r * Math.PI) / 2 / DOT);
      const spots = r < S ? ring(r, DOT) : range(n, (i) => [r, (i + 0.5) / n] as const);
      return spots.map(([q, a]) => at(q, (a * Math.PI) / 2))
        .filter(([x, y]) => r < S || Math.min(x, y, 100 - x, 100 - y) > GAP + DOT * 0.34).map(([x, y]) => disc(x, y)).join('');
    }).join('') + disc(cx ? GAP + DOT / 2 : FAR - DOT / 2, cy ? GAP + DOT / 2 : FAR - DOT / 2);
  }
  const turn = cx === cy ? 1 : 0;
  const ends = (r: number): readonly [number, number] => (r <= S ? [0, Math.PI / 2] : [Math.acos(S / r), Math.asin(S / r)]);
  return range(8, (i) => {
    const a = i * PITCH, b = Math.min((i + 0.5) * PITCH, reach);
    const [a0, a1] = ends(a), [b0, b1] = ends(b);
    const inner = a > 0 ? `A${round2(a)} ${round2(a)} 0 0 ${1 - turn} ${p(a, a0)}` : '';
    return `M${p(b, b0)}A${round2(b)} ${round2(b)} 0 0 ${turn} ${p(b, b1)}L${p(a, a1)}${inner}Z`;
  }).join('');
}

/** Falling lines at 45 degrees. They repeat every 25, so they meet from tile to tile. */
function diagonal(shape: Bend, fill: Pattern): string {
  const [from, to] = shape === 'lo' ? [-4, 0] : shape === 'hi' ? [0, 4] : [-4, 4];
  if (fill === 'dots') {
    return range(25, (i) => [i % 5, Math.floor(i / 5)] as const).filter(([x, y]) => (shape !== 'lo' || x <= y) && (shape !== 'hi' || x >= y))
      .map(([x, y]) => disc(GAP + (x + 0.5) * DOT, GAP + (y + 0.5) * DOT)).join('');
  }
  return range(to - from + 1, (i) => {
    const lo = Math.max((from + i) * 25 - 6.25, -S), hi = Math.min((from + i) * 25 + 6.25, S); // the line covers lo < x - y < hi
    const start = (d: number) => [GAP + Math.max(d, 0), GAP + Math.max(-d, 0)], end = (d: number) => [FAR + Math.min(d, 0), FAR + Math.min(-d, 0)];
    const middle = lo < 0 && hi > 0;    // this one runs from corner to corner
    return `M${[start(lo), ...(middle ? [[GAP, GAP]] : []), start(hi), end(hi), ...(middle ? [[FAR, FAR]] : []), end(lo)].map((q) => q.map(round2).join(' ')).join('L')}Z`;
  }).join('');
}

export function bend(shape: Bend, fill: Pattern): string {
  if (shape === 'di' || shape === 'lo' || shape === 'hi') return diagonal(shape, fill);
  return round(shape.slice(1) as Corner, fill);
}
