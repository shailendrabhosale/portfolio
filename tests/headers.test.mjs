import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headersFor, parseHeaders, parseRedirects } from '../scripts/serve-dist.mjs';
import { profile } from '../src/data/site';

const rules = parseHeaders(readFileSync('public/_headers', 'utf8'));
const csp = headersFor(rules, '/')['content-security-policy'];

describe('response headers', () => {
  it('allows same-origin scripts and styles, and nothing inline or foreign', () => {
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("style-src 'self';");
    expect(csp).not.toMatch(/unsafe|https?:|\*/);
  });
  it('drops the page CSP for the resume only', () => {
    expect(headersFor(rules, profile.resumePath)['content-security-policy']).toBeUndefined();
    expect(headersFor(rules, profile.resumePath)['x-content-type-options']).toBe('nosniff');
    expect(headersFor(rules, profile.resumePath)['content-disposition']).toContain(`"${profile.resumePath.slice(1)}"`);
    expect(headersFor(rules, '/_astro/x.js')['cache-control']).toContain('immutable');
  });
  it('keeps the first resume address working', () => {
    const redirects = parseRedirects(readFileSync('public/_redirects', 'utf8'));
    expect(redirects).toContainEqual({ from: '/resume.pdf', to: profile.resumePath, status: 301 });
  });
});
