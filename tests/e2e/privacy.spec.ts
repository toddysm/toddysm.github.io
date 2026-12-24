import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const KEY = 'toddysm-site-theme';
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

// The default build has no PUBLIC_GA4_ID; analytics.spec.ts covers the analytics build.
test('privacy page explains that no analytics is used and how to ask questions', async ({ page }) => {
  await page.goto('/privacy/');
  await expect(page).toHaveTitle('Privacy · toddysm');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
  await expect(page.locator('time').first()).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole('heading', { name: 'Who runs this site' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No analytics' })).toBeVisible();
  await expect(page.getByText("This site doesn't use analytics or tracking, and it sets no cookies.")).toBeVisible();
  await expect(page.getByRole('link', { name: 'open an issue on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/toddysm/toddysm.github.io/issues',
  );
  await expect(page.getByRole('article')).toContainText("open an issue on GitHub. Don't post personal information in a GitHub issue");
  await expect(page.getByRole('article')).toContainText('see the GitHub General Privacy Statement.');
});

test('every page links to the privacy page, with no consent banner or Cookie settings link', async ({ page }) => {
  for (const path of ['/', '/privacy/']) {
    await page.goto(path);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/privacy/');
    await expect(page.getByRole('link', { name: 'Cookie settings' })).toHaveCount(0);
    await expect(page.locator('[data-consent-banner]')).toHaveCount(0);
  }
});

for (const mode of ['light', 'dark'] as const) {
  test(`privacy page has no WCAG 2.2 A/AA violations in ${mode} mode`, async ({ page }) => {
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, mode]);
    await page.goto('/privacy/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('privacy page links are reachable by keyboard', async ({ page }) => {
  await page.goto('/privacy/');
  const targets = await page
    .locator('a[href], button')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility({ visibilityProperty: true }) || element.matches('.sr-only'))
        .map((element, index) => {
          element.setAttribute('data-kb', String(index));
          return String(index);
        }),
    );
  const reached = new Set<string>();
  for (let i = 0; i < targets.length + 3; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => document.activeElement?.getAttribute('data-kb') ?? null);
    if (id !== null) reached.add(id);
  }
  expect(targets.filter((id) => !reached.has(id))).toEqual([]);
});
