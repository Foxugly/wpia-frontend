import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { test as base, expect } from '@playwright/test';

import { MockApi } from './mock-api';

type Catalog = { [key: string]: string | Catalog };
const EN = JSON.parse(
  readFileSync(resolve(__dirname, '..', 'public', 'i18n', 'en.json'), 'utf8'),
) as Catalog;

/** The English text of a Transloco key, `{{param}}`s filled: assertions follow the catalog. */
export function t(key: string, params: Record<string, string | number> = {}): string {
  const value = key
    .split('.')
    .reduce<string | Catalog | undefined>((o, k) => (typeof o === 'object' ? o[k] : undefined), EN);
  if (typeof value !== 'string') throw new Error(`e2e: no English text for ${key}`);
  return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) => String(params[name] ?? ''));
}

export interface Options {
  /** Colour scheme stored before the app starts (ThemeService reads localStorage['theme']). */
  theme: 'light' | 'dark';
}

/**
 * `api`: a fresh in-memory wpia-api per test, installed before the first page
 * load. The UI runs in English, light mode unless the test (or a screenshot
 * project) says otherwise; installed for every test, used or not. A test fails if the app called an endpoint the mock
 * does not know.
 */
export const test = base.extend<Options & { api: MockApi }>({
  theme: ['light', { option: true }],
  api: [
    async ({ page, theme }, use) => {
      const api = new MockApi();
      await page.addInitScript((mode) => {
        localStorage.setItem('lang', 'en');
        localStorage.setItem('theme', mode);
      }, theme);
      await api.install(page);
      await use(api);
      expect(api.unhandled, 'API calls the mock does not answer').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
