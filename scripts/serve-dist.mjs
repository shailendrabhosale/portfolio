// Serves dist/ with the real headers and redirects from dist/_headers and dist/_redirects, so browser tests
// run under the live CSP.
// Usage: node scripts/serve-dist.mjs [port]
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
};

/** Cloudflare Pages format: a path line, then indented "Name: value" or "! Name" lines. */
export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { rules.push({ path: line.trim(), set: [], drop: [] }); continue; }
    const rule = rules.at(-1);
    const entry = line.trim();
    if (entry.startsWith('!')) rule?.drop.push(entry.slice(1).trim().toLowerCase());
    else rule?.set.push([entry.slice(0, entry.indexOf(':')).trim().toLowerCase(), entry.slice(entry.indexOf(':') + 1).trim()]);
  }
  return rules;
}

/** Cloudflare Pages format: "from to status", exact paths only here. */
export function parseRedirects(text) {
  return text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [from, to, status = '302'] = l.split(/\s+/);
    return { from, to, status: Number(status) };
  });
}

export function headersFor(rules, path) {
  const out = {};
  for (const rule of rules) {
    const hit = rule.path.endsWith('*') ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path;
    if (!hit) continue;
    for (const [k, v] of rule.set) out[k] = v;
    for (const k of rule.drop) delete out[k];
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4173);
  const rules = parseHeaders(readFileSync(join(dist, '_headers'), 'utf8'));
  const redirects = parseRedirects(readFileSync(join(dist, '_redirects'), 'utf8'));
  createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const moved = redirects.find((r) => r.from === path); // Pages applies redirects before files and headers
    if (moved) {
      res.writeHead(moved.status, { location: moved.to });
      res.end();
      return;
    }
    let file = join(dist, normalize(path));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    const found = file.startsWith(dist) && existsSync(file) && !/_(headers|redirects)$/.test(file);
    if (!found) file = join(dist, '404.html');
    const headers = headersFor(rules, path);
    // This server speaks plain http, and WebKit would rewrite its own files to https.
    if (headers['content-security-policy']) headers['content-security-policy'] = headers['content-security-policy'].replace(/;?\s*upgrade-insecure-requests/, '');
    res.writeHead(found ? 200 : 404, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers });
    res.end(readFileSync(file));
  }).listen(port, '127.0.0.1', () => console.log(`dist on http://127.0.0.1:${port}`));
}
