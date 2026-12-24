import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headersFor, parseHeaders } from '../scripts/serve-dist.mjs';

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
    expect(headersFor(rules, '/resume.pdf')['content-security-policy']).toBeUndefined();
    expect(headersFor(rules, '/resume.pdf')['x-content-type-options']).toBe('nosniff');
    expect(headersFor(rules, '/_astro/x.js')['cache-control']).toContain('immutable');
  });
});
