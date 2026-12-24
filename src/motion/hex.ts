/** "#rgb" or "#rrggbb" (minifiers shorten) to three numbers from 0 to 1. Gray for anything else. */
export function parseHex(value: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (!m) return [0.5, 0.5, 0.5];
  const hex = m.length === 3 ? m.replace(/./g, '$&$&') : m;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}
