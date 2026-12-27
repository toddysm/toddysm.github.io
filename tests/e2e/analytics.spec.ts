// Runs against the analytics build (test GA4 ID and contact) from scripts/e2e-server.mjs.
// No request leaves the test origin: every other request is recorded, gtag.js is answered with a
// stub and everything else is aborted.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { E2E_GA4_ID as ID, E2E_PRIVACY_CONTACT as CONTACT } from '../fixtures/analytics.mjs';

const CONSENT_KEY = 'toddysm-analytics-consent';
const THEME_KEY = 'toddysm-site-theme';
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const GTAG = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
const ALL_DENIED = { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };

// Like gtag.js, the stub would send a final hit while the page unloads unless GA is disabled. Requests
// made during unload can escape page.route, so instead of a real beacon it records the hit in
// localStorage, which survives the reload and never leaves the browser.
const UNLOAD_HIT = '__gaUnloadHit';
const GTAG_STUB = `window.__gtagLoaded = (window.__gtagLoaded || 0) + 1;
addEventListener('pagehide', () => {
  if (window['ga-disable-${ID}'] !== true) localStorage.setItem('${UNLOAD_HIT}', '1');
});`;
const unloadHit = (page: Page) => page.evaluate((key) => localStorage.getItem(key), UNLOAD_HIT);

/** Records every request that leaves the test origin; only gtag.js gets a (stub) answer. */
async function trackExternal(page: Page, baseURL: string | undefined) {
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  await page.route(
    (url) => url.origin !== origin,
    async (route) => {
      const url = route.request().url();
      requests.push(url);
      if (url.startsWith('https://www.googletagmanager.com/gtag/js')) {
        await route.fulfill({ contentType: 'text/javascript', body: GTAG_STUB });
      } else {
        await route.abort();
      }
    },
  );
  return requests;
}

const gaCookies = async (page: Page) => (await page.context().cookies()).filter((cookie) => /^_ga(_|$)/.test(cookie.name));
const seedGaCookies = (page: Page, baseURL: string | undefined) =>
  page.context().addCookies([
    { name: '_ga', value: 'GA1.1.123.456', url: baseURL! },
    { name: `_ga_${ID.slice(2)}`, value: 'GS1.1.123', url: baseURL! },
  ]);
const consentCalls = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { dataLayer?: IArguments[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((entry) => entry[0] === 'consent'),
  );
const gaDisabled = (page: Page) => page.evaluate((id) => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], ID);
const banner = (page: Page) => page.locator('[data-consent-banner]');
const accept = (page: Page) => page.getByRole('button', { name: 'Accept analytics cookies' });
const reject = (page: Page) => page.getByRole('button', { name: 'Reject analytics cookies' });
const settings = (page: Page) => page.getByRole('contentinfo').getByRole('link', { name: 'Cookie settings' });
const gtagLoaded = (page: Page) => page.evaluate(() => (window as unknown as { __gtagLoaded?: number }).__gtagLoaded ?? 0);
const storedChoice = (choice: string, version = 1) => JSON.stringify({ version, choice });

test('first visit shows equal choices and loads nothing from Google', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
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

test('ignoring the banner is not consent', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
});

test('Reject loads nothing, moves focus to the content, and persists across pages', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await page.goto('/');
  await reject(page).focus();
  await page.keyboard.press('Enter');
  await expect(banner(page)).toBeHidden();
  await expect(page.locator('main#main')).toBeFocused();
  await expect(page.getByRole('status')).toContainText('Analytics cookies rejected');
  for (const path of ['/', '/privacy/']) {
    await page.goto(path);
    await expect(banner(page)).toBeHidden();
  }
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
  expect(await gaCookies(page)).toEqual([]);
});

test('Accept loads GA4 with only analytics storage granted, and persists', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await page.goto('/');
  await accept(page).click();
  await expect(page.locator('main#main')).toBeFocused();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  expect(requests).toEqual([GTAG]);
  expect(await consentCalls(page)).toEqual([
    ['consent', 'default', ALL_DENIED],
    ['consent', 'update', { analytics_storage: 'granted' }],
  ]);
  const config = await page.evaluate(() =>
    (window as unknown as { dataLayer: IArguments[] }).dataLayer.map((entry) => Array.from(entry)).find((entry) => entry[0] === 'config'),
  );
  expect(config).toEqual(['config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false }]);

  await page.goto('/privacy/');
  await expect(banner(page)).toBeHidden();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
});

test('withdrawing in Cookie settings reloads without the tag, deletes the _ga cookies and announces it', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await page.goto('/');
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await seedGaCookies(page, baseURL);
  expect(await gaCookies(page)).toHaveLength(2);

  await settings(page).click();
  await expect(banner(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Analytics cookies' })).toBeFocused();
  await expect(banner(page)).toContainText('Current choice: accepted.');
  requests.length = 0;
  await Promise.all([page.waitForEvent('load'), reject(page).click()]);
  // A loaded tag can't be fully stopped in place, so the page reloads without it, and it was disabled
  // before unloading, so it sent no final hit.
  expect(await unloadHit(page)).toBeNull();
  expect(await gtagLoaded(page)).toBe(0);
  expect(await gaDisabled(page)).toBe(true);
  expect(await gaCookies(page)).toEqual([]);
  await expect(banner(page)).toBeHidden();
  await expect(settings(page)).toBeFocused();
  await expect(page.getByRole('status')).toContainText('Analytics cookies rejected');
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
});

test('when the choice cannot be stored, analytics stays off and the page says so', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await page.addInitScript((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new DOMException('blocked', 'SecurityError');
      return setItem.call(this, name, value);
    };
  }, CONSENT_KEY);
  await page.goto('/');
  await accept(page).click();
  await expect(banner(page)).toBeHidden();
  await expect(page.getByRole('status')).toHaveText("Your choice couldn't be saved in this browser, so analytics stays off.");
  await page.waitForLoadState('networkidle');
  expect(await gtagLoaded(page)).toBe(0);
  expect(requests).toEqual([]);
});

test('a rejection that cannot be stored still stops analytics and removes the earlier acceptance', async ({ page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.addInitScript(
    ([key, accepted]) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem(key, accepted);
      }
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name: string, value: string) {
        if (name === key) throw new DOMException('quota', 'QuotaExceededError');
        return setItem.call(this, name, value);
      };
    },
    [CONSENT_KEY, storedChoice('accepted')],
  );
  await page.goto('/');
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await settings(page).click();
  await reject(page).click();
  await expect(page.getByRole('status')).toHaveText("Your choice couldn't be saved in this browser, so analytics stays off.");
  expect(await gaDisabled(page)).toBe(true);
  expect(await page.evaluate((key) => localStorage.getItem(key), CONSENT_KEY)).toBeNull();
  const requests = await trackExternal(page, baseURL);
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await gtagLoaded(page)).toBe(0);
  expect(requests).toEqual([]);
});

test('a session storage failure does not block withdrawal', async ({ page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/');
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  // Assigning sessionStorage.setItem would only store an item named "setItem", so patch the prototype.
  const blocked = await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (this === sessionStorage) throw new DOMException('blocked', 'SecurityError');
      return setItem.call(this, name, value);
    };
    try {
      sessionStorage.setItem('probe', '1');
      return false;
    } catch {
      return true;
    }
  });
  expect(blocked).toBe(true);
  await settings(page).click();
  await Promise.all([page.waitForEvent('load'), reject(page).click()]);
  expect(await unloadHit(page)).toBeNull();
  expect(await gtagLoaded(page)).toBe(0);
  expect(await gaDisabled(page)).toBe(true);
});

test('Cookie settings can change a rejection to acceptance', async ({ page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/');
  await reject(page).click();
  await settings(page).click();
  await expect(banner(page)).toContainText('Current choice: rejected.');
  await accept(page).click();
  await expect(settings(page)).toBeFocused();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await page.reload();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  await expect(banner(page)).toBeHidden();
});

test('withdrawing in one tab stops analytics in the others', async ({ context, page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/');
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  const other = await context.newPage();
  const requests = await trackExternal(other, baseURL);
  await other.goto('/privacy/');
  await expect.poll(() => gtagLoaded(other)).toBe(1);

  requests.length = 0;
  const reloaded = other.waitForEvent('load');
  await Promise.all([page.waitForEvent('load'), settings(page).click().then(() => reject(page).click())]);
  await reloaded;
  expect(await unloadHit(other)).toBeNull();
  expect(await gtagLoaded(other)).toBe(0);
  expect(await gaDisabled(other)).toBe(true);
  await expect(banner(other)).toBeHidden();
  await other.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
});

test('rejecting in one tab hides the first-visit banner in the others', async ({ context, page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/');
  const other = await context.newPage();
  const requests = await trackExternal(other, baseURL);
  await other.goto('/');
  await expect(banner(other)).toBeVisible();
  await reject(page).click();
  await expect(banner(other)).toBeHidden();
  expect(await gaDisabled(other)).toBe(true);
  expect(requests).toEqual([]);
});

test('accepting in one tab hides the banner and starts analytics in the others', async ({ context, page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/');
  const other = await context.newPage();
  await trackExternal(other, baseURL);
  await other.goto('/');
  await expect(banner(other)).toBeVisible();
  await accept(page).click();
  await expect(banner(other)).toBeHidden();
  await expect.poll(() => gtagLoaded(other)).toBe(1);
});

test('a page restored from the back/forward cache applies a withdrawal made meanwhile', async ({ page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/');
  await accept(page).click();
  await expect.poll(() => gtagLoaded(page)).toBe(1);
  // Simulates a restore after another page withdrew consent (no storage event reaches cached pages).
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(
      ([key, value]) => {
        localStorage.setItem(key, value);
        dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      },
      [CONSENT_KEY, storedChoice('rejected')],
    ),
  ]);
  expect(await gtagLoaded(page)).toBe(0);
  expect(await gaDisabled(page)).toBe(true);
});

test('a choice made under an older policy version asks again and clears the _ga cookies', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await seedGaCookies(page, baseURL);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CONSENT_KEY, storedChoice('accepted', 0)]);
  await page.goto('/');
  await expect(banner(page)).toBeVisible();
  expect(await gaCookies(page)).toEqual([]);
  expect(await gaDisabled(page)).toBe(true);
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
});

test('the privacy page covers analytics, cookies, legal basis, retention, rights, withdrawal and contact', async ({ page, baseURL }) => {
  await trackExternal(page, baseURL);
  await page.goto('/privacy/');
  const article = page.getByRole('article');
  for (const text of [
    'Who runs this site',
    'With your consent, Google Analytics collects',
    'clicks on links to other sites',
    '_ga',
    'The legal basis is your consent',
    "as a data processor under Google's data processing terms",
    'outside the European Economic Area, including the United States, under the EU-U.S. Data Privacy Framework',
    'See how Google uses data.',
    "keeps event-level data for 2 months after it's collected, and user-level data linked to cookies or other identifiers for 2 months after your most recent visit.",
    "After that, Google deletes it automatically in a monthly clean-up.",
    'note that value before you reject analytics cookies',
    "doesn't affect the lawfulness of processing before you withdrew it",
    'Rejecting deletes the analytics cookies',
    'right to lodge a complaint with a data protection supervisory authority',
    "open an issue on GitHub. Don't post personal information",
  ]) {
    await expect(article, text).toContainText(text);
  }
  await expect(article.getByRole('link', { name: CONTACT })).toHaveAttribute('href', `mailto:${CONTACT}`);
});

for (const mode of ['light', 'dark'] as const) {
  test(`the banner reopened from Cookie settings has no WCAG 2.2 A/AA violations in ${mode} mode`, async ({ page, baseURL }) => {
    await trackExternal(page, baseURL);
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, mode]);
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CONSENT_KEY, storedChoice('rejected')]);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    await settings(page).click();
    await expect(banner(page)).toContainText('Current choice: rejected.');
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(results.violations).toEqual([]);
  });

  for (const state of ['open', 'dismissed'] as const) {
    for (const path of ['/', '/privacy/']) {
      test(`${path} with the banner ${state} has no WCAG 2.2 A/AA violations in ${mode} mode`, async ({ page, baseURL }) => {
        await trackExternal(page, baseURL);
        await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, mode]);
        if (state === 'dismissed') {
          await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CONSENT_KEY, storedChoice('rejected')]);
        }
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
        await expect(banner(page)).toBeVisible({ visible: state === 'open' });
        const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
        expect(results.violations).toEqual([]);
      });
    }
  }
}

test('the skip link comes first, the banner works by keyboard and does not trap focus', async ({ page, baseURL }) => {
  const requests = await trackExternal(page, baseURL);
  await page.goto('/');
  const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    seen.push(await focused());
  }
  expect(seen[0]).toBe('Skip to content');
  expect(seen).toContain('Accept analytics cookies');
  expect(seen).toContain('Reject analytics cookies');
  // Focus moves on past the banner to the header.
  expect(seen.indexOf('toddysm')).toBeGreaterThan(seen.indexOf('Reject analytics cookies'));
  expect(requests).toEqual([]);
});

test('every link and button on the analytics privacy page is reachable by keyboard', async ({ page, baseURL }) => {
  await trackExternal(page, baseURL);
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

test('the longest footer (with Cookie settings) fits at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/privacy/']) {
    await page.goto(path);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Cookie settings' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
