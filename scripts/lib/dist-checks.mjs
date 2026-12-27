// Pure checks on the built site, shared by scripts/check-dist.mjs and the tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Featured project entries, read straight from their JSON files. */
export function readProjects(directory) {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ id: name.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(directory, name), 'utf8')) }));
}

const repoName = (project) => project.repo.split('/')[1].toLowerCase();
const firstSegment = (url) => decodeURIComponent(url.pathname.split('/')[1] ?? '').toLowerCase();

/** Top-level output must be a reserved portfolio path and never a featured repository's name. */
export function checkTopLevel(names, { reserved, projects }) {
  const failures = [];
  const repos = new Map(projects.map((project) => [repoName(project), project.repo]));
  for (const name of names) {
    const repo = repos.get(name.toLowerCase());
    if (repo) failures.push(`/${name} is named after featured repository ${repo}, whose project site owns that path`);
    else if (!reserved.includes(name)) failures.push(`/${name} is not a reserved portfolio path (see src/site-paths.json)`);
  }
  return failures;
}

/** Pages must not link to a project's /<repo>/ site until its entry sets pagesLive. */
export function checkUnpublishedLinks(html, page, projects, { origin }) {
  const failures = [];
  const unpublished = new Map(projects.filter((entry) => !entry.pagesLive).map((entry) => [repoName(entry), entry.id]));
  for (const [, raw] of html.matchAll(/\shref="([^"]*)"/g)) {
    let url;
    try {
      url = new URL(raw.replaceAll('&amp;', '&'), `${origin}/`);
    } catch {
      continue;
    }
    const id = url.origin === origin ? unpublished.get(firstSegment(url)) : undefined;
    if (id) failures.push(`${page}: links to ${url.href}, but ${id} is not marked pagesLive`);
  }
  return failures;
}

/** The sitemap index lists only sitemap files, and sitemaps list only the portfolio's pages. */
export function checkSitemap(xml, { origin, pages, sitemapFiles = [] }) {
  const failures = [];
  const isIndex = xml.includes('<sitemapindex');
  for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(loc);
    const allowed = isIndex
      ? sitemapFiles.some((file) => url.href === `${origin}/${file}`)
      : url.origin === origin && pages.includes(url.pathname);
    if (!allowed) failures.push(`sitemap lists ${loc}, which is not ${isIndex ? 'a portfolio sitemap' : 'a portfolio page'}`);
  }
  return failures;
}

/** Card logos are re-encoded WebP images of at most 1 MB, one per project entry. */
export function checkProjectLogos(entries, projects) {
  const failures = [];
  const ids = new Set(projects.map((entry) => entry.id));
  for (const { name, bytes } of entries) {
    const webp = bytes.length >= 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
    if (!/^[\w.-]+\.webp$/.test(name) || !webp) failures.push(`project-logos/${name} is not a WebP image`);
    else if (!ids.has(name.slice(0, -'.webp'.length))) failures.push(`project-logos/${name} doesn't belong to a project entry`);
    if (bytes.length > 1024 * 1024) failures.push(`project-logos/${name} is larger than 1 MB`);
  }
  return failures;
}
