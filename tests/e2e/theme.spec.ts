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

test("keeps the visitor's choice for the page when storage is unavailable", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage is disabled', 'SecurityError');
    };
    const state = window as unknown as { mediaChanges: number };
    state.mediaChanges = 0;
    // Registered after the theme script's listener, so it runs once the theme has reacted.
    addEventListener('DOMContentLoaded', () => {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => state.mediaChanges++);
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const changes = (count: number) =>
    page.waitForFunction((n) => (window as unknown as { mediaChanges: number }).mediaChanges >= n, count);
  await page.emulateMedia({ colorScheme: 'dark' });
  await changes(1);
  await page.emulateMedia({ colorScheme: 'light' });
  await changes(2);
  expect(await page.locator('html').getAttribute('data-theme')).toBe('dark');
});

test('re-reads the shared preference when restored from the back/forward cache', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // Another page on the domain changed the preference while this one was cached (no storage event).
  await page.evaluate((key) => {
    localStorage.setItem(key, 'dark');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  }, KEY);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('follows the system again when another page clears storage', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript((key) => localStorage.setItem(key, 'dark'), KEY);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => {
    localStorage.clear();
    dispatchEvent(new StorageEvent('storage', { key: null }));
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('follows the system after storage was cleared while the page was in the back/forward cache', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript((key) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key, 'dark');
    }
  }, KEY);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => {
    localStorage.clear();
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
