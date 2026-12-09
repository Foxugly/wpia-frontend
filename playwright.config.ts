import { defineConfig, devices } from '@playwright/test';

import { BASE_URL } from './e2e/mock-api';

/**
 * End-to-end tests (`npm run e2e`): the production build served by e2e/serve.mjs,
 * the API mocked in the page (e2e/mock-api.ts). No backend, no AI key. Chromium only.
 * The screenshots (`npm run screenshots`) have their own config.
 */
export default defineConfig({
  testDir: 'e2e',
  testIgnore: 'screenshots/**',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `${BASE_URL}/index.html`,
    reuseExistingServer: !process.env['CI'],
    timeout: 30_000,
  },
});
