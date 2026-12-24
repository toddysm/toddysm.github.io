// Pure checks on the built site, shared by scripts/check-dist.mjs and the unit tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const PAGES_ORIGIN = 'https://toddysm.github.io';

/** Featured project entries, read straight from their JSON files. */
export function readProjects(directory) {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ id: name.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(directory, name), 'utf8')) }));
}

const repoName = (project) => project.repo.split('/')[1];

/** Top-level output must be a reserved portfolio path and never a featured repository's name. */
export function checkTopLevel(names, { reserved, projects }) {
  const failures = [];
  const repos = new Map(projects.map((project) => [repoName(project).toLowerCase(), project.repo]));
  for (const name of names) {
    const repo = repos.get(name.toLowerCase());
    if (repo) failures.push(`/${name} is named after featured repository ${repo}, whose project site owns that path`);
    else if (!reserved.includes(name)) failures.push(`/${name} is not a reserved portfolio path (see src/site-paths.json)`);
  }
  return failures;
}

/** Pages must not link to a project's /<repo>/ site until its entry sets pagesLive. */
export function checkUnpublishedLinks(html, page, projects) {
  const failures = [];
  for (const project of projects.filter((entry) => !entry.pagesLive)) {
    const name = repoName(project);
    const pattern = new RegExp(`href="(?:${PAGES_ORIGIN.replace(/[.]/g, '\\.')})?/${name}(?:[/"?#])`, 'i');
    if (pattern.test(html)) failures.push(`${page}: links to /${name}/, but ${project.id} is not marked pagesLive`);
  }
  return failures;
}

/** The sitemap lists only portfolio pages on this origin. */
export function checkSitemap(xml, { reserved }) {
  const failures = [];
  for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(loc);
    const first = url.pathname.split('/')[1];
    if (url.origin !== PAGES_ORIGIN || (first !== '' && !reserved.includes(first))) {
      failures.push(`sitemap lists ${loc}, which is not a portfolio page`);
    }
  }
  return failures;
}
