import { ANSWER_CITATIONS, PLAYER, QUESTION } from './data';
import { expect, t, test } from './fixtures';

test.beforeEach(({ api }) => {
  api.signIn(PLAYER);
});

test('ask a question: streamed answer with bold and citations, then the cited article', async ({
  page,
  api,
}) => {
  await page.goto('/chat');
  await expect(page.getByText(t('chat.quota_left', { n: 3, limit: 5 }))).toBeVisible();

  await page.getByRole('textbox', { name: t('chat.placeholder') }).fill(QUESTION);
  await page.getByRole('button', { name: t('chat.send') }).click();

  const answer = page.locator('article.msg--assistant');
  await expect(answer).toContainText('The referee then awards a');
  // `start` gave the conversation: the URL follows it.
  await expect(page).toHaveURL(/\/chat\?c=\d+$/);
  await expect(page.locator('article.msg--user')).toHaveText(QUESTION);
  // `**…**` becomes <strong>, `[n]` a citation button; no raw marks left.
  await expect(answer.locator('strong')).toHaveText([
    'not push the ball under water',
    'free throw',
  ]);
  await expect(answer.locator('.msg__text')).not.toContainText('**');
  await expect(answer.locator('.msg__text')).not.toContainText('[1]');
  const cites = answer.getByRole('button', { name: /^WP / });
  await expect(cites).toHaveText(['1', '2']);

  // The answer was counted; the conversation joins the history.
  await expect(page.getByText(t('chat.quota_left', { n: 2, limit: 5 }))).toBeVisible();
  await page.getByRole('button', { name: t('chat.history') }).click();
  await expect(page.getByRole('navigation', { name: t('chat.history') })).toContainText(QUESTION);

  // Open citation 1: its quote, then the article it comes from.
  await answer.getByRole('button', { name: ANSWER_CITATIONS[0].label }).click();
  await expect(answer.locator('.cite-pop__quote')).toHaveText(ANSWER_CITATIONS[0].quote);
  await answer.getByRole('link', { name: t('chat.read_article') }).click();
  await expect(page).toHaveURL(/\/rules\/article\/102\?hl=102$/);
  await expect(page.getByRole('heading', { name: '8.2' })).toBeVisible();
  await expect(
    page.getByText('A player who is tackled must not push the ball under the surface on purpose.'),
  ).toBeVisible();
  expect(api.calls).toContain('POST ask/');
});

test('no question left today: the counter says so and the API refusal is explained', async ({
  page,
  api,
}) => {
  api.remaining = 0;
  api.quotaExceeded = true;
  await page.goto('/chat');
  await expect(page.locator('.quota.empty')).toContainText(
    t('chat.quota_none', { time: '' }).split(' New')[0],
  );

  await page.getByRole('textbox', { name: t('chat.placeholder') }).fill(QUESTION);
  await page.getByRole('button', { name: t('chat.send') }).click();
  await expect(page.getByRole('alert')).toHaveText(t('errors.quota_exceeded'));
  // The question goes back into the box, nothing was added to the thread.
  await expect(page.getByRole('textbox', { name: t('chat.placeholder') })).toHaveValue(QUESTION);
  await expect(page.locator('article.msg')).toHaveCount(0);
});

test('reopen a past conversation from the history', async ({ page }) => {
  await page.goto('/chat');
  // Hidden by default: the top-left button shows it.
  await page.getByRole('button', { name: t('chat.history') }).click();
  await page.getByRole('link', { name: 'Time-out in the last minute' }).click();
  await expect(page).toHaveURL(/\/chat\?c=41$/);
  await expect(page.locator('article.msg--assistant strong').first()).toHaveText(
    'not push the ball under water',
  );
});

test('phone: history and new question share the top row, the drawer opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/chat');
  const history = page.locator('.history-toggle button');
  const fresh = page.getByRole('button', { name: t('chat.new') });
  const title = page.getByRole('heading', { level: 1 });
  const [h, n, ti] = await Promise.all([history.boundingBox(), fresh.boundingBox(), title.boundingBox()]);
  // Same row, history on the left, both above the title.
  expect(Math.abs(h!.y - n!.y)).toBeLessThan(4);
  expect(h!.x).toBeLessThan(n!.x);
  expect(Math.abs(h!.height - n!.height)).toBeLessThan(1);
  expect(h!.y + h!.height).toBeLessThanOrEqual(ti!.y);
  await history.click();
  await expect(page.locator('.p-drawer-left')).toContainText('Time-out in the last minute');
});

test('rules: chapters, an article, and the search', async ({ page }) => {
  await page.goto('/rules');
  await page.getByRole('button', { name: '20. Ordinary fouls' }).click();
  await page.getByRole('link', { name: '20.1', exact: true }).click();
  await expect(page).toHaveURL(/\/rules\/article\/201$/);
  await page.goto('/rules');
  await page.getByRole('searchbox', { name: t('rules.search') }).fill('free throw');
  await page.getByRole('searchbox', { name: t('rules.search') }).press('Enter');
  await expect(page).toHaveURL(/\/rules\?q=free%20throw$/);
  await expect(page.locator('article.hit')).toHaveCount(2);
});
