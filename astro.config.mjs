// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// SITE_URL is the canonical origin used for canonical links, OG tags and the sitemap.
// Set it in CI (repo variable) once the final domain is known; the fallback is the
// default Cloudflare Pages hostname for the project.
const site = process.env.SITE_URL ?? 'https://shailendra-bhosale.pages.dev';

export default defineConfig({
  site,
  trailingSlash: 'ignore',
  integrations: [sitemap({ filter: (page) => !page.includes('/404') })],
  build: {
    // Never inline CSS: lets the CSP keep style-src 'self' with no 'unsafe-inline'.
    inlineStylesheets: 'never',
    format: 'directory',
  },
  compressHTML: true,
  prefetch: false,
});
