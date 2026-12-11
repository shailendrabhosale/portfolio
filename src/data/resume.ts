import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { profile } from './site';

/** The résumé link renders only when the file is actually in /public at build time. */
const publicDir = fileURLToPath(new URL('../../public/', import.meta.url));
export const resumeHref: string | null = existsSync(publicDir + profile.resumePath.replace(/^\//, ''))
  ? profile.resumePath
  : null;
