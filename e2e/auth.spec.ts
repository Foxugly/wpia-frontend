import { PASSWORD, PLAYER, SUPERADMIN, TOTP } from './data';
import { expect, t, test } from './fixtures';

test('a guest is sent to the login page', async ({ page, api }) => {
  await page.goto('/chat');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fchat$/);
  await expect(page.locator('.auth-card .brand')).toHaveText(t('login.title'));
  expect(api.calls).toContain('POST auth/refresh/');
});

test('register, then confirm the address from the mailed link', async ({ page, api }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: t('account.register_link') }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel(t('login.email')).fill('new.player@example.test');
  await page.getByRole('button', { name: t('account.register_submit') }).click();
  await expect(page.getByText(t('account.register_sent'))).toBeVisible();
  expect(api.calls).toContain('POST auth/register/');

  // The link of the mail: /<lang>/signup/<key>.
  await page.goto('/en/signup/signup-key');
  await expect(page.locator('.auth-card .brand')).toHaveText(t('account.signup_title'));
  await page.locator('#reset-password').fill('a long new password');
  await page.locator('#reset-password2').fill('a long new password');
  await page.getByRole('button', { name: t('account.reset_submit') }).click();
  await expect(page.getByText(t('account.signup_done'))).toBeVisible();
});

test('a player signs in with a password and lands on the chat', async ({ page, api }) => {
  await page.goto('/login');
  await page.getByLabel(t('login.email')).fill(PLAYER.email);
  await page.locator('#login-password').fill(PASSWORD);
  await page.getByRole('button', { name: t('login.submit') }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByText(t('chat.empty_title'))).toBeVisible();
  // No administration for a player.
  await expect(page.getByRole('link', { name: t('chrome.nav.admin') })).toHaveCount(0);
  expect(api.session?.email).toBe(PLAYER.email);
});

test('a wrong password is refused', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel(t('login.email')).fill(PLAYER.email);
  await page.locator('#login-password').fill('not the password');
  await page.getByRole('button', { name: t('login.submit') }).click();
  await expect(page.getByRole('alert')).toContainText(t('auth.error.invalid_credentials'));
  await expect(page).toHaveURL(/\/login$/);
});

test('a remembered session survives a reload (refresh cookie)', async ({ page, api }) => {
  api.signIn(PLAYER);
  await page.goto('/rules');
  await expect(page.getByRole('heading', { name: t('chrome.nav.rules') })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/rules$/);
});

test('the superadmin needs a TOTP code', async ({ page, api }) => {
  await page.goto('/login');
  await page.getByLabel(t('login.email')).fill(SUPERADMIN.email);
  await page.locator('#login-password').fill(PASSWORD);
  await page.getByRole('button', { name: t('login.submit') }).click();
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByLabel(t('auth.mfa.code')).fill(TOTP);
  await page.getByRole('button', { name: t('auth.mfa.validate') }).click();
  await expect(page).toHaveURL(/\/chat$/);
  expect(api.session?.is_superuser).toBe(true);
});
