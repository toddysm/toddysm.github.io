import { describe, expect, it } from 'vitest';
import { checkProjectLogos, checkSitemap, checkTopLevel, checkUnpublishedLinks } from '../../scripts/lib/dist-checks.mjs';
import paths from '../../src/site-paths.json';

const projects = [
  { id: 'regshape', repo: 'toddysm/regshape', pagesLive: false },
  { id: 'custos', repo: 'toddysm/custos', pagesLive: true },
];
const { origin, pages, reserved } = paths;

describe('checkTopLevel', () => {
  it('accepts reserved portfolio paths', () => {
    expect(checkTopLevel(['_astro', 'index.html', 'robots.txt', 'sitemap-index.xml'], { reserved, projects })).toEqual([]);
  });

  it('fails a path named after a featured repository, ignoring case', () => {
    expect(checkTopLevel(['index.html', 'regshape', 'Custos'], { reserved, projects })).toEqual([
      '/regshape is named after featured repository toddysm/regshape, whose project site owns that path',
      '/Custos is named after featured repository toddysm/custos, whose project site owns that path',
    ]);
  });

  it('fails excluded pages and feeds that are not reserved paths', () => {
    expect(checkTopLevel(['projects', 'about', 'blog', 'news', 'guides', 'rss.xml'], { reserved, projects })).toHaveLength(6);
  });
});

describe('checkUnpublishedLinks', () => {
  it('fails links to a project site that is not live, however the URL is written', () => {
    for (const href of [
      'https://toddysm.github.io/regshape/',
      'https://toddysm.github.io:443/regshape/',
      'https://TODDYSM.github.io/RegShape/news/',
      '/regshape/docs/',
      '/regshape',
    ]) {
      expect(checkUnpublishedLinks(`<a href="${href}">Docs</a>`, 'index.html', projects, { origin }), href).toHaveLength(1);
    }
  });

  it('allows live project sites, other origins and sibling paths', () => {
    const html = [
      'https://toddysm.github.io/custos/',
      'https://github.com/toddysm/regshape',
      'https://docs.rs/regshape/',
      '/regshapes/',
      '#projects',
    ]
      .map((href) => `<a href="${href}">x</a>`)
      .join('');
    expect(checkUnpublishedLinks(html, 'index.html', projects, { origin })).toEqual([]);
  });
});

describe('checkSitemap', () => {
  it('accepts the portfolio pages and sitemap files only', () => {
    expect(checkSitemap(`<urlset><loc>${origin}/</loc><loc>${origin}/privacy/</loc></urlset>`, { origin, pages })).toEqual([]);
    const index = `<sitemapindex><loc>${origin}/sitemap-0.xml</loc></sitemapindex>`;
    expect(checkSitemap(index, { origin, pages, sitemapFiles: ['sitemap-0.xml', 'sitemap-index.xml'] })).toEqual([]);
  });

  it('fails project paths, assets and other origins', () => {
    const xml = `<urlset><loc>${origin}/regshape/</loc><loc>${origin}/robots.txt</loc><loc>${origin}/logo.png</loc><loc>https://example.com/</loc></urlset>`;
    expect(checkSitemap(xml, { origin, pages })).toHaveLength(4);
    expect(checkSitemap(`<sitemapindex><loc>${origin}/other.xml</loc></sitemapindex>`, { origin, pages, sitemapFiles: ['sitemap-0.xml'] })).toHaveLength(1);
  });
});

describe('checkProjectLogos', () => {
  const webp = Buffer.from('RIFF\0\0\0\0WEBPVP8 ');
  const entries = [{ id: 'regshape', repo: 'toddysm/regshape' }];
  it('accepts WebP logos named after project entries', () => {
    expect(checkProjectLogos([{ name: 'regshape.webp', bytes: webp }], entries)).toEqual([]);
  });
  it('rejects other formats, unknown entries and oversized files', () => {
    const failures = checkProjectLogos(
      [
        { name: 'regshape.svg', bytes: Buffer.from('<svg/>') },
        { name: 'other.webp', bytes: webp },
        { name: 'regshape.webp', bytes: Buffer.concat([webp, Buffer.alloc(1024 * 1024)]) },
      ],
      entries,
    );
    expect(failures).toEqual([
      'project-logos/regshape.svg is not a WebP image',
      "project-logos/other.webp doesn't belong to a project entry",
      'project-logos/regshape.webp is larger than 1 MB',
    ]);
  });
});
