import { expect, test } from '@playwright/test';

test('renders the portfolio through SiteLayout with its own title and logo', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('toddysm');
  const banner = page.getByRole('banner');
  // The title is visually hidden but still names the home link.
  const home = banner.getByRole('link', { name: 'toddysm', exact: true });
  await expect(home).toHaveAttribute('href', '/');
  const title = (await home.locator('span').boundingBox()) ?? { width: 0, height: 0 };
  expect(title.width * title.height).toBeLessThanOrEqual(1);
  const logo = banner.locator('img[src="/logo.png"]');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await expect(logo).toBeVisible();
    expect(await logo.boundingBox(), colorScheme).toMatchObject({ width: 96, height: 96 });
  }
  await expect(page.locator('#projects')).toBeVisible();
  // The portfolio is served from `/`, so the separate shared home link isn't needed.
  await expect(page.locator('[data-shared-home]')).toHaveCount(0);
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Toddy Mladenov');
});

for (const path of ['/', '/privacy/']) {
  test(`${path} has no header menu and links About from the footer`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('link')).toHaveCount(1);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'About', exact: true })).toHaveAttribute(
      'href',
      'https://toddysm.com/about/',
    );
  });
}

for (const path of ['/', '/privacy/']) {
  test(`${path} has no horizontal scrolling at 320 px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: 'Dark mode' })).toBeInViewport();
  });
}

test('content links are underlined while the header home link stays plain', async ({ page }) => {
  await page.goto('/');
  const decoration = (region: 'banner' | 'contentinfo', name: string) =>
    page
      .getByRole(region)
      .getByRole('link', { name, exact: true })
      .evaluate((el) => getComputedStyle(el).textDecorationLine);
  expect(await decoration('contentinfo', 'Site source')).toContain('underline');
  expect(await decoration('contentinfo', 'About')).toContain('underline');
  expect(await decoration('banner', 'toddysm')).toBe('none');
});

test('a non-square logo keeps its aspect ratio', async ({ page }) => {
  await page.goto('/');
  const logo = page.getByRole('banner').locator('img').first();
  const wordmark = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="32" viewBox="0 0 96 32"><rect width="96" height="32"/></svg>';
  await logo.evaluate(async (img: HTMLImageElement, svg: string) => {
    img.setAttribute('width', '96');
    img.setAttribute('height', '32');
    img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await img.decode();
  }, wordmark);
  const box = await logo.boundingBox();
  expect(box?.height).toBe(96);
  expect(box?.width).toBe(288);
});

test('links the toddysm.com icons, all served from this site', async ({ page, request }) => {
  await page.goto('/');
  const icons = await page.locator('head link[rel="icon"], head link[rel="apple-touch-icon"]').evaluateAll((links) =>
    links.map((link) => ({
      rel: link.getAttribute('rel'),
      sizes: link.getAttribute('sizes'),
      href: link.getAttribute('href') ?? '',
    })),
  );
  expect(icons).toEqual([
    { rel: 'icon', sizes: '32x32', href: '/favicon-32.png' },
    { rel: 'icon', sizes: '192x192', href: '/favicon-192.png' },
    { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
  ]);
  for (const icon of [...icons, { href: '/logo.png' }]) {
    const response = await request.get(icon.href);
    expect(response.status(), icon.href).toBe(200);
    expect(response.headers()['content-type'], icon.href).toContain('image/png');
  }
});

test('makes no requests to other origins', async ({ page, baseURL }) => {
  expect(baseURL).toBeTruthy();
  const origin = new URL(baseURL as string).origin;
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol !== 'data:' && url.origin !== origin) external.push(request.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);
});
