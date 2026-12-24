// Runs against the analytics build (test GA4 ID and contact) from scripts/e2e-server.mjs.
// Google is never contacted: every Google request is recorded, gtag.js is answered with a stub
// and everything else is aborted.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ID = 'G-E2ETEST123';
const CONSENT_KEY = 'toddysm-analytics-consent';
const THEME_KEY = 'toddysm-site-theme';
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const GOOGLE = /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|google\.com)$/;

async function trackGoogle(page: Page) {
  const requests: string[] = [];
  await page.route(
    (url) => GOOGLE.test(url.hostname),
    async (route) => {
      requests.push(route.request().url());
      if (route.request().url().startsWith('https://www.googletagmanager.com/gtag/js')) {
        await route.fulfill({ contentType: 'text/javascript', body: 'window.__gtagLoaded = (window.__gtagLoaded || 0) + 1;' });
      } else {
        await route.abort();
      }
    },
  );
  return requests;
}

const gaCookies = async (page: Page) => (await page.context().cookies()).filter((cookie) => /^_ga(_|$)/.test(cookie.name));
const consentCalls = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { dataLayer?: IArguments[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((entry) => entry[0] === 'consent'),
  );
const banner = (page: Page) => page.locator('[data-consent-banner]');
const accept = (page: Page) => page.getByRole('button', { name: 'Accept analytics cookies' });
const reject = (page: Page) => page.getByRole('button', { name: 'Reject analytics cookies' });
const gtagLoaded = (page: Page) => page.evaluate(() => (window as unknown as { __gtagLoaded?: number }).__gtagLoaded ?? 0);
const ALL_DENIED = { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };

test('first visit shows equal choices and loads nothing from Google', async ({ page }) => {
  const requests = await trackGoogle(page);
  await page.goto('/');
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).toContainText('Nothing is set unless you accept. How analytics is used');
  const style = (button: ReturnType<typeof accept>) =>
    button.evaluate((element) => {
      const css = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return { className: element.className, font: css.font, color: css.color, background: css.backgroundColor, border: css.border, height: box.height };
    });
  expect(await style(accept(page))).toEqual(await style(reject(page)));
  await expect(page.locator('[data-consent-banner] input:checked, [data-consent-banner] [aria-pressed="true"]')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
  expect(await gaCookies(page)).toEqual([]);
  expect(await consentCalls(page)).toEqual([['consent', 'default', ALL_DENIED]]);
});

test('ignoring the banner is not consent', async ({ page }) => {
  const requests = await trackGoogle(page);
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
});

test('Reject loads nothing, and the choice persists across reloads and pages', async ({ page }) => {
  const requests = await trackGoogle(page);
  await page.goto('/');
  await reject(page).click();
  await expect(banner(page)).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Analytics cookies rejected');
  for (const path of ['/', '/privacy/']) {
    await page.goto(path);
    await expect(banner(page)).toBeHidden();
  }
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
  expect(await gaCookies(page)).toEqual([]);
});

test('Accept loads GA4 with only analytics storage granted, and persists', async ({ page }) => {
  const requests = await trackGoogle(page);
  await page.goto('/');
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  expect(requests).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`]);
  expect(await consentCalls(page)).toEqual([
    ['consent', 'default', ALL_DENIED],
    ['consent', 'update', { analytics_storage: 'granted' }],
  ]);
  const config = await page.evaluate(() =>
    ((window as unknown as { dataLayer: IArguments[] }).dataLayer.map((entry) => Array.from(entry)).find((entry) => entry[0] === 'config')),
  );
  expect(config).toEqual(['config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false }]);

  await page.goto('/privacy/');
  await expect(banner(page)).toBeHidden();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
});

test('Cookie settings withdraws consent: deletes the _ga cookies and stops Google Analytics', async ({ page, baseURL }) => {
  const requests = await trackGoogle(page);
  await page.goto('/');
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await page.context().addCookies([
    { name: '_ga', value: 'GA1.1.123.456', url: baseURL! },
    { name: `_ga_${ID.slice(2)}`, value: 'GS1.1.123', url: baseURL! },
  ]);
  expect(await gaCookies(page)).toHaveLength(2);

  const settings = page.getByRole('contentinfo').getByRole('link', { name: 'Cookie settings' });
  await settings.click();
  await expect(banner(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Analytics cookies' })).toBeFocused();
  await reject(page).click();
  await expect(banner(page)).toBeHidden();
  await expect(settings).toBeFocused();
  expect(await gaCookies(page)).toEqual([]);
  expect(await page.evaluate((id) => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], ID)).toBe(true);
  expect((await consentCalls(page)).at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);

  requests.length = 0;
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
  expect(await gtagLoaded(page)).toBe(0);
});

test('Cookie settings can change a rejection to acceptance', async ({ page }) => {
  await trackGoogle(page);
  await page.goto('/');
  await reject(page).click();
  await page.getByRole('contentinfo').getByRole('link', { name: 'Cookie settings' }).click();
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await page.reload();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await expect(banner(page)).toBeHidden();
});

test('a choice made under an older policy version asks again', async ({ page }) => {
  const requests = await trackGoogle(page);
  await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ version: 0, choice: 'accepted' })), CONSENT_KEY);
  await page.goto('/');
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
});

test('the privacy page covers analytics, cookies, legal basis, retention, withdrawal and contact', async ({ page }) => {
  await trackGoogle(page);
  await page.goto('/privacy/');
  const article = page.getByRole('article');
  for (const text of [
    'Who runs this site',
    'With your consent, Google Analytics collects',
    '_ga',
    'The legal basis is your consent',
    'outside the European Economic Area',
    'keeps the collected data for 2 months',
    'Rejecting deletes the analytics cookies',
    'including the United States. See how Google uses data.',
    'open an issue on GitHub. Don\'t post personal information',
  ]) {
    await expect(article, text).toContainText(text);
  }
  await expect(article.getByRole('link', { name: 'privacy@example.com' })).toHaveAttribute('href', 'mailto:privacy@example.com');
});

for (const mode of ['light', 'dark'] as const) {
  test(`the open banner has no WCAG 2.2 A/AA violations in ${mode} mode`, async ({ page }) => {
    await trackGoogle(page);
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, mode]);
    await page.goto('/');
    await expect(banner(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('the banner works by keyboard and does not trap focus', async ({ page }) => {
  const requests = await trackGoogle(page);
  await page.goto('/');
  const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    seen.push(await focused());
  }
  expect(seen).toContain('Accept analytics cookies');
  expect(seen).toContain('Reject analytics cookies');
  // Focus moves on past the banner to the rest of the page.
  expect(seen).toContain('Skip to content');
  await reject(page).focus();
  await page.keyboard.press('Enter');
  await expect(banner(page)).toBeHidden();
  expect(requests).toEqual([]);
});
