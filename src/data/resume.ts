import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { profile } from './site';

/**
 * The résumé link renders only when the file is actually in /public at build time.
 * Resolved from the project root (npm scripts always run there): import.meta.url
 * points into the bundled build output, not src/, once Astro prerenders.
 */
const file = join(process.cwd(), 'public', profile.resumePath.replace(/^\//, ''));
export const resumeHref: string | null = existsSync(file) ? profile.resumePath : null;
