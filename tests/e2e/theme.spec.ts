import { expect, test } from '@playwright/test';

const KEY = 'toddysm-site-theme';

test('follows the system setting when nothing is stored', async ({ browser }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await context.close();
  }
});

test('toggle is reachable and operable by keyboard, exposes name and state, and persists', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Dark mode' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  for (let i = 0; i < 10 && !(await toggle.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(toggle).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('dark');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Dark mode' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('light');
});

test('a stored choice overrides the system setting', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript((key) => localStorage.setItem(key, 'light'), KEY);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('applies a stored mode before first paint', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript((key) => {
    localStorage.setItem(key, 'dark');
    const state = window as unknown as { firstTheme?: { theme?: string; bodyParsed: boolean } };
    new MutationObserver(() => {
      state.firstTheme ??= {
        theme: document.documentElement.dataset.theme,
        bodyParsed: document.body !== null,
      };
    }).observe(document, { attributes: true, attributeFilter: ['data-theme'], subtree: true });
  }, KEY);
  await page.goto('/');
  const first = await page.evaluate(() => (window as unknown as { firstTheme?: unknown }).firstTheme);
  // The mode was set while only <head> existed, so the first paint already uses it.
  expect(first).toEqual({ theme: 'dark', bodyParsed: false });
});
