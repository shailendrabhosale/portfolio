// Packs the built home page into one self-contained HTML file for a private preview.
// Usage: npm run build && node scripts/make-preview.mjs <out.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const out = process.argv[2];
if (!out) { console.error('usage: node scripts/make-preview.mjs <out.html>'); process.exit(1); }
const dist = new URL('../dist/', import.meta.url).pathname;
const site = 'https://shailu.is-a.dev';

const result = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    rollupOptions: { input: 'src/motion/main.ts', output: { format: 'es', codeSplitting: false } },
  },
});
const { output } = Array.isArray(result) ? result[0] : result;
const chunks = output.filter((o) => o.type === 'chunk');
if (chunks.length !== 1) throw new Error(`expected one chunk, got ${chunks.length}`);
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');

let html = readFileSync(`${dist}index.html`, 'utf8');
// Function replacements throughout: the inlined code contains `$&`, which a string would expand.
html = html
  .replace(/<link rel="stylesheet" href="(\/_astro\/[^"]+)"[^>]*>/g, (_, f) => `<style>${readFileSync(dist + f.slice(1), 'utf8')}</style>`)
  .replace(/<script type="module" src="[^"]+"><\/script>/g, '')
  .replace(/<script src="(\/_astro\/[^"]+)"><\/script>/g, (_, f) => `<script>${readFileSync(dist + f.slice(1), 'utf8')}</script>`)
  .replace(/<link rel="(?:icon|sitemap|canonical)"[^>]*>/g, '')
  .replace(/href="\/#/g, () => 'href="#')
  .replace(/href="\/"/g, () => 'href="#main"')
  .replace(/href="\/resume\.pdf"/g, () => `href="${site}/resume.pdf"`)
  .replace(/(<title>)[^<]*(<\/title>)/, (_, a, b) => `${a}Portfolio motion preview${b}<meta name="claude:search" content="Preview of a backend developer portfolio with a motion layer: a reactive dot-grid background, a decoding name, scroll reveals, lit cards and a chat message simulation you can run. An animated tile-built S logo and a switch for four color modes: light, dark, neon and terminal.">`)
  .replace('</body>', () => `<script type="module">${js}</script></body>`);

if (/(?:src|href)="\//.test(html)) throw new Error('a root-relative URL is left in the preview');
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KB`);
