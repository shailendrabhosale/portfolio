# Portfolio · Shailendra Bhosale

Static portfolio for backend / SDE-1 roles. Astro 7, a motion layer under 21 KB gzip (12 KB of it up front), strict CSP,
deployed to Cloudflare Pages from GitHub Actions.

| Check | Where |
|---|---|
| Types (`astro check`) | CI + deploy |
| Content rules (Vitest: one featured project, https only, no placeholders) | `tests/data.test.ts` |
| Output rules (meta/OG/canonical, no inline or third-party script, no inline style, anchors resolve, one `<h1>`, size budgets) | `scripts/check-dist.mjs`, runs after every build |
| Browsers: Chrome, Firefox, Safari, Android and iPhone sizes, four modes, axe, no-JS, under the real CSP | `e2e/`, CI; screenshots are saved on each run |
| Lighthouse: performance ≥ 0.95, accessibility and SEO = 1.00 | `lighthouserc.json`, CI |

## Color modes

Light, dark, neon and terminal. Every palette is one block of tokens in `src/styles/modes.css`; edit the hex values there
and the page, the logo, the switch's samples and the dot grid all follow. `tests/modes.test.ts` fails on text below 4.5:1.
A first visit is dark, whatever the system says. A choice is saved in the browser, and `src/motion/first-paint.js` applies it before
the first paint. It is a small blocking file, not an inline script, because the CSP allows no inline code.

## Logo

The Kernel S is drawn from code in `src/logo/tiles.ts`.
It plays once per visit (in the name on the home page, in the header elsewhere), once in the contact section, and
slides from S to B on hover in both places outside the name. The whole name uses the same tiles, S included:
`src/logo/letters.ts` holds one line per letter, its tiles and the strokes that write it; `bends.ts` draws the extra
tiles for H and N. Timing: `T` in `src/motion/logo.ts` and `src/motion/headline.ts`. Project marks are four of its tiles, chosen by the slug. `node scripts/make-favicon.mjs` redraws the favicon.

## Motion

`src/motion/` is an optional layer: the page is complete without it. `main.ts` starts everything and one
`AbortController` stops it. The visitor's toggle (header, under the name on phones, footer) wins over the OS reduced-motion setting.

| Effect | File |
|---|---|
| Dot grid that reacts to pointer, clicks, scrolling and the diagram | `backdrop.ts`, `grid-sim.ts` |
| The name in tiles, lit from the Kernel's square | `headline.ts`, drawn by `src/logo/letters.ts` |
| Blocks rising in on first view | `reveal.ts` |
| Light on cards, magnetic buttons (mouse only) | `pointer.ts` |
| ChatConnect "send a message" simulation | `flow-model.ts`, `flow.ts` |
| The message that leads down the page: way and stops | `src/motion/courier.ts`, tested in `courier-model.ts` |
| Experience timeline (CSS only) | `src/styles/motion.css` |

On a first visit the name stands in unlit tiles, its S opens and lights the other letters (3 s), then light runs out
across the grid (1.2 s). Later visits get that last part and one run of the light through the name. After that a run
starts about every four seconds, first S included. Under the pointer, tiles slide the way the hand moves. Text is
readable from the first paint, and the motion switch stops all of it.

Rules: no inline `<style>`, `style=""` in markup, or third-party script, because the CSP blocks them silently.
Setting `element.style` from a script is fine. Sources and licence: `src/motion/NOTICE.md`.

## Edit content

Everything personal lives in three files; components never hold content.

- `src/data/site.ts`: name, links, email, LinkedIn, education. A `null` field is hidden, never shown as a placeholder.
- `src/data/projects.ts`: projects. Rule: `shipped` holds only what is built and tested; plans go in `next`.
- `src/data/skills.ts`: skill groups.
- Resume: `public/Shailendra_Bhosale.pdf`. Replace the file to update it; the Resume links appear only when it exists.
  To rename it, change `resumePath` in `src/data/site.ts`, its rule in `public/_headers` and the target in
  `public/_redirects`, which keeps the first address, `/resume.pdf`, working.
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

## Custom domain (one command)

`scripts/domain.mjs` switches the site to a custom domain. Preview first; it changes nothing:

```bash
npm run domain -- shailu.is-a.dev --dry-run
```

Then run it for real (same command without `--dry-run`). It needs `gh` signed in to your account and:

1. **Attaches the domain to the Pages project** through the Cloudflare API. With `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` exported in your shell it calls the API itself; without them it runs the
   **Connect domain** workflow, which uses the repo secrets you already set, so the token never leaves GitHub.
2. **Waits until `https://<domain>/` serves the same page as the `pages.dev` address.** If it doesn't yet, it stops
   with exit code 3 and changes nothing else. Re-run later; every step is safe to repeat.
3. **Sets `SITE_URL=https://<domain>`** and **re-runs Deploy**, so canonical links, OG tags and the sitemap switch.

What DNS each kind of name needs (the script prints this too; it never edits DNS):

| Domain | DNS |
| --- | --- |
| `shailu.is-a.dev` | The is-a.dev file `domains/shailu.json` with `"CNAME": "shailendra-bhosale.pages.dev"`. Live once that PR merges. The Cloudflare dashboard refuses is-a.dev names (Public Suffix List); the API works. |
| A bought root, e.g. `shailu.dev` | Add it as a site in the **same** Cloudflare account (Free plan) and switch the nameservers at your registrar to Cloudflare's. Once the zone is Active, the script attaches it and Cloudflare creates the record. |
| A subdomain, e.g. `www.shailu.dev` | `CNAME www -> shailendra-bhosale.pages.dev` at your DNS provider (automatic if the zone is on Cloudflare). |

Undo: `gh variable set SITE_URL -b https://shailendra-bhosale.pages.dev -R shailendrabhosale/portfolio && gh workflow run deploy.yml -R shailendrabhosale/portfolio`.

### is-a.dev request (done by hand)

is-a.dev does not accept AI-generated pull requests, so this step is yours. Add `domains/shailu.json` in a fork of
`is-a-dev/register`:

```json
{
  "owner": { "username": "shailendrabhosale", "email": "shailendraraje2003@gmail.com" },
  "records": { "CNAME": "shailendra-bhosale.pages.dev" }
}
```

and open the PR keeping their template (tick each box only once it is true; the live `pages.dev` link goes between
the preview markers).

## Known, accepted

- `npm audit` reports moderate advisories in `css-what` via Astro's build-time SVG optimizer. It only runs on this repo's own SVGs at build time and nothing of it ships to the browser.
