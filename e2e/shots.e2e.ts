import { expect, test } from '@playwright/test';
import { MODES, open, readThrough } from './open';

// Pictures for a person to look at: every mode on a phone, a tablet and a laptop.
const SCREENS = { phone: [390, 844], tablet: [820, 1180], laptop: [1440, 900] } as const;

for (const [screen, [width, height]] of Object.entries(SCREENS)) {
  for (const mode of MODES) {
    test(`${screen} ${mode}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, { mode, motion: 'on' });
      await expect(page.locator('.brand .kernel')).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
      await page.screenshot({ path: `shots/${screen}-${mode}-top.png` });
      await page.getByRole('button', { name: 'Color mode' }).click();
      await page.screenshot({ path: `shots/${screen}-${mode}-switch.png` });
      await page.keyboard.press('Escape');
      await readThrough(page);
      await expect(page.locator('#contact .kernel')).toHaveAttribute('data-state', 'done', { timeout: 15_000 });
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(700);
      await page.screenshot({ path: `shots/${screen}-${mode}-full.png`, fullPage: true });
    });
  }
}
