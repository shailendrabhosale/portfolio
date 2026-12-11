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
- Résumé: `public/resume.pdf`. Replace the file to update it; the Résumé links appear only when it exists.
  Clear the author metadata first if Word filled in someone else's name (File → Info → Properties in Word).
- Link-preview image: `npm run og` (needs Python + Pillow) regenerates `public/og.png`.

### Add a project

Paste a new entry into the `projects` array in `src/data/projects.ts`. Array order is display order, and exactly one
entry may have `featured: true` (that one gets the case-study layout). Leave `decisions` as `[]` and `links` as `[]`
if you have none yet; empty sections are hidden.

```ts
{
  slug: 'url-shortener',            // unique, lowercase, used as the card's id
  name: 'URL Shortener',
  status: 'shipped',                // 'live' | 'in-progress' | 'shipped'
  statusNote: 'Deployed on Render · 40 tests in CI',
  summary: 'One sentence on what it is and who it is for.',
  problem: 'Two or three sentences on the hard part.',
  shipped: ['Only what is built and tested'],
  decisions: [{ title: 'Base62 over hashing', why: 'Short codes without collisions.' }],
  next: ['Planned work goes here, never in shipped'],
  stack: ['Java 21', 'Spring Boot 3', 'PostgreSQL'],
  links: [{ label: 'Code', href: 'https://github.com/shailendrabhosale/url-shortener' }],
},
```

Then run `npm run verify`. The tests fail on a duplicate slug, a non-https link, an empty `shipped` or `stack`,
or placeholder text, so a half-filled entry can't reach the live site.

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
   - Variables: `CF_PAGES_PROJECT=shailendra-bhosale`, `SITE_URL=https://shailendra-bhosale.pages.dev` until the domain below is live, then `https://shailu.is-a.dev`

After that every push to `main` runs the checks and deploys. Manual deploy from WSL:

```bash
npm run build
npx wrangler login
npx wrangler pages deploy dist --project-name=shailendra-bhosale --branch=main
```

## Custom domain: shailu.is-a.dev (free)

is-a.dev only accepts a site that is already live and has real content, so do this after the first deploy.

1. Fork `is-a-dev/register` and add `domains/shailu.json`:

   ```json
   {
     "owner": { "username": "shailendrabhosale", "email": "shailendraraje2003@gmail.com" },
     "records": { "CNAME": "shailendra-bhosale.pages.dev" }
   }
   ```

2. Open the PR yourself **keeping their PR template** (tick each box only once it is true, and put the live `*.pages.dev`
   link between the preview markers). is-a.dev does not accept AI-generated pull requests, so this step is yours.
3. After it merges, add `shailu.is-a.dev` as a custom domain on the Pages project. is-a.dev sits on the Public Suffix
   List, so use the Cloudflare API or the flow in docs.is-a.dev (Cloudflare Pages guide) if the dashboard refuses it.
4. Set the repo variable `SITE_URL=https://shailu.is-a.dev` and re-run the deploy so canonical, OG and sitemap URLs switch.

## Known, accepted

- `npm audit` reports moderate advisories in `css-what` via Astro's build-time SVG optimizer. It only runs on this repo's own SVGs at build time and nothing of it ships to the browser.
