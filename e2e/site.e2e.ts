import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { MODES, open, readThrough } from './open';

for (const mode of MODES) {
  test(`${mode}: no errors, no blocked files, no accessibility violations`, async ({ page }) => {
    const problems = await open(page, { mode, motion: 'off' });
    await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
    const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
    const closed = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(closed.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    await page.getByRole('button', { name: 'Color mode' }).click();
    const opened = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(opened.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test(`${mode}: fits narrow, middle and wide screens`, async ({ page }) => {
    await open(page, { mode, motion: 'off' });
    for (const width of [320, 360, 414, 600, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 800 });
      const layout = await page.evaluate(() => {
        const box = (el: Element) => el.getBoundingClientRect();
        const items = [...document.querySelectorAll('.brand, header nav li')].map(box).filter((b) => b.width > 0);
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          clipped: items.some((b) => b.left < 0 || b.right > innerWidth + 0.5),
          overlap: items.some((b, i) => i > 0 && b.left < items[i - 1]!.right - 0.5),
          rows: Math.max(...items.map((b) => b.bottom)) - Math.min(...items.map((b) => b.top)),
        };
      });
      expect(layout, `${width}px`).toMatchObject({ overflow: 0, clipped: false, overlap: false });
      expect(layout.rows, `header stays on one row at ${width}px`).toBeLessThan(64);
    }
  });
}

test('the resume opens under its own name, from the page and from its first address', async ({ page, request }) => {
  await open(page, { motion: 'off' });
  const link = page.getByRole('link', { name: 'Download resume' });
  await expect(link).toHaveAttribute('href', '/Shailendra_Bhosale.pdf');
  for (const path of ['/Shailendra_Bhosale.pdf', '/resume.pdf']) {
    const answer = await request.get(path);
    expect(answer.url()).toMatch(/\/Shailendra_Bhosale\.pdf$/);
    expect(answer.headers()['content-type']).toBe('application/pdf');
    expect((await answer.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }
});

test('a first visit follows the system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
});

test('the switch works by keyboard and the choice is there before the next first paint', async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver((_, o) => {
      if (!document.body) return;
      (window as unknown as { early?: string }).early = document.documentElement.dataset['mode'] ?? 'none';
      o.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, { motion: 'off' });
  const button = page.getByRole('button', { name: 'Color mode' });
  await button.focus();
  await page.keyboard.press('Enter');
  const panel = page.locator('#modes');
  await expect(panel).toBeVisible();
  await page.getByRole('radio', { name: /^light/ }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'neon');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'neon');
  expect(await page.evaluate(() => (window as unknown as { early?: string }).early)).toBe('neon');
});

test('with motion on: the name lights up once per visit and everything reveals', async ({ page }) => {
  const problems = await open(page, { motion: 'on' });
  const name = page.locator('h1 .na');
  const logo = name.locator('.kernel');
  await expect(name).toHaveAttribute('data-state', 'unlit');
  await expect(logo).toHaveAttribute('data-state', 'building');
  await expect(page.locator('.brand .kernel'), 'one intro at a time').toHaveAttribute('data-state', 'done');
  await expect(page.getByRole('heading', { level: 1, name: 'Shailendra Bhosale' })).toBeVisible();
  await expect(logo).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
  await expect(logo.locator('.k-lane')).toHaveCount(0);
  await expect(name).toHaveAttribute('data-state', 'done');
  await expect(name.locator('.na-c:not([data-lit])'), 'the light reached every tile').toHaveCount(0);

  await readThrough(page);
  await expect(page.locator('.m-wait')).toHaveCount(0);
  const big = page.locator('#contact .kernel');
  await big.scrollIntoViewIfNeeded();
  await expect(big).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
  expect((await big.boundingBox())!.width).toBeGreaterThan(130);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await expect(name).toHaveAttribute('data-state', 'done', { timeout: 500 });
  expect(problems).toEqual([]);
});

test('jumping to the end leaves nothing hidden on the way', async ({ page }) => {
  await open(page, { motion: 'on' });
  await expect(page.locator('.m-wait')).not.toHaveCount(0);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect(page.locator('.m-wait')).toHaveCount(0);
});

test('switching modes one by one with motion on', async ({ page }) => {
  const problems = await open(page, { motion: 'on' });
  await page.getByRole('button', { name: 'Color mode' }).click();
  for (const mode of [...MODES, 'light'] as const) {
    await page.locator(`input[value=${mode}]`).evaluate((i: HTMLInputElement) => i.click());
    await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
    await page.waitForTimeout(900);
  }
  expect(problems).toEqual([]);
});

test('switching modes with motion on ends in the right mode, even when rushed', async ({ page }) => {
  const problems = await open(page, { motion: 'on' });
  await page.getByRole('button', { name: 'Color mode' }).click();
  for (const mode of [...MODES, 'neon'] as const) await page.locator(`input[value=${mode}]`).evaluate((i: HTMLInputElement) => i.click());
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'neon');
  await page.waitForTimeout(900);
  await expect(page.locator('input[value=neon]')).toBeChecked();
  expect(problems).toEqual([]);
});

test('the name fits on two rows, or on three on a phone', async ({ page }) => {
  await open(page, { motion: 'off' });
  for (const [width, rows] of [[320, 3], [390, 3], [820, 2], [1440, 2]] as const) {
    await page.setViewportSize({ width, height: 800 });
    const box = await page.evaluate(() => {
      const all = [...document.querySelectorAll('.na-l, .na .kernel')].map((el) => el.getBoundingClientRect());
      const home = document.querySelector('.na')!.getBoundingClientRect();
      return {
        rows: new Set(all.map((b) => Math.round(b.top))).size, letters: all.length, tall: Math.min(...all.map((b) => b.height)),
        spill: Math.max(...all.map((b) => b.right)) - home.right, slack: home.right - Math.max(...all.map((b) => b.right)),
      };
    });
    expect(box, `${width}px`).toMatchObject({ rows, letters: 17 });
    expect(box.spill, `${width}px`).toBeLessThan(1);
    expect(box.slack, `${width}px fills the row`).toBeLessThan(2);
    expect(box.tall, `${width}px`).toBeGreaterThan(30);
  }
});

test('the name closes the first screen, far from the logo in the corner', async ({ page }) => {
  await open(page, { motion: 'off' });
  for (const [width, height] of [[1440, 900], [1366, 660], [390, 700]] as const) {
    await page.setViewportSize({ width, height });
    const at = await page.evaluate(() => {
      const y = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { gap: innerHeight - y('.na').bottom, fromLogo: y('.na').top - y('.brand').bottom, fromText: y('.na').top - y('.ctas').bottom, work: y('#work').top - y('.na').bottom };
    });
    expect(at.gap, `${width}x${height}: on screen, at the bottom`).toBeGreaterThanOrEqual(0);
    expect(at.gap, `${width}x${height}: on screen, at the bottom`).toBeLessThan(48);
    expect(at.fromLogo, `${width}x${height}`).toBeGreaterThan(200);
    expect(at.fromText, `${width}x${height}`).toBeGreaterThan(24);
    expect(at.work, `${width}x${height}`).toBeGreaterThan(0);
  }
});

test('the line fills the space between the text and the name, and steps aside on a short screen', async ({ page }) => {
  await open(page, { motion: 'off' });
  for (const [width, height, shown] of [[1440, 900, true], [390, 844, true], [820, 1180, true], [1366, 600, false]] as const) {
    await page.setViewportSize({ width, height });
    const at = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { above: box('.wire-lanes').top - box('.ctas').bottom, below: box('.na').top - box('.wire-say').bottom, tall: box('.wire-lanes').height, wide: box('.wire-lanes').width / box('.na').width, tile: box('.wire-t').width };
    });
    if (!shown) { expect(at.tall, `${width}x${height}`).toBe(0); continue; }
    expect(at.above, `${width}x${height}`).toBeGreaterThan(8);
    expect(at.below, `${width}x${height}`).toBeGreaterThan(8);
    expect(at.wide, `${width}x${height}: as wide as the name`).toBeCloseTo(1, 1);
    expect(at.tile, `${width}x${height}: big enough to tap`).toBeGreaterThan(23);
  }
});

test('the line delivers, and still does after a visitor breaks it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const problems = await open(page, { motion: 'on' });
  const count = page.locator('[data-wire-count]');
  await expect(count).toContainText(/[1-9]\d* delivered/, { timeout: 25_000 });
  await page.getByRole('button', { name: 'Break the line' }).click();
  const before = Number.parseInt((await count.textContent()) ?? '0', 10);
  await expect.poll(async () => Number.parseInt((await count.textContent()) ?? '0', 10), { timeout: 25_000 }).toBeGreaterThan(before + 1);
  await expect(count).toContainText(' 0 lost');
  await page.locator('footer').getByRole('button', { name: 'Motion effects' }).click();
  await expect(page.getByRole('button', { name: 'Break the line' })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('pointing at the name slides new tiles in and cleans up after itself', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a pointer');
  const problems = await open(page, { motion: 'on' });
  const name = page.locator('h1 .na');
  await expect(name).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
  const tile = name.locator('.na-c[data-t="up-lines"]').first();
  const at = await tile.boundingBox();
  await page.mouse.move(at!.x + at!.width / 2, at!.y + at!.height / 2);
  await expect(name.locator('.na-c:has(.na-x + .na-x)').first()).toBeAttached();
  await expect(name.locator('.na-x + .na-x')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('S turns into B on hover', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no hover on touch screens');
  await open(page, { motion: 'off' });
  await page.locator('.brand').hover();
  await expect(page.locator('.brand [data-id="00"] .k-b')).toHaveCSS('transform', /none|matrix\(1, 0, 0, 1, 0, 0\)/);
});

test('the message simulation stores one row for two attempts', async ({ page }) => {
  await open(page, { motion: 'on' });
  await page.getByRole('button', { name: 'Send, but lose the reply' }).click();
  await expect(page.getByRole('log')).toContainText('Sent twice, stored once', { timeout: 20_000 });
  await expect(page.locator('[data-flow-stat=attempts]')).toHaveText('2');
  await expect(page.locator('[data-flow-stat=rows]')).toHaveText('1');
});

test('reduced motion: nothing waits, builds or moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.m-wait, .k-lane, [data-state=building]')).toHaveCount(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('the motion switch turns everything off and is remembered', async ({ page }) => {
  await open(page, { motion: 'on' });
  await page.locator('footer').getByRole('button', { name: 'Motion effects' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.m-wait, .k-lane, [data-state=building]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
});

test('the dot grid draws', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebGL is only guaranteed in the Chromium test browser');
  await open(page, { motion: 'on' });
  await expect(page.locator('canvas.backdrop')).toHaveCount(1);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the whole page is there and offers no dead controls', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shailendra Bhosale');
    for (const id of ['work', 'experience', 'skills', 'about', 'contact']) await expect(page.locator(`#${id} h2`)).toBeVisible();
    await expect(page.locator('.brand .k-s').first()).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(0);
  });
});
