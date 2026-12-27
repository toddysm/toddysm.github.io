import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { readProjects, type ProjectEntry } from '../../scripts/lib/dist-checks.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const paths = JSON.parse(readFileSync(resolve(root, 'src', 'site-paths.json'), 'utf8')) as { origin: string };

type Project = ProjectEntry & {
  name: string;
  description: string;
  order: number;
  docsFallbackUrl: string;
  contributeUrl: string;
  pagesUrl?: string;
  newsUrl?: string;
  guidesUrl?: string;
};
const projects = (readProjects(resolve(root, 'src', 'content', 'projects')) as Project[]).sort(
  (a, b) => a.order - b.order,
);

test('renders one card per project entry, in order, with working links', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('article[data-project]');
  await expect(cards).toHaveCount(projects.length);
  expect(await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-project')))).toEqual(
    projects.map((project) => project.repo),
  );
  for (const project of projects) {
    const card = page.locator(`article[data-project="${project.repo}"]`);
    await expect(card.getByRole('heading', { level: 3 })).toHaveText(project.name);
    await expect(card).toContainText(project.description);
    const docs = project.pagesLive && project.pagesUrl ? project.pagesUrl : project.docsFallbackUrl;
    await expect(card.getByRole('link', { name: `Repository for ${project.name}` })).toHaveAttribute(
      'href',
      `https://github.com/${project.repo}`,
    );
    await expect(card.getByRole('link', { name: `Docs for ${project.name}` })).toHaveAttribute('href', docs);
    await expect(card.getByRole('link', { name: `Contribute for ${project.name}` })).toHaveAttribute('href', project.contributeUrl);
    await expect(card.getByRole('link', { name: `News for ${project.name}` })).toHaveCount(project.newsUrl ? 1 : 0);
    await expect(card.getByRole('link', { name: `Guides for ${project.name}` })).toHaveCount(project.guidesUrl ? 1 : 0);
  }
});

test('no card links to a project site that is not live yet', async ({ page, baseURL }) => {
  const unpublished = projects.filter((entry) => !entry.pagesLive);
  test.skip(unpublished.length === 0, 'every project entry is marked pagesLive; the content tests cover unpublished entries');
  await page.goto('/');
  const siteOrigins = [paths.origin, new URL(baseURL as string).origin];
  const links = (await page.locator('a[href]').evaluateAll((anchors) => anchors.map((anchor) => (anchor as HTMLAnchorElement).href))).map(
    (href) => new URL(href),
  );
  for (const project of unpublished) {
    const name = project.repo.split('/')[1].toLowerCase();
    const onProjectSite = links.filter(
      (url) => siteOrigins.includes(url.origin) && url.pathname.split('/')[1].toLowerCase() === name,
    );
    expect(onProjectSite.map((url) => url.href)).toEqual([]);
  }
});

test('links the personal site and every profile with an accessible name', async ({ page }) => {
  await page.goto('/');
  const section = page.getByRole('region', { name: 'Elsewhere' });
  const expected = [
    ['toddysm.com', 'https://www.toddysm.com'],
    ['GitHub', 'https://github.com/toddysm'],
    ['LinkedIn', 'https://www.linkedin.com/in/toddysm/'],
    ['X', 'https://x.com/toddysm'],
    ['Bluesky', 'https://bsky.app/profile/toddysm.com'],
    ['Mastodon', 'https://twit.social/@toddysm'],
    ['W Social', 'https://wsocial.eu/profile/toddysm.wsocial.eu'],
    ['YouTube', 'https://www.youtube.com/@ToddySM'],
  ];
  for (const [name, href] of expected) {
    await expect(section.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  }
  await expect(section.getByRole('link')).toHaveCount(expected.length);
});

test('every link and button on the page is reachable by keyboard', async ({ page }) => {
  await page.goto('/');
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
  expect(targets.length).toBeGreaterThan(10);
  expect(targets.filter((id) => !reached.has(id))).toEqual([]);
});

test('has page metadata and a sitemap and robots.txt that list only portfolio pages', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://toddysm.github.io/');
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Sitemap: https://toddysm.github.io/sitemap-index.xml');
  const sitemap = await (await request.get('/sitemap-0.xml')).text();
  expect([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc)).toEqual([
    'https://toddysm.github.io/',
    'https://toddysm.github.io/privacy/',
  ]);
});

test('shows GitHub status on every card and when it was last updated', async ({ page }) => {
  // Built against tests/fixtures/github-api-mock.mjs (see scripts/e2e-server.mjs).
  await page.goto('/');
  const status = (repo: string) => page.locator(`article[data-project="${repo}"] dl[data-status]`);
  for (const project of projects) {
    const list = status(project.repo);
    await expect(list).toHaveAccessibleName(`${project.name} GitHub status`);
    await expect(list.locator('dt')).toHaveText(['Open issues', 'Open pull requests', 'Contributors', 'Latest release', 'Last commit']);
  }
  await expect(status('toddysm/regshape').locator('dd')).toHaveText(['8', '3', '5', /v0\.4\.0\s*\(Nov 2, 2026\)/, 'Dec 20, 2026']);
  await expect(status('toddysm/custos').locator('dd').nth(3)).toHaveText('No release yet');
  await expect(status('toddysm/regtrellis').locator('dd')).toHaveText(Array(5).fill('Unavailable'));
  const updated = page.locator('[data-status-updated] time');
  await expect(updated).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  await expect(updated).toHaveText(/ UTC$/);
});

test('shows a README logo on cards that have one, served from this site', async ({ page, request }) => {
  // Built against tests/fixtures/github-api-mock.mjs: only RegShape's README has a usable logo.
  await page.goto('/');
  const logo = page.locator('article[data-project="toddysm/regshape"] img[data-project-logo]');
  await expect(logo).toHaveAttribute('src', '/project-logos/regshape.webp');
  await expect(logo).toHaveAttribute('alt', '');
  await logo.scrollIntoViewIfNeeded();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await logo.boundingBox()).toMatchObject({ width: 64, height: 64 });
  for (const repo of ['toddysm/custos', 'toddysm/regtrellis']) {
    await expect(page.locator(`article[data-project="${repo}"] img`)).toHaveCount(0);
  }
  const response = await request.get('/project-logos/regshape.webp');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/webp');
});
