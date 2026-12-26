/**
 * The Kernel logo: an S of eight tiles around one hot square, from the "Kernel logo motion" design.
 * Every tile is a 100x100 cell named row+column, cut into lanes that follow the S. Lanes are what slides.
 * No DOM: Astro uses this at build time and motion/logo.ts uses it in the browser.
 */
export type TileId = '00' | '01' | '02' | '10' | '12' | '20' | '21' | '22';
type Corner = 'tl' | 'tr' | 'br' | 'bl';
type Point = readonly [number, number];
/** u: 0 on the inside of the curve, 1 on the outside. d: the path. */
export interface Lane { u: number; d: string }

/** Rounded corner of each tile; null is a straight one. */
export const ROUND: Record<TileId, Corner | null> = {
  '00': 'tl', '01': null, '02': 'tr', '10': 'bl', '12': 'tr', '20': 'bl', '21': null, '22': 'br',
};
/** Order along the path: left arm up and over, right arm down and under. */
export const ARMS: readonly (readonly TileId[])[] = [['10', '00', '01', '02'], ['12', '22', '21', '20']];
export const TILES = Object.keys(ROUND) as TileId[];
/** The tiles that change when the S becomes a B. */
export const LEFT: readonly TileId[] = ['00', '10', '20'];
export const GAP = 3; // half the gutter, in percent of a tile
const S = 100 - 2 * GAP;

/** The point each corner tile turns around, in tile units. */
export const CENTRE: Record<Corner, Point> = { tl: [1, 1], tr: [0, 1], br: [0, 0], bl: [1, 0] };
const ENTRY: Record<Corner, Point> = { tl: [-1, 0], tr: [0, -1], br: [1, 0], bl: [0, 1] };
const EXIT: Record<Corner, Point> = { tl: [0, -1], tr: [1, 0], br: [0, 1], bl: [-1, 0] };

export const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
export const round2 = (v: number): number => +v.toFixed(2);

/** Point in a tile: r from the inner edge, a = 0..1 along the path. */
function at(id: TileId, r: number, a: number): Point {
  const k = ROUND[id];
  if (!k) return id === '01' ? [GAP + a * S, 100 - GAP - r] : [100 - GAP - a * S, GAP + r];
  const t = (a * Math.PI) / 2, e = ENTRY[k], x = EXIT[k], c = CENTRE[k];
  return [
    GAP + c[0] * S + r * (Math.cos(t) * e[0] + Math.sin(t) * x[0]),
    GAP + c[1] * S + r * (Math.cos(t) * e[1] + Math.sin(t) * x[1]),
  ];
}

/** Piece of a lane between radii v0 and v1. */
export function seg(id: TileId, v0: number, v1: number): string {
  const p = (r: number, a: number) => at(id, r, a).map(round2).join(' ');
  if (!ROUND[id]) return `M${p(v1, 0)}L${p(v1, 1)}L${p(v0, 1)}L${p(v0, 0)}Z`;
  const inner = v0 > 0.01 ? `A${round2(v0)} ${round2(v0)} 0 0 0 ${p(v0, 0)}Z` : 'Z';
  return `M${p(v1, 0)}A${round2(v1)} ${round2(v1)} 0 0 1 ${p(v1, 1)}L${p(v0, 1)}${inner}`;
}
const disc = ([x, y]: Point, r: number): string => {
  const d = round2(r), w = round2(2 * r);
  return `M${round2(x - r)} ${round2(y)}a${d} ${d} 0 1 1 ${w} 0a${d} ${d} 0 1 1 ${-w} 0Z`;
};

const solid = (id: TileId): Lane[] => {
  const p = S / 6;
  return range(6, (i) => ({ u: i / 5, d: seg(id, Math.max(0, i * p - 3), (i + 1) * p) }));
};
export const stripes = (id: TileId): Lane[] => {
  const n = 6, duty = 0.5;
  const p = S / (n - 1 + duty);
  return range(n, (i) => ({ u: i / (n - 1), d: seg(id, i * p, (i + duty) * p) }));
};
/** The dots of one ring, as [radius, 0..1 along it]. The first and the last stand half a step from the edge, on the
 *  rows of the tiles next door; the innermost ring is the one dot in the corner. */
export const ring = (r: number, step: number): (readonly [number, number])[] => {
  if (r < step) return [[step * Math.SQRT1_2, 0.5]];
  const n = Math.round((r * Math.PI) / 2 / step), from = Math.asin(step / 2 / r) / (Math.PI / 2);
  return range(n, (i) => [r, from + ((1 - 2 * from) * i) / (n - 1)] as const);
};
/** arc: dots keep their spacing around a corner instead of fanning out. */
export const dots = (id: TileId, arc = false): Lane[] => {
  const n = 5, size = 0.34;
  const p = S / n;
  return range(n, (j) => {
    const r = (j + 0.5) * p;
    if (!arc || !ROUND[id]) return { u: j / (n - 1), d: range(n, (i) => disc(at(id, r, (i + 0.5) / n), p * size)).join('') };
    return { u: j / (n - 1), d: ring(r, p).map(([q, a]) => disc(at(id, q, a), p * size)).join('') };
  });
};

const square = `M${GAP} ${GAP}H${100 - GAP}V${100 - GAP}H${GAP}Z`;
const SOLID: readonly TileId[] = ['00', '02', '12', '20'];

export const lanes = (id: TileId): Lane[] =>
  SOLID.includes(id) ? solid(id) : id === '21' ? dots(id) : stripes(id);
/** The finished tile as one path. */
export const flat = (id: TileId): string =>
  SOLID.includes(id) ? seg(id, 0, S) : lanes(id).map((l) => l.d).join('');
/** A left-column tile after the S has become a B. */
export const flatB = square;

/** All tiles solid: the shape that survives favicon size. */
export const solidTile = (id: TileId): string => seg(id, 0, S);
export const hotSquare = square;

/** FNV-1a with a final mix: the same name always gives the same mark. */
function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}
/** Four tiles for a project, one of them hot, chosen by its slug. */
export function projectMark(slug: string): { d: string; hot: boolean }[] {
  const hot = hash(`${slug}:hot`) % 4;
  const draw = [
    (id: TileId) => seg(id, 0, S),
    (id: TileId) => stripes(id).map((l) => l.d).join(''),
    (id: TileId) => dots(id, true).map((l) => l.d).join(''),
  ];
  let kind = hash(`${slug}:kind`);
  return range(4, (i) => {
    if (i === hot) return { d: square, hot: true };
    const id = TILES[hash(`${slug}:${i}`) % TILES.length] ?? '00';
    // Three tiles, three kinds: one solid, one striped, one dotted.
    return { d: (draw[kind++ % draw.length] ?? draw[0]!)(id), hot: false };
  });
}
