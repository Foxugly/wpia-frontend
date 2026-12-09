import { defineConfig, devices } from '@playwright/test';

import type { Options } from './fixtures';
import { BASE_URL } from './mock-api';

/**
 * `npm run screenshots` (not in CI): the main pages with mocked data, at 390×844
 * and 1280×800, light and dark, as PNGs in e2e-screenshots/ (ignored) or in
 * $SHOTS_DIR. For a visual review, not an assertion.
 */
const viewports = {
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  desktop: { viewport: { width: 1280, height: 800 } },
};

export default defineConfig<Options>({
  testDir: 'screenshots',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: BASE_URL },
  projects: (['light', 'dark'] as const).flatMap((theme) =>
    Object.entries(viewports).map(([size, device]) => ({
      name: `${size}-${theme}`,
      use: { ...devices['Desktop Chrome'], ...device, theme, colorScheme: theme },
    })),
  ),
  webServer: {
    command: 'node serve.mjs',
    url: `${BASE_URL}/index.html`,
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
