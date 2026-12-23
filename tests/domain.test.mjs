import { describe, expect, it } from 'vitest';
import { attachDomain, classify, normaliseDomain, pagesDomains, parseArgs, plan, waitUntilServing } from '../scripts/domain.mjs';

const ACCOUNT = '0123456789abcdef0123456789abcdef';

describe('normaliseDomain', () => {
  it('lowercases and strips a trailing dot', () => {
    expect(normaliseDomain('  Shailu.IS-A.dev. ')).toBe('shailu.is-a.dev');
  });
  it.each([
    ['', /Give the domain/],
    ['https://shailu.is-a.dev', /bare domain/],
    ['localhost', /needs a dot/],
    ['-bad.dev', /invalid label/],
    ['bad-.dev', /invalid label/],
    ['a..dev', /invalid label/],
    ['shailu.is-a.dev/evil', /invalid label/],
    ['x.dev?y=1', /invalid label/],
    ['x.dev;rm -rf', /invalid label/],
    ['1.2.3.4', /numeric/],
    ['shailendra-bhosale.pages.dev', /already the free Pages address/],
  ])('rejects %j', (input, msg) => {
    expect(() => normaliseDomain(input)).toThrow(msg);
  });
});

describe('classify', () => {
  it('treats name.is-a.dev as a free subdomain pointing at pages.dev', () => {
    const c = classify('shailu.is-a.dev', 'shailendra-bhosale');
    expect(c.kind).toBe('free-subdomain');
    expect(c.registrable).toBe('shailu.is-a.dev');
    expect(c.dns.join('\n')).toContain('CNAME shailu.is-a.dev -> shailendra-bhosale.pages.dev');
  });
  it('treats a bought root domain as apex and asks for Cloudflare nameservers', () => {
    const c = classify('shailu.dev', 'p');
    expect(c.kind).toBe('apex');
    expect(c.dns.join('\n')).toMatch(/nameservers/);
  });
  it('knows two-label suffixes', () => {
    expect(classify('shailu.co.in', 'p').kind).toBe('apex');
    expect(classify('shailu.eu.org', 'p').kind).toBe('apex');
  });
  it('treats www.name.dev as a subdomain with the right CNAME host', () => {
    const c = classify('www.shailu.dev', 'p');
    expect(c.kind).toBe('subdomain');
    expect(c.registrable).toBe('shailu.dev');
    expect(c.dns[0]).toContain('CNAME www -> p.pages.dev');
  });
  it('honours an explicit kind', () => {
    expect(classify('shailu.weird.tld', 'p', 'apex').kind).toBe('apex');
  });
});

describe('parseArgs and plan', () => {
  it('parses flags and defaults', () => {
    const a = parseArgs(['shailu.is-a.dev', '--dry-run', '--no-deploy']);
    expect(a).toMatchObject({ domain: 'shailu.is-a.dev', dryRun: true, deploy: false, project: 'shailendra-bhosale', repo: 'shailendrabhosale/portfolio' });
  });
  it.each([[['a.dev', 'b.dev']], [['a.dev', '--kind', 'zone']], [['a.dev', '--repo', 'no-slash']], [['a.dev', '--project']], [['a.dev', '--nope']]])(
    'rejects %j',
    (argv) => expect(() => parseArgs(argv)).toThrow(),
  );
  it('uses the Actions workflow when no token is in the shell', () => {
    const { steps } = plan(parseArgs(['shailu.is-a.dev']), { haveToken: false });
    expect(steps.join('\n')).toContain('gh workflow run domain.yml -R shailendrabhosale/portfolio -f domain=shailu.is-a.dev');
    expect(steps.join('\n')).toContain('gh variable set SITE_URL -b https://shailu.is-a.dev');
    expect(steps.join('\n')).toContain('gh workflow run deploy.yml');
  });
  it('calls the API directly when a token is present, and stops after Cloudflare with --cloudflare-only', () => {
    const { steps } = plan(parseArgs(['shailu.dev', '--cloudflare-only']), { haveToken: true });
    expect(steps.join('\n')).toContain('Cloudflare API: attach shailu.dev');
    expect(steps.join('\n')).not.toContain('SITE_URL');
  });
});

/** A fake Cloudflare that records calls. */
function fakeCloudflare(/** @type {Array<{status:number, body:any}>} */ replies) {
  const calls = /** @type {Array<{method:string,url:string,body?:string,auth?:string}>} */ ([]);
  /** @type {import('../scripts/domain.mjs').FetchLike} */
  const fetch = async (url, init = {}) => {
    calls.push({ method: init.method ?? 'GET', url, body: init.body, auth: init.headers?.Authorization });
    const r = replies.shift();
    if (!r) throw new Error(`unexpected call ${init.method} ${url}`);
    return { status: r.status, json: async () => r.body };
  };
  return { calls, api: pagesDomains({ token: 'tok', accountId: ACCOUNT, project: 'shailendra-bhosale', fetch }) };
}
const ok = (result) => ({ status: 200, body: { success: true, errors: [], result } });
const quiet = { log: () => {}, sleep: async () => {}, polls: 3 };

describe('attachDomain', () => {
  it('adds a missing domain, then polls until active', async () => {
    const { calls, api } = fakeCloudflare([
      { status: 404, body: { success: false, errors: [{ code: 8000007, message: 'not found' }] } },
      ok({ name: 'shailu.is-a.dev', status: 'initializing' }),
      ok({ name: 'shailu.is-a.dev', status: 'pending' }),
      ok({ name: 'shailu.is-a.dev', status: 'active' }),
    ]);
    const r = await attachDomain(api, 'shailu.is-a.dev', quiet);
    expect(r.action).toBe('added');
    expect(r.final.status).toBe('active');
    expect(calls[1]).toMatchObject({
      method: 'POST',
      url: `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/pages/projects/shailendra-bhosale/domains`,
      body: JSON.stringify({ name: 'shailu.is-a.dev' }),
      auth: 'Bearer tok',
    });
  });
  it('retries validation for a domain in error', async () => {
    const { calls, api } = fakeCloudflare([ok({ status: 'error' }), ok({ status: 'pending' }), ok({ status: 'active' })]);
    const r = await attachDomain(api, 'shailu.dev', quiet);
    expect(r.action).toBe('retried');
    expect(calls[1]?.method).toBe('PATCH');
  });
  it('leaves an active domain alone (safe to re-run)', async () => {
    const { calls, api } = fakeCloudflare([ok({ status: 'active' })]);
    const r = await attachDomain(api, 'shailu.dev', quiet);
    expect(r.action).toBe('unchanged');
    expect(calls).toHaveLength(1);
  });
  it('returns pending without failing when the certificate is still being issued', async () => {
    const { api } = fakeCloudflare([ok({ status: 'pending' }), ok({ status: 'pending' }), ok({ status: 'pending' }), ok({ status: 'pending' })]);
    const r = await attachDomain(api, 'shailu.dev', quiet);
    expect(r.final.status).toBe('pending');
  });
  it('fails clearly when Cloudflare blocks the domain', async () => {
    const { api } = fakeCloudflare([ok({ status: 'blocked' })]);
    await expect(attachDomain(api, 'shailu.dev', quiet)).rejects.toThrow(/blocked/);
  });
  it('surfaces Cloudflare error messages and never the token', async () => {
    const { api } = fakeCloudflare([
      { status: 404, body: {} },
      { status: 403, body: { success: false, errors: [{ code: 10000, message: 'Authentication error' }] } },
    ]);
    const err = await attachDomain(api, 'shailu.dev', quiet).catch((e) => e);
    expect(err.message).toContain('10000: Authentication error');
    expect(err.message).not.toContain('tok');
  });
  it('rejects a malformed account id before calling anything', () => {
    expect(() => pagesDomains({ token: 't', accountId: 'nope', project: 'p', fetch: async () => ({ status: 200, json: async () => ({}) }) })).toThrow(/32 hex/);
  });
});

describe('waitUntilServing', () => {
  const page = (title) => ({ status: 200, text: async () => `<html><head><title>${title}</title></head></html>` });
  const opts = (/** @type {Record<string, any[]>} */ byUrl) => ({
    tries: 3,
    sleep: async () => {},
    log: () => {},
    fetch: async (/** @type {string} */ url) => {
      const q = byUrl[url];
      const r = q?.length ? q.shift() : undefined;
      if (r instanceof Error) throw r;
      return r ?? { status: 404, text: async () => '' };
    },
  });
  const P = 'https://p.pages.dev/';
  const D = 'https://shailu.is-a.dev/';

  it('passes once the custom domain serves the same page', async () => {
    const o = opts({ [P]: [page('Me')], [D]: [new Error('ENOTFOUND'), page('Me')] });
    expect(await waitUntilServing('shailu.is-a.dev', 'p', o)).toBe(true);
  });
  it('fails when the domain keeps serving something else (e.g. a parking page)', async () => {
    const o = opts({ [P]: [page('Me')], [D]: [page('Parked'), page('Parked'), page('Parked')] });
    expect(await waitUntilServing('shailu.is-a.dev', 'p', o)).toBe(false);
  });
  it('fails when the pages.dev site itself cannot be read', async () => {
    expect(await waitUntilServing('shailu.is-a.dev', 'p', opts({}))).toBe(false);
  });
  it('is described in the plan unless --force is given', () => {
    expect(plan(parseArgs(['a.dev']), { haveToken: false }).steps.join('\n')).toContain('serves the same page');
    expect(plan(parseArgs(['a.dev', '--force']), { haveToken: false }).steps.join('\n')).toContain('--force');
  });
});
