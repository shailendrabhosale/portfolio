#!/usr/bin/env node
// @ts-check
/**
 * Switch the portfolio to a custom domain in one command.
 *
 *   npm run domain -- shailu.is-a.dev --dry-run     # print the plan, change nothing
 *   npm run domain -- shailu.is-a.dev               # do it
 *
 * Steps, in order (each one is safe to re-run):
 *   1. Attach the domain to the Cloudflare Pages project (Cloudflare API).
 *      - With CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in your shell, it calls the API directly.
 *      - Without them, it runs the "Connect domain" workflow, which uses the repo secrets you already set,
 *        so the token never has to leave GitHub.
 *   2. Set the repo variable SITE_URL=https://<domain> (canonical links, OG tags, sitemap).
 *   3. Re-run the Deploy workflow so the site is rebuilt with the new URL.
 *
 * DNS is not changed by this script. It prints what DNS the domain needs and checks what it sees.
 */
import { execFile } from 'node:child_process';
import { resolveCname, resolve4 } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const DEFAULTS = Object.freeze({
  project: 'shailendra-bhosale',
  repo: 'shailendrabhosale/portfolio',
  workflow: 'domain.yml',
  deployWorkflow: 'deploy.yml',
});

/**
 * Suffixes under which people get a name (public-suffix style), so `name.<suffix>` is the whole
 * registrable domain. Extend with `--kind` instead of guessing when a suffix is missing here.
 * `free` marks services where the DNS record lives in the service's own repo (no registrar to visit).
 */
const SUFFIXES = /** @type {const} */ ({
  'is-a.dev': 'free',
  'eu.org': 'registry',
  'co.in': 'registry',
  'net.in': 'registry',
  'org.in': 'registry',
  'firm.in': 'registry',
  'gen.in': 'registry',
  'ind.in': 'registry',
  'co.uk': 'registry',
  'org.uk': 'registry',
  'com.au': 'registry',
});

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * Normalise and validate a domain. Throws with a readable reason; never returns something that
 * could smuggle a path, query, port or shell metacharacter into an API URL or CLI argument.
 * @param {string} input
 * @returns {string}
 */
export function normaliseDomain(input) {
  if (typeof input !== 'string' || input.trim() === '') throw new Error('Give the domain, e.g. shailu.is-a.dev');
  let d = input.trim().toLowerCase();
  if (/^[a-z]+:\/\//.test(d)) throw new Error(`Give the bare domain, not a URL: ${input}`);
  d = d.replace(/\.$/, '');
  if (d.length > 253) throw new Error('Domain is longer than 253 characters');
  const labels = d.split('.');
  if (labels.length < 2) throw new Error(`"${input}" is not a full domain (needs a dot)`);
  for (const l of labels) {
    if (!LABEL.test(l)) throw new Error(`"${input}" has an invalid label "${l}" (letters, digits and inner hyphens only)`);
  }
  if (/^\d+$/.test(labels.at(-1) ?? '')) throw new Error('Top-level domain cannot be numeric');
  if (d.endsWith('.pages.dev')) throw new Error('That is already the free Pages address; nothing to connect');
  return d;
}

/**
 * @typedef {'free-subdomain' | 'apex' | 'subdomain'} DomainKind
 * @typedef {{ kind: DomainKind, registrable: string, dns: string[] }} Classified
 */

/**
 * Work out what kind of name this is and what DNS it needs.
 * @param {string} domain normalised domain
 * @param {string} project Pages project name
 * @param {DomainKind} [override]
 * @returns {Classified}
 */
export function classify(domain, project, override) {
  const labels = domain.split('.');
  const suffix = Object.keys(SUFFIXES).find((s) => domain === s || domain.endsWith(`.${s}`));
  const suffixLabels = suffix ? suffix.split('.').length : 1;
  const registrable = labels.slice(-(suffixLabels + 1)).join('.');
  const target = `${project}.pages.dev`;

  /** @type {DomainKind} */
  let kind;
  if (override) kind = override;
  else if (suffix && SUFFIXES[/** @type {keyof typeof SUFFIXES} */ (suffix)] === 'free' && domain === registrable) kind = 'free-subdomain';
  else kind = domain === registrable ? 'apex' : 'subdomain';

  /** @type {string[]} */
  let dns;
  if (kind === 'free-subdomain') {
    dns = [
      `Your ${suffix ?? 'service'} record must be: CNAME ${domain} -> ${target}`,
      'That record lives in the service\'s own repo, so it works once your request there is merged.',
      'The Cloudflare dashboard refuses these names (Public Suffix List); this script uses the API, which works.',
    ];
  } else if (kind === 'apex') {
    dns = [
      `${domain} is a root domain. Cloudflare Pages only serves a root domain whose DNS is on Cloudflare:`,
      `  1. Cloudflare dashboard -> Add a domain -> ${domain} -> Free plan, in the same account as the Pages project.`,
      '  2. At your registrar, replace the nameservers with the two Cloudflare shows. Wait until the zone says Active.',
      `  3. Then this script attaches it; Cloudflare creates the CNAME ${domain} -> ${target} for you.`,
    ];
  } else {
    dns = [
      `At the DNS provider for ${registrable}, add: CNAME ${labels.slice(0, -registrable.split('.').length).join('.')} -> ${target}`,
      `If ${registrable} is already a zone in this Cloudflare account, Cloudflare adds that record for you.`,
    ];
  }
  return { kind, registrable, dns };
}

/**
 * @typedef {{ status?: string, validation_data?: { method?: string, status?: string, error_message?: string, txt_name?: string, txt_value?: string }, verification_data?: { status?: string, error_message?: string } }} PagesDomain
 * @typedef {(url: string, init?: { method?: string, headers?: Record<string,string>, body?: string }) => Promise<{ status: number, json: () => Promise<any> }>} FetchLike
 */

/**
 * Thin Cloudflare client for the Pages custom-domain endpoints.
 * @param {{ token: string, accountId: string, project: string, fetch?: FetchLike }} opts
 */
export function pagesDomains({ token, accountId, project, fetch: f = /** @type {FetchLike} */ (globalThis.fetch) }) {
  if (!/^[a-f0-9]{32}$/i.test(accountId)) throw new Error('CLOUDFLARE_ACCOUNT_ID should be 32 hex characters (npx wrangler whoami shows it)');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(project)) throw new Error(`Invalid Pages project name: ${project}`);
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${project}/domains`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  /** @param {string} method @param {string} url @param {unknown} [body] */
  async function call(method, url, body) {
    const res = await f(url, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.status < 300 && data?.success !== false, data };
  }
  /** @param {any} data */
  const why = (data) => (data?.errors ?? []).map((/** @type {{code:number,message:string}} */ e) => `${e.code}: ${e.message}`).join('; ') || 'no error detail';

  return {
    /** @param {string} name @returns {Promise<PagesDomain | null>} */
    async get(name) {
      const r = await call('GET', `${base}/${name}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Cloudflare GET domain failed (HTTP ${r.status}): ${why(r.data)}`);
      return r.data.result;
    },
    /** @param {string} name @returns {Promise<PagesDomain>} */
    async add(name) {
      const r = await call('POST', base, { name });
      if (!r.ok) throw new Error(`Cloudflare could not add ${name} (HTTP ${r.status}): ${why(r.data)}`);
      return r.data.result;
    },
    /** @param {string} name @returns {Promise<PagesDomain>} */
    async retry(name) {
      const r = await call('PATCH', `${base}/${name}`);
      if (!r.ok) throw new Error(`Cloudflare could not retry validation for ${name} (HTTP ${r.status}): ${why(r.data)}`);
      return r.data.result;
    },
  };
}

/**
 * Attach the domain (idempotent): add if missing, retry validation if it errored, leave it if fine.
 * Then poll briefly and report. Pending is normal for a few minutes while the certificate is issued.
 * @param {ReturnType<typeof pagesDomains>} api
 * @param {string} name
 * @param {{ polls?: number, intervalMs?: number, log?: (s: string) => void, sleep?: (ms: number) => Promise<void> }} [o]
 * @returns {Promise<{ action: 'added' | 'retried' | 'unchanged', final: PagesDomain }>}
 */
export async function attachDomain(api, name, o = {}) {
  const { polls = 10, intervalMs = 6000, log = console.log, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = o;
  const existing = await api.get(name);
  /** @type {'added' | 'retried' | 'unchanged'} */
  let action;
  let current;
  if (!existing) {
    current = await api.add(name);
    action = 'added';
  } else if (['error', 'deactivated'].includes(existing.status ?? '')) {
    current = await api.retry(name);
    action = 'retried';
  } else {
    current = existing;
    action = 'unchanged';
  }
  log(`Cloudflare: ${name} ${action}, status ${current.status ?? 'unknown'}`);

  for (let i = 0; i < polls && current.status !== 'active'; i++) {
    if (['blocked', 'error'].includes(current.status ?? '')) break;
    await sleep(intervalMs);
    current = (await api.get(name)) ?? current;
    log(`  ... status ${current.status}, certificate ${current.validation_data?.status ?? '?'}`);
  }
  const v = current.validation_data;
  if (v?.method === 'txt' && v.txt_name && v.status !== 'active') {
    log(`  Cloudflare asks for a TXT record: ${v.txt_name} = ${v.txt_value}`);
  }
  const err = v?.error_message ?? current.verification_data?.error_message;
  if (err) log(`  Cloudflare says: ${err}`);
  if (current.status === 'blocked') throw new Error(`Cloudflare blocked ${name}. Check the domain in the Pages project's Custom domains tab.`);
  return { action, final: current };
}

/**
 * Is the custom domain already serving this site? Compares the <title> on the custom domain with the
 * one on the project's pages.dev address. SITE_URL only switches once this is true, so canonical links
 * and OG tags never point at a name that does not load yet.
 * @param {string} domain
 * @param {string} project
 * @param {{ tries?: number, intervalMs?: number, fetch?: FetchLike & ((u: string, i?: any) => Promise<{ status: number, text: () => Promise<string> }>), sleep?: (ms: number) => Promise<void>, log?: (s: string) => void }} [o]
 * @returns {Promise<boolean>}
 */
export async function waitUntilServing(domain, project, o = {}) {
  const { tries = 10, intervalMs = 15000, fetch: f = /** @type {any} */ (globalThis.fetch), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = o;
  /** @param {string} url */
  const title = async (url) => {
    try {
      const r = await f(url, { redirect: 'follow', signal: AbortSignal.timeout(10000) });
      if (r.status !== 200) return null;
      return /<title>([^<]*)<\/title>/i.exec(await r.text())?.[1]?.trim() ?? null;
    } catch {
      return null;
    }
  };
  const expected = await title(`https://${project}.pages.dev/`);
  if (!expected) {
    log(`Could not read https://${project}.pages.dev/ to compare against; is the site deployed?`);
    return false;
  }
  for (let i = 0; i < tries; i++) {
    const got = await title(`https://${domain}/`);
    if (got === expected) {
      log(`https://${domain}/ serves the site.`);
      return true;
    }
    log(`  ... https://${domain}/ not serving the site yet (${i + 1}/${tries})`);
    if (i < tries - 1) await sleep(intervalMs);
  }
  return false;
}

/**
 * @typedef {{ domain: string, dryRun: boolean, cloudflareOnly: boolean, deploy: boolean, force: boolean, project: string, repo: string, kind?: DomainKind }} Args
 * @param {string[]} argv
 * @returns {Args}
 */
export function parseArgs(argv) {
  /** @type {Args} */
  const a = { domain: '', dryRun: false, cloudflareOnly: false, deploy: true, force: false, project: DEFAULTS.project, repo: DEFAULTS.repo };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i] ?? '';
    const val = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${t} needs a value`);
      return v;
    };
    if (t === '--dry-run') a.dryRun = true;
    else if (t === '--cloudflare-only') a.cloudflareOnly = true;
    else if (t === '--no-deploy') a.deploy = false;
    else if (t === '--force') a.force = true;
    else if (t === '--project') a.project = val();
    else if (t === '--repo') a.repo = val();
    else if (t === '--kind') {
      const k = val();
      if (!['free-subdomain', 'apex', 'subdomain'].includes(k)) throw new Error('--kind must be free-subdomain, apex or subdomain');
      a.kind = /** @type {DomainKind} */ (k);
    } else if (t === '-h' || t === '--help') throw new Error('help');
    else if (t.startsWith('-')) throw new Error(`Unknown option ${t}`);
    else if (a.domain) throw new Error('Give one domain only');
    else a.domain = t;
  }
  a.domain = normaliseDomain(a.domain);
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(a.repo)) throw new Error(`--repo must look like owner/name: ${a.repo}`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(a.project)) throw new Error(`Invalid --project: ${a.project}`);
  return a;
}

/**
 * The ordered plan, as human-readable lines. Used by --dry-run and printed before a real run.
 * @param {Args} a
 * @param {{ haveToken: boolean }} env
 */
export function plan(a, { haveToken }) {
  const c = classify(a.domain, a.project, a.kind);
  const steps = [
    `Domain: ${a.domain} (${c.kind}), Pages project: ${a.project}, repo: ${a.repo}`,
    'DNS this needs (not changed by this script):',
    ...c.dns.map((l) => `  ${l}`),
    haveToken || a.cloudflareOnly
      ? `1. Cloudflare API: attach ${a.domain} to Pages project ${a.project} (GET, then POST or PATCH)`
      : `1. gh workflow run ${DEFAULTS.workflow} -R ${a.repo} -f domain=${a.domain}   (uses the repo's Cloudflare secrets), then wait for it`,
  ];
  if (!a.cloudflareOnly) {
    steps.push(a.force ? '   (--force: no check that the domain serves the site before switching)' : `   then wait until https://${a.domain}/ serves the same page as https://${a.project}.pages.dev/ (stops here if not)`);
    steps.push(`2. gh variable set SITE_URL -b https://${a.domain} -R ${a.repo}`);
    steps.push(a.deploy ? `3. gh workflow run ${DEFAULTS.deployWorkflow} -R ${a.repo}` : '3. (skipped: --no-deploy)');
  }
  return { classified: c, steps };
}

/** @param {string[]} args */
async function gh(...args) {
  try {
    const { stdout } = await run('gh', args, { maxBuffer: 4 * 1024 * 1024 });
    return stdout.trim();
  } catch (e) {
    const err = /** @type {{ stderr?: string, code?: string }} */ (e);
    if (err.code === 'ENOENT') throw new Error('GitHub CLI (gh) is not installed. In WSL: sudo apt install gh, then gh auth login');
    throw new Error(`gh ${args.slice(0, 3).join(' ')} failed: ${(err.stderr ?? String(e)).trim()}`);
  }
}

/** Trigger the Connect domain workflow and wait for that exact run to finish. @param {Args} a */
async function attachViaActions(a) {
  const since = Date.now() - 5000;
  await gh('workflow', 'run', DEFAULTS.workflow, '-R', a.repo, '-f', `domain=${a.domain}`);
  /** @type {number | undefined} */
  let id;
  for (let i = 0; i < 20 && id === undefined; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const runs = JSON.parse(await gh('run', 'list', '-R', a.repo, '--workflow', DEFAULTS.workflow, '--event', 'workflow_dispatch', '-L', '5', '--json', 'databaseId,createdAt'));
    id = runs.find((/** @type {{createdAt:string}} */ r) => Date.parse(r.createdAt) >= since)?.databaseId;
  }
  if (id === undefined) throw new Error('Started the Connect domain workflow but could not find its run; check the Actions tab');
  console.log(`Waiting for Connect domain run ${id} ...`);
  try {
    await run('gh', ['run', 'watch', String(id), '-R', a.repo, '--exit-status'], { maxBuffer: 16 * 1024 * 1024 });
  } catch {
    throw new Error(`Connect domain run ${id} failed. See: gh run view ${id} -R ${a.repo} --log-failed`);
  }
}

/** Informational DNS look-up; never fails the run. @param {string} domain @param {string} project */
async function dnsCheck(domain, project) {
  const target = `${project}.pages.dev`;
  try {
    const cn = await resolveCname(domain);
    console.log(cn.includes(target) ? `DNS: ${domain} -> ${target} (correct)` : `DNS: ${domain} CNAME is ${cn.join(', ')}, expected ${target}`);
  } catch {
    try {
      const a = await resolve4(domain);
      console.log(`DNS: ${domain} has A records (${a.join(', ')}). Fine if the zone is on Cloudflare (flattened).`);
    } catch {
      console.log(`DNS: ${domain} does not resolve yet. The domain can still be attached; it goes live once DNS exists.`);
    }
  }
}

const USAGE = `Usage: npm run domain -- <domain> [--dry-run] [--no-deploy] [--force] [--kind free-subdomain|apex|subdomain]
                                 [--project ${DEFAULTS.project}] [--repo ${DEFAULTS.repo}]
Examples:
  npm run domain -- shailu.is-a.dev --dry-run
  npm run domain -- shailu.is-a.dev
  npm run domain -- shailu.dev`;

/** @param {string[]} argv */
export async function main(argv) {
  /** @type {Args} */
  let a;
  try {
    a = parseArgs(argv);
  } catch (e) {
    const msg = /** @type {Error} */ (e).message;
    console.error(msg === 'help' ? USAGE : `${msg}\n\n${USAGE}`);
    return msg === 'help' ? 0 : 2;
  }
  const token = process.env.CLOUDFLARE_API_TOKEN ?? '';
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
  const haveToken = token !== '' && accountId !== '';
  const p = plan(a, { haveToken });
  console.log(p.steps.join('\n'));
  if (a.dryRun) {
    console.log('\nDry run: nothing was changed.');
    return 0;
  }
  console.log('');
  await dnsCheck(a.domain, a.project);

  if (haveToken) {
    const api = pagesDomains({ token, accountId, project: a.project });
    const { final } = await attachDomain(api, a.domain);
    if (final.status !== 'active') console.log('Not active yet. Usually a few minutes; re-running this command is safe.');
  } else if (a.cloudflareOnly) {
    console.error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set for --cloudflare-only');
    return 1;
  } else {
    await attachViaActions(a);
  }
  if (a.cloudflareOnly) return 0;

  if (!a.force && !(await waitUntilServing(a.domain, a.project))) {
    console.log(`\nStopped before switching SITE_URL: https://${a.domain}/ does not serve the site yet.`);
    console.log('Usual causes: DNS not live yet (is-a.dev request not merged, or nameservers still changing) or the certificate is still being issued.');
    console.log('Nothing else changed. Re-run the same command later; it picks up where it left off.');
    return 3;
  }

  await gh('variable', 'set', 'SITE_URL', '-b', `https://${a.domain}`, '-R', a.repo);
  console.log(`SITE_URL set to https://${a.domain}`);
  if (a.deploy) {
    await gh('workflow', 'run', DEFAULTS.deployWorkflow, '-R', a.repo);
    console.log(`Deploy started. Follow it with: gh run watch -R ${a.repo} $(gh run list -R ${a.repo} --workflow ${DEFAULTS.deployWorkflow} -L1 --json databaseId -q '.[0].databaseId')`);
  }
  console.log(`\nWhen the deploy finishes: https://${a.domain}`);
  console.log(`To go back: gh variable set SITE_URL -b https://${a.project}.pages.dev -R ${a.repo} && gh workflow run ${DEFAULTS.deployWorkflow} -R ${a.repo}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(`\n${/** @type {Error} */ (e).message}`);
      process.exit(1);
    },
  );
}
