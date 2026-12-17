import { PASSWORD, PLAYER, SUPERADMIN, TOTP } from './data';
import { expect, t, test } from './fixtures';

test('superadmin: TOTP sign-in, then every administration tab', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel(t('login.email')).fill(SUPERADMIN.email);
  await page.locator('#login-password').fill(PASSWORD);
  await page.getByRole('button', { name: t('login.submit') }).click();
  await page.getByLabel(t('auth.mfa.code')).fill(TOTP);
  await page.getByRole('button', { name: t('auth.mfa.validate') }).click();
  await expect(page).toHaveURL(/\/admin\/versions$/);
  await expect(page.getByText('wp-2025-en.pdf')).toBeVisible();

  const tab = (page: string) => `p-tab[data-page="${page}"]`;
  // The open questions, counted on their tab.
  await expect(page.locator(tab('questions')).locator('.tab-count')).toHaveText('3');
  await page.locator(tab('users')).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByText('referee@example.test')).toBeVisible();

  await page.locator(tab('plans')).click();
  await expect(page).toHaveURL(/\/admin\/plans$/);
  await expect(page.getByRole('cell', { name: 'Federation' })).toBeVisible();

  await page.locator(tab('costs')).click();
  await expect(page).toHaveURL(/\/admin\/costs$/);
  // The day chart: one bar per day of the period (30 by default).
  const dayChart = page.getByRole('img', { name: t('admin.costs.chart_day') });
  await expect(dayChart).toBeVisible();
  await expect(dayChart.locator('path.bar')).toHaveCount(30);
  await page.getByRole('tab', { name: t('admin.costs.by_user') }).click();
  await expect(
    page.getByRole('img', { name: t('admin.costs.chart_user') }).locator('path.bar'),
  ).toHaveCount(3);
  await page.getByRole('tab', { name: t('admin.costs.by_model') }).click();
  await expect(
    page.getByRole('img', { name: t('admin.costs.chart_model') }).locator('path.bar'),
  ).toHaveCount(3);
  await page.getByRole('tab', { name: t('admin.costs.by_question') }).click();
  await expect(page.getByText('How long does an exclusion last in extra time?')).toBeVisible();

  for (const name of ['interpretations', 'glossary', 'questions'] as const) {
    await page.locator(tab(name)).click();
    await expect(page).toHaveURL(new RegExp(`/admin/${name}$`));
  }
  await expect(
    page.getByText('Can the goalkeeper score directly from a goal throw?'),
  ).toBeVisible();
});

test('the old « Signalements » page opens « Questions » on the reported answers', async ({ page, api }) => {
  api.signIn(SUPERADMIN);
  await page.goto('/admin/feedback');
  await expect(page).toHaveURL(/\/admin\/questions\?reason=feedback$/);
  await expect(page.locator('p-tab[data-page="feedback"]')).toHaveCount(0);
  await expect(page.locator('.reason-filter')).toHaveValue('feedback');
  const cards = page.locator('article.gap');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('How long is an exclusion?');
});

test("a report: what to do with it, and its comment edited", async ({ page, api }) => {
  api.signIn(SUPERADMIN);
  await page.goto('/admin/questions?reason=feedback');
  const card = page.locator('article.gap').filter({ hasText: 'How long is an exclusion?' });
  await card.getByRole('button', { name: t('admin.questions.report_help') }).focus();
  await expect(page.getByRole('tooltip')).toContainText(t('admin.questions.handled'));

  await card.getByRole('button', { name: t('admin.questions.edit_comment') }).click();
  const dialog = page.getByRole('dialog', { name: t('admin.questions.edit_comment') });
  const comment = dialog.getByLabel(t('admin.questions.comment'));
  await expect(comment).toHaveValue('The answer forgot the case of a penalty.');
  await comment.fill('Penalty case missing, see 21.10.');
  await dialog.getByRole('button', { name: t('common.save') }).click();
  await expect(dialog).toBeHidden();
  await expect(card.locator('.report-comment')).toHaveText('Penalty case missing, see 21.10.');
});

test('interpretations: the guide, then the history of one', async ({ page, api }) => {
  api.signIn(SUPERADMIN);
  await page.goto('/admin/interpretations');
  await page.getByRole('button', { name: t('admin.guide.open') }).click();
  const guide = page.getByRole('dialog', { name: t('admin.guide.title') });
  await expect(guide.getByRole('heading', { name: t('admin.guide.example.title') })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();

  const card = page.locator('article.card').filter({ hasText: 'Ball under water during a counter-attack' });
  await card.getByRole('button', { name: t('admin.interpretations.history') }).click();
  const history = page.getByRole('dialog');
  await expect(history.getByText(t('admin.history.action.edit'))).toBeVisible();
  await expect(history.getByText(t('admin.history.action.create'))).toBeVisible();
  await expect(history.locator('ins')).toHaveText('intent of the ');
});

test('plans: add, edit and delete one', async ({ page, api }) => {
  api.signIn(SUPERADMIN);
  await page.goto('/admin/plans');
  const rows = page.locator('.admin-table tbody tr');
  await expect(rows).toHaveCount(3);

  // Add
  await page.getByRole('button', { name: t('common.add') }).click();
  const dialog = page.getByRole('dialog', { name: t('admin.plans.new') });
  await dialog.getByLabel(t('admin.plans.name')).fill('Club');
  await dialog.getByLabel(t('admin.plans.daily')).fill('20');
  await dialog.getByRole('button', { name: t('common.save') }).click();
  await expect(dialog).toBeHidden();
  const club = rows.filter({ hasText: 'Club' });
  await expect(club).toContainText('20');
  await expect(rows).toHaveCount(4);

  // Edit
  await club.getByRole('button', { name: t('common.edit') }).click();
  const edit = page.getByRole('dialog', { name: t('admin.plans.edit') });
  await expect(edit.getByLabel(t('admin.plans.name'))).toHaveValue('Club');
  await edit.getByLabel(t('admin.plans.name')).fill('Club pro');
  // ngModel fills the dialog a tick after it opens: wait for it, then empty the
  // number field with the keyboard, again until it stays empty.
  const daily = edit.getByLabel(t('admin.plans.daily'));
  await expect(daily).toHaveValue('20');
  await expect(async () => {
    await daily.click();
    await daily.press('ControlOrMeta+a');
    await daily.press('Backspace');
    await expect(daily).toHaveValue('', { timeout: 500 });
  }).toPass();
  await expect(edit.getByLabel(t('admin.plans.name'))).toHaveValue('Club pro');
  await edit.getByRole('button', { name: t('common.save') }).click();
  const pro = rows.filter({ hasText: 'Club pro' });
  await expect(pro).toContainText(t('admin.plans.unlimited'));

  // Delete, after the confirmation
  await pro.getByRole('button', { name: t('common.delete') }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: t('common.delete') })
    .click();
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'Club' })).toHaveCount(0);
  expect(api.plans.map((p) => p.name)).toEqual(['Free', 'Referee', 'Federation']);
});

test('a player is kept out of the administration', async ({ page, api }) => {
  api.signIn(PLAYER);
  await page.goto('/admin/plans');
  await expect(page).toHaveURL(/\/chat$/);
});
