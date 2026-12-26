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

test('a first visit is dark, whatever the system says, and a choice stays', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0a0a0c');
  await page.locator('input[value=light]').evaluate((i: HTMLInputElement) => i.click());
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
});

test('no line cuts the name off below', async ({ page }) => {
  await open(page);
  await expect(page.locator('.intro + .section')).toHaveCSS('border-top-width', '0px');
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

test('the name runs from edge to edge, one whole line each, on every screen', async ({ page }) => {
  await open(page, { motion: 'off' });
  for (const [width, height] of [[320, 640], [390, 700], [390, 844], [820, 1180], [1088, 760], [1366, 660], [1440, 900], [1707, 850], [1920, 950]] as const) {
    await page.setViewportSize({ width, height });
    const at = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const lines = new Map<number, { left: number; right: number }>();
      for (const el of document.querySelectorAll('.na-l, .na .kernel')) {
        const b = el.getBoundingClientRect(), k = Math.round(b.top), l = lines.get(k);
        lines.set(k, { left: Math.min(b.left, l?.left ?? Infinity), right: Math.max(b.right, l?.right ?? 0) });
      }
      const page = document.documentElement.clientWidth;
      return { sides: [...lines.values()].flatMap((l) => [l.left, page - l.right]), gap: box('.na').top - box('.top .side').bottom, above: box('.na').top - box('.ctas').bottom, below: innerHeight - box('.na').bottom, logo: box('.na').top - box('.brand').bottom };
    });
    const name = `${width}x${height}`;
    expect(at.sides, name).toHaveLength(4);
    for (const side of at.sides) { expect(side, `${name}: every line reaches both edges`).toBeLessThan(18); expect(side, name).toBeGreaterThan(8); }
    expect(at.logo, name).toBeGreaterThan(200);
    expect(at.above, `${name}: no hole above the name`).toBeLessThan(width < 1056 ? 110 : 240);
    if (width >= 1056) { expect(at.below, `${name}: it ends the screen, nothing cut off`).toBeGreaterThanOrEqual(0); expect(at.below, name).toBeLessThan(60); }
  }
});

test('the messages have the whole first screen, and the counters touch nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { motion: 'on' });
  await expect(page.locator('.hud')).toBeVisible();
  for (const [width, height] of [[1440, 900], [1440, 790], [1366, 650], [1030, 760], [820, 1180], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    const at = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const hud = box('.hud');
      const hit = [...document.querySelectorAll('.na-l, .na .kernel, .facts, .btn, .tagline')].map((el) => el.getBoundingClientRect())
        .some((r) => r.left < hud.right && r.right > hud.left && r.top < hud.bottom && r.bottom > hud.top);
      return { hit, canvas: box('.intro canvas').width - document.documentElement.clientWidth, lane: box('.na').top - Math.max(box('.ctas').bottom, innerWidth >= 1056 ? hud.bottom : 0), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(at, `${width}x${height}`).toMatchObject({ hit: false, canvas: 0, overflow: 0 });
    expect(at.lane, `${width}x${height}: room for one lane above the name`).toBeGreaterThan(46);
  }
});

test('messages arrive, take a block, and stop with the motion switch', async ({ page }) => {
  test.setTimeout(90_000); // real seconds of play, on a machine without a graphics card
  await page.setViewportSize({ width: 1440, height: 900 });
  const problems = await open(page, { motion: 'on' });
  const drop = page.getByRole('button', { name: 'drop a block' });
  const read = async (name: string) => Number(await page.locator(`[data-count="${name}"]`).textContent());
  const painted = () => page.locator('.intro canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0));
  const took = await page.evaluate(() => new Promise<number>((done) => {
    let n = 0, from = 0;
    const next = (now: number) => { from ||= now; if (n++ === 10) done((now - from) / 10); else requestAnimationFrame(next); };
    requestAnimationFrame(next);
  }));
  console.log(`${test.info().project.name}: ${took.toFixed(0)} ms per picture without a graphics card`);
  await expect.poll(() => read('stored'), { timeout: 30_000 }).toBeGreaterThan(0);
  expect(await painted()).toBe(true);
  const before = await read('stored');
  await drop.click();
  await drop.focus();
  await page.keyboard.press('Enter');
  await page.locator('.intro').click({ position: { x: 720, y: 420 } });
  await expect.poll(() => read('stored'), { timeout: 40_000 }).toBeGreaterThan(before + 1);
  expect(await read('lost')).toBe(0);
  await page.locator('footer').getByRole('button', { name: 'Motion effects' }).click();
  await expect(drop).toHaveCount(0);
  await expect.poll(painted, { message: 'one still picture stays' }).toBe(true);
  expect(problems).toEqual([]);
});

test('the name answers a block, and a message leads down to the logo', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1366, height: 660 }); // low, so the counters are one line, with the button in it
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
  const problems = await open(page, { motion: 'on' });
  const head = page.locator('.courier i').first();
  await expect(head).toBeAttached();
  await expect(head, 'still in the name').toHaveCSS('opacity', '0');
  await page.getByRole('button', { name: 'drop a block' }).click();
  await expect(head, 'the name has sent it on').toHaveCSS('opacity', '1', { timeout: 40_000 });
  const middle = (at: string) => page.locator(at).first().evaluate((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] as const; });
  const apart = async (a: string, b: string) => { const [p, q] = [await middle(a), await middle(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  for (const id of ['work', 'experience', 'about']) {
    // Further down the page it runs a little ahead of the reader, so look for the place where it calls.
    let k = 0;
    await expect.poll(async () => {
      await page.locator(`#${id} .cmd`).evaluate((el, height) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * height, behavior: 'instant' }), 0.45 + 0.1 * (k++ % 5));
      await page.waitForTimeout(900);
      return apart('.courier i', `#${id} .cmd i`);
    }, { message: id, timeout: 30_000 }).toBeLessThan(3);
  }
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect.poll(() => apart('.courier i', '#contact .k-core'), { timeout: 20_000 }).toBeLessThan(3);
  await expect(head, 'it is part of the logo now').toHaveCSS('opacity', '0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.locator('footer').getByRole('button', { name: 'Motion effects' }).click();
  await expect(page.locator('.courier')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the trail stays a line when the browser repeats a time, and the logo opens undisturbed', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // Pictures come in pairs with the same time, as some browsers do.
  await page.addInitScript(() => {
    sessionStorage.setItem('intro-seen', '1');
    const real = window.requestAnimationFrame.bind(window);
    let time = 0, n = 0;
    window.requestAnimationFrame = (fn) => real((t) => { if (n++ % 2 === 0) time = t; fn(time); });
    const seen = window as unknown as { widest: number; pulses: string[] };
    seen.widest = 0;
    seen.pulses = [];
    const look = () => {
      for (const el of document.querySelectorAll('.courier i:not(:first-child)')) {
        const b = el.getBoundingClientRect();
        if (Number(getComputedStyle(el).opacity) > 0) seen.widest = Math.max(seen.widest, Math.min(b.width, b.height));
      }
      real(look);
    };
    real(look);
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const duration = (args[1] as KeyframeAnimationOptions | undefined)?.duration;
      if (this.matches('#contact .k-core') && duration === 460) seen.pulses.push(this.closest<HTMLElement>('.kernel')!.dataset['state']!);
      return animate.apply(this, args);
    };
  });
  const problems = await open(page, { motion: 'on' });
  await expect(page.locator('.courier')).toBeAttached();
  await readThrough(page);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect(page.locator('#contact .kernel')).toHaveAttribute('data-state', 'done', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => { const { widest, pulses } = window as unknown as { widest: number; pulses: string[] }; return { widest, pulses }; });
  expect(seen.widest, 'a line, never a sheet').toBeGreaterThan(0);
  expect(seen.widest).toBeLessThan(3.5);
  expect(seen.pulses.filter((state) => state !== 'done')).toEqual([]);
  expect(problems).toEqual([]);
});

test('the motion switch is in reach: in the header, on a phone under the name', async ({ page }) => {
  await open(page, { motion: 'on' });
  for (const [width, at, not] of [[1366, 'header', '.intro'], [820, 'header', '.intro'], [390, '.intro', 'header'], [320, '.intro', 'header']] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator(`${at} [data-motion-toggle]`), `${width}px`).toBeVisible();
    await expect(page.locator(`${not} [data-motion-toggle]`), `${width}px`).toBeHidden();
  }
  const button = page.locator('.intro [data-motion-toggle]');
  await button.click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(button, 'the counters go, the switch stays').toBeVisible();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  // What the visitor starts still moves.
  await page.getByRole('button', { name: 'Send a message' }).click();
  await expect(page.locator('.packet').first()).toBeAttached();
});

test('text on the dots has its soft border, text on a surface has none', async ({ page }) => {
  await open(page, { motion: 'off' });
  for (const at of ['.tagline', '.eyebrow span', '.facts dd', '#about .lede', '#contact .v', '.ftr p']) {
    await expect(page.locator(at).first(), at).not.toHaveCSS('text-shadow', 'none');
  }
  for (const at of ['.btn', '.feat .summary', '.card .summary', 'header nav a']) await expect(page.locator(at).first(), at).toHaveCSS('text-shadow', 'none');
});

test.describe('on a laptop at 150%', () => {
  test.use({ deviceScaleFactor: 1.5, viewport: { width: 1088, height: 760 } });
  test('the pixel font sits on whole pixels and the first screen still fits', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'ignores deviceScaleFactor in media queries');
    await open(page, { motion: 'on' });
    const size = await page.locator('.cmd').first().evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize) * devicePixelRatio);
    expect(size).toBeCloseTo(22, 1);
    const at = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { hud: box('.na').top - box('.hud').bottom, facts: box('.facts').left - box('.tagline').right, name: innerHeight - box('.na').bottom };
    });
    expect(at.hud).toBeGreaterThan(0);
    expect(at.facts).toBeGreaterThan(0);
    expect(at.name).toBeGreaterThanOrEqual(0);
  });
});

test('the machine font loads from the site itself', async ({ page }) => {
  const problems = await open(page, { motion: 'off' });
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Departure Mono"'))).toBe(true);
  await expect(page.locator('.cmd').first()).toHaveCSS('font-family', /Departure Mono/);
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

test('a quick hand leaves no gap: every tile on its way takes its turn', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a pointer');
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
  const problems = await open(page, { motion: 'on' });
  const row = page.locator('h1 .na-row').first();
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 6; // the top tiles of the first line
  // Resting between the two lines keeps new runs from starting; one that is under way needs up to two seconds.
  await page.mouse.move(box.x + 4, box.y + box.height + 3);
  await page.waitForTimeout(2500);
  await expect(page.locator('h1 .na-x + .na-x')).toHaveCount(0, { timeout: 15_000 });
  // Written down as it happens: on a slow machine the first tiles are done before the hand arrives.
  await row.evaluate((el) => new MutationObserver((all) => { for (const m of all) if (m.addedNodes.length) (m.target as HTMLElement).dataset['touched'] = ''; }).observe(el, { childList: true, subtree: true }));
  await page.mouse.move(box.x + 4, y);
  await page.mouse.move(box.x + box.width - 4, y, { steps: 6 }); // about five tiles between two events
  await expect(row.locator('.na-c[data-at^="0"]:not([data-touched])')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the first S moves like every other letter, on every visit', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('intro-seen', '1'));
  const problems = await open(page, { motion: 'on' });
  const s = page.locator('h1 .kernel');
  await expect(s.locator('.na-c[data-at="01"]'), 'its stripes turn into dots').toHaveAttribute('data-t', 'sq-dots', { timeout: 15_000 });
  await expect(s.locator('.k-core'), 'its square stays').toHaveCount(1);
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
