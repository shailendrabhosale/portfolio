import { defineConfig, devices } from '@playwright/test';

// Browser tests against the built site, served with its real CSP. Run: npm run build && npm run e2e
const software = { launchOptions: { args: ['--enable-unsafe-swiftshader'] } }; // WebGL without a GPU, for the dot grid

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 45_000,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/serve-dist.mjs 4173', url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env['CI'] },
  projects: [
    { name: 'chrome', testIgnore: /shots/, use: { ...devices['Desktop Chrome'], ...software } },
    { name: 'firefox', testIgnore: /shots/, use: devices['Desktop Firefox'] },
    { name: 'safari', testIgnore: /shots/, use: devices['Desktop Safari'] },
    { name: 'android', testIgnore: /shots/, use: { ...devices['Pixel 7'], ...software } },
    { name: 'iphone', testIgnore: /shots/, use: devices['iPhone 14'] },
    { name: 'shots', testMatch: /shots/, use: { ...devices['Desktop Chrome'], ...software } },
  ],
});
