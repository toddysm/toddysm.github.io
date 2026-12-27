// Checks the built site: reserved top-level paths only (never a featured repository's name), card
// logos under project-logos/ that are WebP images of at most 1 MB,
// sitemaps that list only portfolio pages, no links to unpublished project sites, and no
// client JavaScript beyond the theme's pre-paint script and toggle. When PUBLIC_GA4_ID is set, one
// consent script is also allowed; without it, no analytics or consent code may appear at all.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { checkProjectLogos, checkSitemap, checkTopLevel, checkUnpublishedLinks, readProjects } from './lib/dist-checks.mjs';

const MAX_THEME_SCRIPT_BYTES = 2048;
// The consent script ships only when analytics is configured.
const MAX_CONSENT_SCRIPT_BYTES = 5120;
const ANALYTICS_MARKERS = ['googletagmanager', 'google-analytics', 'analytics.google.com', 'gtag(', 'data-consent', 'Cookie settings'];
const TEXT_FILE = /\.(?:html|m?js|cjs|css|xml|txt|json|webmanifest|svg)$/;
const FRAMEWORK_MARKERS = ['react-dom', 'preact', 'svelte', 'vue', 'solid-js'];

const root = resolve(import.meta.dirname, '..');
// Usage: node scripts/check-dist.mjs [outDir]. PORTFOLIO_PROJECTS_DIR selects other project entries, as in the content tests.
const dist = resolve(process.argv[2] ?? join(root, 'dist'));
const { origin, pages, reserved } = JSON.parse(readFileSync(join(root, 'src', 'site-paths.json'), 'utf8'));
const projects = readProjects(process.env.PORTFOLIO_PROJECTS_DIR ?? join(root, 'src', 'content', 'projects'));
const analyticsEnabled = Boolean(process.env.PUBLIC_GA4_ID?.trim());
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
};
walk(dist);

const failures = [...checkTopLevel(readdirSync(dist), { reserved, projects })];
const logoDir = join(dist, 'project-logos');
if (existsSync(logoDir)) {
  const entries = readdirSync(logoDir).map((name) => ({ name, bytes: readFileSync(join(logoDir, name)) }));
  failures.push(...checkProjectLogos(entries, projects));
}
const sitemapFiles = readdirSync(dist).filter((name) => /^sitemap.*\.xml$/.test(name));
for (const sitemap of sitemapFiles) {
  failures.push(...checkSitemap(readFileSync(join(dist, sitemap), 'utf8'), { origin, pages, sitemapFiles }));
}
const scripts = files.filter((file) => /\.(?:m?js|cjs)$/.test(file));
if (scripts.length > 0) {
  failures.push(`Unexpected JavaScript files: ${scripts.map((file) => relative(dist, file)).join(', ')}`);
}

if (!analyticsEnabled) {
  for (const file of files.filter((path) => TEXT_FILE.test(path))) {
    const text = readFileSync(file, 'utf8');
    for (const marker of ANALYTICS_MARKERS) {
      if (text.includes(marker)) failures.push(`${relative(dist, file)}: contains "${marker}" although PUBLIC_GA4_ID isn't set`);
    }
  }
}

for (const file of files.filter((path) => path.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  const name = relative(dist, file);
  if (html.includes('<astro-island')) failures.push(`${name}: hydrates an Astro island`);
  failures.push(...checkUnpublishedLinks(html, name, projects, { origin }));
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  for (const [, attributes, body] of inline) {
    if (/\bsrc=/.test(attributes)) failures.push(`${name}: loads an external script`);
    for (const marker of FRAMEWORK_MARKERS) {
      if (body.includes(marker)) failures.push(`${name}: script contains UI framework marker "${marker}"`);
    }
  }
  const consent = inline.filter(([, attributes]) => /\bdata-consent-script\b/.test(attributes));
  const theme = inline.filter(([, attributes]) => !/\bdata-consent-script\b/.test(attributes));
  const size = (scripts) => scripts.reduce((total, [, , body]) => total + Buffer.byteLength(body), 0);
  if (theme.length > 1) failures.push(`${name}: has ${theme.length} scripts besides the consent script; only the theme script is allowed`);
  if (size(theme) > MAX_THEME_SCRIPT_BYTES) {
    failures.push(`${name}: theme script is ${size(theme)} bytes (limit ${MAX_THEME_SCRIPT_BYTES})`);
  }
  if (consent.length > (analyticsEnabled ? 1 : 0)) failures.push(`${name}: has ${consent.length} consent scripts`);
  if (size(consent) > MAX_CONSENT_SCRIPT_BYTES) {
    failures.push(`${name}: consent script is ${size(consent)} bytes (limit ${MAX_CONSENT_SCRIPT_BYTES})`);
  }
}

if (failures.length > 0) {
  console.error(`check-dist failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `check-dist passed: ${files.length} files, reserved top-level paths only, no unpublished project links, no client JavaScript beyond the theme script${analyticsEnabled ? ' and the consent script' : ' and no analytics code'}.`,
);
