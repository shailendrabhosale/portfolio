# Portfolio: shailu.is-a.dev

Shailendra Bhosale's portfolio for backend and SDE-1 roles. Astro 7, static output, a small optional motion layer, strict CSP. **Every push to `main` runs the checks and deploys** to Cloudflare Pages.

## Commands
- Setup: `npm ci` (Node 22, `.nvmrc`)
- Run: `npm run dev`, then http://localhost:4321
- Fast tests: `npm test`
- Gate: `npm run verify`. CI adds Lighthouse and five browsers: `npm run lhci`, `npm run e2e`

## Rules
- Read `docs/STATE.md` before planning. Update it when a piece of work ends.
- One branch and one pull request per piece of work. Never commit to `main`: it's production.
- Recruiters read this. `shipped` holds only what is built and tested; plans go in `next`. No number without a measurement behind it.
- Content lives in `src/data/` (`site.ts`, `projects.ts`, `skills.ts`, `experience.ts`); components never hold content. A `null` field is hidden, never a placeholder.
- The CSP blocks inline styles, inline scripts and third-party scripts silently. Setting `element.style` from a script is fine.
- The page is complete without motion. New motion goes in `src/motion/`, starts from `main.ts` and stops with its `AbortController`.
- Colors: one token block per mode in `src/styles/modes.css`; `modes.test.ts` fails below 4.5:1.
- No secrets, personal data beyond `site.ts`, or machine details (paths, usernames, hardware) in code, docs or commits.

## Where things are
- Budgets and output rules: `scripts/check-dist.mjs`, `lighthouserc.json`. Domain switch: `scripts/domain.mjs`. The rest is in `README.md`.
