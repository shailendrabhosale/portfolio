// Redraws public/favicon.svg from the logo tiles: solid tiles, because stripes and dots blur at 16 px.
// Needs Node 22.18 or later, which reads TypeScript directly.
import { writeFileSync } from 'node:fs';
import { GAP, TILES, hotSquare, round2, solidTile } from '../src/logo/tiles.ts';

// In a tab the two mouths of the S closed up and it read as a block. Both tips give up this much of their height,
// in percent of a tile; nothing else differs from the logo.
const MOUTH = 18;
const far = 100 - GAP, size = far - GAP;
const reach = Math.sqrt(size ** 2 - MOUTH ** 2); // where the shortened tip meets its curve
const TIPS = {
  '02': `M${GAP} ${GAP}A${size} ${size} 0 0 1 ${round2(GAP + reach)} ${far - MOUTH}L${GAP} ${far - MOUTH}Z`,
  '20': `M${far} ${far}A${size} ${size} 0 0 1 ${round2(far - reach)} ${GAP + MOUTH}L${far} ${GAP + MOUTH}Z`,
};

const tile = (id, fill, d) => `<path transform="translate(${id[1] * 100} ${id[0] * 100})" fill="${fill}" d="${d}"/>`;
writeFileSync(new URL('../public/favicon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -40 380 380"><rect x="-40" y="-40" width="380" height="380" rx="56" fill="#0a0a0c"/>` +
  TILES.map((id) => tile(id, '#f2f2f0', TIPS[id] ?? solidTile(id))).join('') + tile('11', '#ff4b1f', hotSquare) + '</svg>\n');
