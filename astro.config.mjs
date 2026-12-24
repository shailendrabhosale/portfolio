// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// SITE_URL is the canonical origin used for canonical links, OG tags and the sitemap.
// The fallback is the final domain. Until shailu.is-a.dev is live, set the repo
// variable SITE_URL to the *.pages.dev hostname so canonical/OG links resolve.
const site = process.env.SITE_URL || 'https://shailu.is-a.dev';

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
  // Never inline small scripts either: script-src stays 'self' with no hashes to maintain.
  vite: { build: { assetsInlineLimit: 0 } },
  prefetch: false,
});
