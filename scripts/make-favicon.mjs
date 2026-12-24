// Redraws public/favicon.svg from the logo tiles: solid tiles, because stripes and dots blur at 16 px.
// Needs Node 22.18 or later, which reads TypeScript directly.
import { writeFileSync } from 'node:fs';
import { TILES, hotSquare, solidTile } from '../src/logo/tiles.ts';

const tile = (id, fill, d) => `<path transform="translate(${id[1] * 100} ${id[0] * 100})" fill="${fill}" d="${d}"/>`;
writeFileSync(new URL('../public/favicon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -40 380 380"><rect x="-40" y="-40" width="380" height="380" rx="56" fill="#0a0a0c"/>` +
  TILES.map((id) => tile(id, '#f2f2f0', solidTile(id))).join('') + tile('11', '#ff4b1f', hotSquare) + '</svg>\n');
