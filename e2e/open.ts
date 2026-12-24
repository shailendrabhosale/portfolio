import { expect, type Page } from '@playwright/test';

export const MODES = ['light', 'dark', 'neon', 'terminal'] as const;
export type Mode = (typeof MODES)[number];

/** Opens the home page with saved choices, and collects anything the browser complains about. */
export async function open(page: Page, saved: { mode?: Mode; motion?: 'on' | 'off' } = {}): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  await page.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP blocked ${e.violatedDirective} ${e.blockedURI}`));
  }, saved);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-motion', /on|off/);
  return problems;
}

/** Scrolls through the page in steps, the way a reader does, so every reveal gets its turn. */
export async function readThrough(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = innerHeight * 0.6;
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 90));
    }
  });
}
