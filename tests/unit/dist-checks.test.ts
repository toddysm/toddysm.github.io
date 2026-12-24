import { describe, expect, it } from 'vitest';
import { checkSitemap, checkTopLevel, checkUnpublishedLinks } from '../../scripts/lib/dist-checks.mjs';
import paths from '../../src/site-paths.json';

const projects = [
  { id: 'regshape', repo: 'toddysm/regshape', pagesLive: false },
  { id: 'custos', repo: 'toddysm/custos', pagesLive: true },
];
const { reserved } = paths;

describe('checkTopLevel', () => {
  it('accepts reserved portfolio paths', () => {
    expect(checkTopLevel(['_astro', 'index.html', 'robots.txt', 'sitemap-index.xml'], { reserved, projects })).toEqual([]);
  });

  it('fails a build that emits a path named after a featured repository', () => {
    expect(checkTopLevel(['index.html', 'regshape', 'Custos'], { reserved, projects })).toEqual([
      '/regshape is named after featured repository toddysm/regshape, whose project site owns that path',
      '/Custos is named after featured repository toddysm/custos, whose project site owns that path',
    ]);
  });

  it('fails excluded pages and feeds that are not reserved paths', () => {
    const failures = checkTopLevel(['projects', 'about', 'blog', 'news', 'guides', 'rss.xml'], { reserved, projects });
    expect(failures).toHaveLength(6);
  });
});

describe('checkUnpublishedLinks', () => {
  it('fails links to a project site that is not live', () => {
    for (const href of ['https://toddysm.github.io/regshape/', '/regshape/docs/', 'https://toddysm.github.io/regshape']) {
      expect(checkUnpublishedLinks(`<a href="${href}">Docs</a>`, 'index.html', projects)).toHaveLength(1);
    }
  });

  it('allows live project sites and unrelated links', () => {
    const html = '<a href="https://toddysm.github.io/custos/">Docs</a><a href="https://github.com/toddysm/regshape">Repo</a><a href="/regshapes/">x</a>';
    expect(checkUnpublishedLinks(html, 'index.html', projects)).toEqual([]);
  });
});

describe('checkSitemap', () => {
  it('accepts portfolio pages only', () => {
    const xml = '<loc>https://toddysm.github.io/</loc><loc>https://toddysm.github.io/privacy/</loc>';
    expect(checkSitemap(xml, { reserved })).toEqual([]);
  });

  it('fails project paths and other origins', () => {
    const xml = '<loc>https://toddysm.github.io/regshape/</loc><loc>https://example.com/</loc>';
    expect(checkSitemap(xml, { reserved })).toHaveLength(2);
  });
});
