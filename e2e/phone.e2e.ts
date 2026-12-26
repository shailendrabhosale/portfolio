import { expect, test, type Page } from '@playwright/test';
import { MODES, open } from './open';

// What a recruiter does on a phone: tap, swipe, turn it. Runs in the android and iphone projects.
test.skip(({ isMobile }) => !isMobile, 'for touch screens');
test.beforeEach(async ({ page }) => { await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1')); });

/** A finger that moves over the glass, step by step. Only Chromium can be asked for one. Its ready-made scroll gesture is
 *  no use here: it moves the finger, but on this phone profile it never scrolls the page, wherever it starts. */
const swipe = async (page: Page, x: number, y: number, dx: number, dy: number) => {
  const cdp = await page.context().newCDPSession(page), steps = 24;
  const at = (i: number) => [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
};
const box = async (page: Page, at: string) => (await page.locator(at).first().boundingBox())!;

test('the small buttons under the name have room for a thumb', async ({ page }) => {
  await open(page, { motion: 'on' });
  await expect(page.locator('.hud')).toBeVisible();
  for (const width of [320, 360, 390, 412]) {
    await page.setViewportSize({ width, height: 800 });
    const seen = await page.evaluate(() => ['[data-drop]', '.intro [data-motion-toggle]'].map((at) => {
      const el = document.querySelector(at)!;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      const mine = (px: number, py: number) => document.elementFromPoint(px, py)?.closest('button') === el;
      const reach = (dx: number, dy: number) => { let n = 0; while (n < 200 && mine(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
      const corners = [[b.left + 2, b.top + 2], [b.right - 2, b.top + 2], [b.left + 2, b.bottom - 2], [b.right - 2, b.bottom - 2]] as const;
      return { at, high: reach(0, -1) + reach(0, 1) + 1, wide: reach(-1, 0) + reach(1, 0) + 1, own: corners.filter(([px, py]) => mine(px, py)).length };
    }));
    for (const b of seen) {
      expect(b.high, `${b.at} at ${width}`).toBeGreaterThanOrEqual(43); // whole steps from the middle lose up to one pixel
      expect(b.wide, `${b.at} at ${width}`).toBeGreaterThanOrEqual(43);
    }
    expect(seen[1]!.own, `the motion switch keeps all of its own box at ${width}`).toBe(4);
  }
});

test('a tap on a dot drops a block there', async ({ page }) => {
  const problems = await open(page, { mode: 'dark', motion: 'on' });
  await expect(page.locator('.hud')).toBeVisible();
  const above = await box(page, '.intro .ctas'), name = await box(page, 'h1 .na');
  const y = (above.y + above.height + name.y) / 2;
  /** Blocks are the only things in the color of the text; messages are orange or green. */
  const block = (x: number) => page.locator('.intro canvas').evaluate((c: HTMLCanvasElement, [px, py]) => {
    const b = c.getBoundingClientRect(), k = c.width / b.width;
    const { data } = c.getContext('2d')!.getImageData((px! - b.x - 36) * k, (py! - b.y - 36) * k, 72 * k, 72 * k);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200 && Math.min(data[i]!, data[i + 1]!, data[i + 2]!) > 225) n++;
    return n;
  }, [x, y]);
  // A wall of light takes no block, so try the next place then.
  let i = 0;
  await expect.poll(async () => {
    const x = name.x + name.width * (0.25 + 0.17 * (i++ % 4));
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(500);
    return block(x);
  }, { timeout: 20_000 }).toBeGreaterThan(20);
  expect(await page.evaluate(() => scrollY), 'a tap moves nothing').toBe(0);
  expect(problems).toEqual([]);
});

test('a finger along the name turns the tiles, and up and down still scrolls', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can be asked for a swipe');
  const problems = await open(page, { motion: 'on' });
  const row = page.locator('h1 .na-row').first();
  await expect(page.locator('h1 .na')).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
  const at = (await row.boundingBox())!, y = at.y + at.height / 6;
  // Counts only tiles under the finger. Runs of the light turn others at the same time.
  await page.locator('h1 .na').evaluate((el) => {
    const seen = window as unknown as { turned: Set<Element>; taken: number };
    seen.turned = new Set();
    seen.taken = 0;
    el.addEventListener('pointermove', (e) => {
      const p = e as PointerEvent, cell = document.elementFromPoint(p.clientX, p.clientY)?.closest('.na-c');
      if (p.pointerType === 'touch' && cell?.querySelector('.na-x + .na-x')) seen.turned.add(cell);
    });
    el.addEventListener('pointercancel', () => seen.taken++);
  });
  await swipe(page, at.x + 40, y, at.width - 80, 0);
  const seen = await page.evaluate(() => { const { turned, taken } = window as unknown as { turned: Set<Element>; taken: number }; return { turned: turned.size, taken }; });
  expect(seen.taken, 'the browser leaves the swipe to the page').toBe(0);
  expect(seen.turned).toBeGreaterThan(3);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await swipe(page, at.x + at.width / 2, y, 0, -250);
  await expect.poll(() => page.evaluate(() => scrollY), 'the page scrolls from the name').toBeGreaterThan(120);
  expect(problems).toEqual([]);
});

test('on its side: messages arrive, nothing sticks out, and the name is whole', async ({ page }) => {
  test.setTimeout(90_000);
  const problems = await open(page, { motion: 'on' });
  for (const [width, height] of [[844, 390], [640, 300]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.hud')).toBeVisible();
    const count = page.locator('[data-count="stored"]');
    await expect.poll(() => page.evaluate(() => {
      const of = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return of('.intro canvas').bottom - of('.intro').bottom;
    }), `${width}x${height}: the messages have the whole section`).toBeGreaterThan(0);
    const at = await page.evaluate(() => {
      const na = document.querySelector('h1 .na')!.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, name: na.left >= 0 && na.right <= innerWidth };
    });
    expect(at, `${width}x${height}`).toEqual({ overflow: 0, name: true });
    await expect(count).toHaveText('000'); // a new size starts over
    await expect.poll(async () => Number(await count.textContent()), { message: `${width}x${height}`, timeout: 30_000 }).toBeGreaterThan(0);
  }
  expect(problems).toEqual([]);
});

test('the diagram is stacked, easy to read, and plays on a phone', async ({ page }) => {
  const problems = await open(page, { motion: 'on' });
  await expect(page.locator('.arch svg.tall')).toBeVisible();
  await expect(page.locator('.arch svg.wide')).toBeHidden();
  for (const mode of MODES) {
    await page.evaluate((m) => { document.documentElement.dataset['mode'] = m; }, mode); // each has its own font
    for (const [width, least] of [[320, 9.5], [360, 10.5], [390, 11.5], [412, 12]] as const) {
      await page.setViewportSize({ width, height: 800 });
      const at = await page.locator('.arch svg.tall').evaluate((svg: SVGSVGElement) => {
        const scale = svg.getScreenCTM()!.a, around = svg.getBoundingClientRect();
        const texts = [...svg.querySelectorAll('text')];
        const inside = (el: Element, of: DOMRect) => { const b = el.getBoundingClientRect(); return b.left >= of.left - 0.5 && b.right <= of.right + 0.5; };
        return {
          size: Math.min(...texts.map((t) => parseFloat(getComputedStyle(t).fontSize) * scale)),
          out: texts.filter((t) => !inside(t, (t.parentElement!.querySelector(':scope > rect, :scope > ellipse') ?? svg).getBoundingClientRect())).map((t) => t.textContent),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          fits: around.left >= 0 && around.right <= innerWidth,
        };
      });
      expect(at.size, `${mode}, ${width}px: the smallest words`).toBeGreaterThan(least);
      expect(at, `${mode}, ${width}px`).toMatchObject({ out: [], overflow: 0, fits: true });
    }
  }
  for (const b of await page.locator('[data-flow-send]').all()) expect((await b.boundingBox())!.height, 'room for a thumb').toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: 'Send, but lose the reply' }).tap();
  await expect(page.locator('.tall .packet').first(), 'the message travels in the drawing on screen').toBeAttached();
  await page.setViewportSize({ width: 844, height: 390 }); // turned while it travels
  await expect(page.locator('.arch svg.wide'), 'on its side there is room for the wide one').toBeVisible();
  await expect(page.locator('[data-flow-stat=attempts]')).toHaveText('2', { timeout: 20_000 });
  await expect(page.locator('[data-flow-stat=rows]')).toHaveText('1');
  await expect(page.locator('[data-flow-send][aria-disabled]'), 'both buttons work again').toHaveCount(0, { timeout: 20_000 });
  expect(problems).toEqual([]);
});
