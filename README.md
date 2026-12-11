# Portfolio · Shailendra Bhosale

Static portfolio for backend / SDE-1 roles. Astro 7, zero client JavaScript, strict CSP,
deployed to Cloudflare Pages from GitHub Actions.

| Check | Where |
|---|---|
| Types (`astro check`) | CI + deploy |
| Content rules (Vitest: one featured project, https only, no placeholders) | `tests/data.test.ts` |
| Output rules (meta/OG/canonical, no inline script or style, anchors resolve, one `<h1>`, size budgets) | `scripts/check-dist.mjs`, runs after every build |
| Lighthouse: performance ≥ 0.95, accessibility and SEO = 1.00 | `lighthouserc.json`, CI |

## Edit content

Everything personal lives in three files; components never hold content.

- `src/data/site.ts`: name, links, email, LinkedIn, education. A `null` field is hidden, never shown as a placeholder.
- `src/data/projects.ts`: projects. Rule: `shipped` holds only what is built and tested; plans go in `next`.
- `src/data/skills.ts`: skill groups.
- Résumé: drop the PDF at `public/resume.pdf`. The Résumé links appear only when that file exists.
- Link-preview image: `npm run og` (needs Python + Pillow) regenerates `public/og.png`.

## Run locally (WSL Ubuntu)

Keep the repo on the Linux filesystem (`~/code`), not `/mnt/c` or `/mnt/d`: file IO there is several times slower.

```bash
# Node 22 via nvm (skip if `node -v` already prints v22+)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc && nvm install 22

mkdir -p ~/code && cd ~/code
git clone https://github.com/shailendrabhosale/portfolio.git && cd portfolio
npm ci
npm run dev                 # http://localhost:4321, hot reload
npm run verify              # astro check + tests + build + dist checks
npm run preview             # serve the production build
```

## Deploy (Cloudflare Pages, free plan)

One-time setup:

1. Cloudflare dashboard → Workers & Pages → Create → Pages → **Direct Upload**, project name e.g. `shailendra-bhosale`
   (this becomes `https://shailendra-bhosale.pages.dev`).
2. My Profile → API Tokens → Create token → Custom: **Account → Cloudflare Pages → Edit**, scoped to your account.
3. GitHub repo → Settings → Secrets and variables → Actions:
   - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (Workers & Pages overview, right sidebar)
   - Variables: `CF_PAGES_PROJECT=shailendra-bhosale`, `SITE_URL=https://shailendra-bhosale.pages.dev` (change when the domain is final)

After that every push to `main` runs the checks and deploys. Manual deploy from WSL:

```bash
npm run build
npx wrangler login
npx wrangler pages deploy dist --project-name=shailendra-bhosale --branch=main
```

## Custom domain

- Free: `<name>.is-a.dev` (developer portfolios only). Open a PR to `is-a-dev/register` adding `domains/<name>.json`
  with `"CNAME": "shailendra-bhosale.pages.dev"`, then add the domain to the Pages project (see docs.is-a.dev → Cloudflare Pages guide).
- Paid: any domain; add it under the Pages project → Custom domains. Update `SITE_URL` either way.

## Known, accepted

- `npm audit` reports moderate advisories in `css-what` via Astro's build-time SVG optimizer. It only runs on this repo's own SVGs at build time and nothing of it ships to the browser.
