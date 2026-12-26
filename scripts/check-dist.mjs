// Post-build guard: fails the build if the output breaks SEO, security or size rules.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { parseRedirects } from './serve-dist.mjs';

const dist = new URL('../dist/', import.meta.url).pathname;
const errors = [];
const fail = (m) => errors.push(m);

const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

if (!existsSync(dist)) { console.error('dist/ missing: run astro build first'); process.exit(1); }
const files = walk(dist);
const html = files.filter((f) => extname(f) === '.html');
const rel = (f) => f.slice(dist.length - 1);

for (const f of html) {
  const s = readFileSync(f, 'utf8');
  const name = rel(f);
  if (!/<html lang="en"/.test(s)) fail(`${name}: missing <html lang>`);
  if (!/<title>[^<]{10,70}<\/title>/.test(s)) fail(`${name}: title missing or not 10-70 chars`);
  const desc = s.match(/<meta name="description" content="([^"]*)"/);
  if (!desc || desc[1].length < 50 || desc[1].length > 170) fail(`${name}: meta description missing or not 50-170 chars`);
  if (!/<link rel="canonical" href="https:\/\//.test(s)) fail(`${name}: canonical must be absolute https`);
  for (const p of ['og:title', 'og:description', 'og:image', 'og:url']) {
    if (!new RegExp(`property="${p}" content="[^"]+"`).test(s)) fail(`${name}: missing ${p}`);
  }
  for (const [, attrs, body] of s.matchAll(/<script([^>]*)>(.*?)<\/script>/gs)) {
    if (attrs.includes('application/ld+json')) continue;
    if (body.trim() || !/ src="\/_astro\/[^"]+"/.test(attrs)) fail(`${name}: inline or third-party script found (CSP script-src 'self')`);
  }
  if (/<style[\s>]/.test(s) || / style="/.test(s)) fail(`${name}: inline style found (CSP style-src 'self')`);
  if (/TODO|lorem ipsum|undefined|\[object Object\]/i.test(s.replace(/<script type="application\/ld\+json">.*?<\/script>/s, '')))
    fail(`${name}: placeholder or broken text`);
  for (const m of s.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try { JSON.parse(m[1]); } catch { fail(`${name}: invalid JSON-LD`); }
  }
  for (const m of s.matchAll(/href="([^"]+)"/g)) {
    const h = m[1];
    if (h.startsWith('http://')) fail(`${name}: insecure link ${h}`);
    if (h === '#') fail(`${name}: bare # link`);
    if (h.startsWith('#') && !s.includes(`id="${h.slice(1)}"`)) fail(`${name}: anchor ${h} has no target`);
    if (h.startsWith('/') && !h.startsWith('//')) {
      const path = h.split('#')[0];
      const candidates = [join(dist, path), join(dist, path, 'index.html')];
      if (!candidates.some((c) => existsSync(c) && statSync(c).isFile())) fail(`${name}: broken internal link ${h}`);
    }
  }
  const ids = [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
  if (dup.length) fail(`${name}: duplicate ids ${[...new Set(dup)].join(', ')}`);
  if ((s.match(/<h1[\s>]/g) ?? []).length !== 1) fail(`${name}: must have exactly one <h1>`);
}

// The animation shorthand cannot carry a timeline: browsers drop the whole declaration.
for (const f of files.filter((p) => extname(p) === '.css')) {
  if (/animation:[^;}]*\b(scroll|view)\(/.test(readFileSync(f, 'utf8'))) fail(`${rel(f)}: scroll timeline inside the animation shorthand`);
}

for (const f of files.filter((p) => extname(p) === '.css')) {
  if (/url\(["']?data:font/.test(readFileSync(f, 'utf8'))) fail(`${rel(f)}: font inside the CSS (CSP font-src 'self' blocks it)`);
}

// Budgets (gzip): keep the page light enough for slow mobile networks.
const sizeOf = (ext) => files.filter((f) => extname(f) === ext).reduce((n, f) => n + gzipSync(readFileSync(f)).length, 0);
// Script: 12 KB for what every page loads, 21 KB with what loads once the page is idle: the two canvases and the message down the page.
const entry = [...new Set(html.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<script[^>]* src="(\/_astro\/[^"]+)"/g)].map((m) => m[1])))];
const first = entry.reduce((n, f) => n + gzipSync(readFileSync(join(dist, f))).length, 0);
if (first > 12_000) fail(`script loaded up front is ${first} B gzip, budget 12000 B`);
const budget = { '.js': 21_000, '.css': 12_000, '.html': 30_000 };
const report = {};
for (const [ext, max] of Object.entries(budget)) {
  const n = sizeOf(ext);
  report[ext] = `${(n / 1024).toFixed(1)} KB`;
  if (n > max) fail(`${ext} total ${n} B gzip exceeds budget ${max} B`);
}
for (const must of ['index.html', '404.html', 'robots.txt', 'sitemap-index.xml', '_headers', '_redirects', 'og.png', 'favicon.svg']) {
  if (!existsSync(join(dist, must))) fail(`missing ${must}`);
}

// A PDF in dist/ that the page never links to means the resume link broke.
for (const f of files.filter((p) => extname(p) === '.pdf')) {
  if (!readFileSync(join(dist, 'index.html'), 'utf8').includes(`href="${rel(f)}"`)) fail(`${rel(f)} is in dist/ but index.html does not link to it`);
}
if (existsSync(join(dist, '_redirects'))) {
  for (const { from, to } of parseRedirects(readFileSync(join(dist, '_redirects'), 'utf8'))) {
    if (!existsSync(join(dist, to))) fail(`_redirects: ${from} leads to ${to}, which does not exist`);
  }
}

if (errors.length) {
  console.error(`check-dist FAILED (${errors.length}):\n - ${errors.join('\n - ')}`);
  process.exit(1);
}
console.log(`check-dist OK · ${html.length} pages · gzip ${JSON.stringify(report)}`);
