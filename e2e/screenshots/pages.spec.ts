import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Page } from '@playwright/test';

import { PLAYER, QUESTION, SUPERADMIN } from '../data';
import { expect, t, test } from '../fixtures';

const DIR = resolve(process.env['SHOTS_DIR'] ?? resolve(__dirname, '..', '..', 'e2e-screenshots'));
mkdirSync(DIR, { recursive: true });

/** `<page>--<project>.png`, full page, once the network and animations settled. */
async function shot(page: Page, name: string): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: resolve(DIR, `${name}--${test.info().project.name}.png`),
    fullPage: true,
    animations: 'disabled',
  });
}

test('login', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('.auth-card .brand')).toHaveText(t('login.title'));
  await shot(page, '01-login');
});

test('chat with an answer and an open citation', async ({ page, api }) => {
  api.signIn(PLAYER);
  await page.goto('/chat');
  await expect(page.getByText(t('chat.empty_title'))).toBeVisible();
  await shot(page, '02-chat-empty');
  await page.getByRole('textbox', { name: t('chat.placeholder') }).fill(QUESTION);
  await page.getByRole('button', { name: t('chat.send') }).click();
  const answer = page.locator('article.msg--assistant');
  await expect(answer.getByRole('button', { name: 'WP 8.2' })).toBeVisible();
  await answer.getByRole('button', { name: 'WP 8.2' }).click();
  await expect(answer.locator('.cite-pop')).toBeVisible();
  await shot(page, '03-chat-answer');
  // Below 900 px the conversations are in a drawer, opened from the top left.
  const toggle = page.locator('.history-toggle');
  if (await toggle.isVisible()) {
    await toggle.getByRole('button').click();
    await expect(page.locator('.p-drawer-left')).toContainText(QUESTION);
    await shot(page, '03b-chat-history');
  }
});

test('rules list and an article', async ({ page, api }) => {
  api.signIn(PLAYER);
  await page.goto('/rules');
  await page.getByRole('button', { name: '20. Ordinary fouls' }).click();
  await expect(page.getByRole('link', { name: '20.1', exact: true })).toBeVisible();
  await shot(page, '04-rules');
  await page.goto('/rules/article/102');
  await expect(page.getByRole('heading', { name: '8.2' })).toBeVisible();
  await shot(page, '05-article');
});

/** Each tab, with a text that shows its data arrived. */
const ADMIN_TABS = [
  ['versions', 'wp-2025-en.pdf'],
  ['interpretations', 'Free throw taken from the wrong place'],
  ['glossary', 'coup franc'],
  ['feedback', 'The answer forgot the case of a penalty.'],
  ['questions', 'Can the goalkeeper score directly from a goal throw?'],
  ['users', 'referee@example.test'],
  ['plans', 'Federation'],
  ['costs', t('admin.costs.chart_day')],
] as const;

for (const [i, [tab, loaded]] of ADMIN_TABS.entries()) {
  test(`admin ${tab}`, async ({ page, api }) => {
    api.signIn(SUPERADMIN);
    await page.goto(`/admin/${tab}`);
    await expect(page.locator(`p-tab[data-page="${tab}"]`)).toHaveAttribute(
      'data-p-active',
      'true',
    );
    await expect(page.getByText(loaded).first()).toBeVisible();
    await shot(page, `${String(10 + i).padStart(2, '0')}-admin-${tab}`);
  });
}

test('admin versions: the import dialog, a file chosen', async ({ page, api }) => {
  api.signIn(SUPERADMIN);
  await page.goto('/admin/versions');
  await page.locator('p-button.add button').click();
  await page.locator('p-fileupload input[type=file]').setInputFiles({ name: 'invented.md', mimeType: 'text/markdown', buffer: Buffer.from('# 1 INVENTED') });
  await expect(page.getByText('invented.md')).toBeVisible();
  await shot(page, '21-admin-versions-import');
});

test('admin costs: the other charts', async ({ page, api }) => {
  api.signIn(SUPERADMIN);
  await page.goto('/admin/costs');
  for (const [n, key] of (['by_user', 'by_model', 'by_question'] as const).entries()) {
    await page.getByRole('tab', { name: t(`admin.costs.${key}`) }).click();
    await shot(page, `${18 + n}-admin-costs-${key.replace('_', '-')}`);
  }
});
