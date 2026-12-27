// Installs the theme into a minimal Astro site served under /regshape/ and checks its links and assets.
// By default it packs the workspace theme. Set THEME_TARBALL to a tarball path or a release download URL
// to test that tarball instead, the way project repositories install it. With THEME_INTEGRITY set, the
// installed tarball's lockfile integrity must equal it.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium } from '@playwright/test';
import { dirname, join, relative, resolve } from 'node:path';
import { THEME_STORAGE_KEY } from '../packages/site-theme/src/index.js';

const BASE = '/regshape/';
const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'site-theme-consumer-'));
const exec = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
// Run npm through Node and its CLI script; Windows .cmd shims can't be launched without a shell.
const bundledNpmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
const npmCli =
  process.env.npm_execpath ?? (process.platform === 'win32' && existsSync(bundledNpmCli) ? bundledNpmCli : undefined);
if (npmCli === undefined && process.platform === 'win32') {
  throw new Error('npm CLI not found; run this test with npm run test:consumer');
}
const npm = (args, cwd) => (npmCli ? exec(process.execPath, [npmCli, ...args], cwd) : exec('npm', args, cwd));

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const tarball = process.env.THEME_TARBALL?.trim();
if (process.env.THEME_TARBALL !== undefined && !tarball) throw new Error('THEME_TARBALL is set but empty');
const expectedIntegrity = process.env.THEME_INTEGRITY?.trim();
if (process.env.THEME_INTEGRITY !== undefined && !expectedIntegrity) throw new Error('THEME_INTEGRITY is set but empty');

try {
  let themeSpec;
  if (tarball && /^https:\/\//.test(tarball)) themeSpec = tarball;
  // npm run starts in the repository root; resolve relative paths against where the command was run.
  else if (tarball) themeSpec = `file:${resolve(process.env.INIT_CWD ?? process.cwd(), tarball)}`;
  else {
    npm(['run', 'build', '--workspace', '@toddysm/site-theme'], root);
    const [packed] = JSON.parse(
      npm(['pack', '--json', '--ignore-scripts', '--pack-destination', work, '--workspace', '@toddysm/site-theme'], root),
    );
    themeSpec = `file:../${packed.filename}`;
  }

  const site = join(work, 'site');
  cpSync(join(root, 'tests', 'consumer-fixture'), site, { recursive: true });
  const astroVersion = JSON.parse(readFileSync(join(root, 'node_modules', 'astro', 'package.json'), 'utf8')).version;
  const manifest = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8'));
  manifest.dependencies = { '@toddysm/site-theme': themeSpec, astro: astroVersion };
  writeFileSync(join(site, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  // A URL must really be downloaded, so don't let the npm cache answer for it.
  npm(['install', '--no-audit', '--no-fund', ...(themeSpec.startsWith('https://') ? [] : ['--prefer-offline'])], site);
  const installed = join(site, 'node_modules', '@toddysm', 'site-theme');
  for (const file of ['dist/styles.css', 'src/SiteLayout.astro', 'package.json']) {
    check(existsSync(join(installed, file)), `Installed theme is missing ${file}`);
  }
  const lock = JSON.parse(readFileSync(join(site, 'package-lock.json'), 'utf8')).packages['node_modules/@toddysm/site-theme'];
  if (themeSpec.startsWith('https://')) {
    check(lock?.resolved === themeSpec, `Lockfile resolved ${lock?.resolved} instead of ${themeSpec}`);
    check(/^sha512-/.test(lock?.integrity ?? ''), 'Lockfile has no sha512 integrity for the theme');
  }
  if (expectedIntegrity) {
    check(lock?.integrity === expectedIntegrity, `Installed theme integrity ${lock?.integrity} isn't ${expectedIntegrity}`);
  }
  const astroManifest = JSON.parse(readFileSync(join(site, 'node_modules', 'astro', 'package.json'), 'utf8'));
  const astroBin = typeof astroManifest.bin === 'string' ? astroManifest.bin : astroManifest.bin.astro;
  exec(process.execPath, [join(site, 'node_modules', 'astro', astroBin), 'build'], site);

  const dist = join(site, 'dist');
  const pages = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.html')) pages.push(path);
    }
  };
  walk(dist);
  check(existsSync(join(dist, 'docs', 'guide', 'index.html')), 'Deep link page docs/guide/ was not built');

  for (const page of pages) {
    const name = relative(dist, page);
    const html = readFileSync(page, 'utf8');
    check(html.includes(`const key = "${THEME_STORAGE_KEY}"`), `${name}: does not use the shared mode key`);
    check(/<a href="\/" data-shared-home/.test(html), `${name}: shared home link does not point to /`);
    check(html.includes(`href="${BASE}docs/guide/"`), `${name}: deep link is not under ${BASE}`);
    check(/<link rel="stylesheet" href="\/regshape\/_astro\//.test(html), `${name}: stylesheet is not under ${BASE}`);
    check(!html.includes('<footer'), `${name}: renders an empty footer although no footer slot was given`);
    // Without size or showTitle, the header keeps the theme defaults: a 32 px logo and a visible title.
    check(/<img [^>]*class="[^"]*\bh-8\b[^"]*"/.test(html) && !/<img [^>]*style="height/.test(html), `${name}: logo doesn't use the default 32 px h-8 height`);
    check(/<span>regshape<\/span>\s*<\/a>/.test(html), `${name}: site title isn't visible by default`);

    for (const [, attribute, url] of html.matchAll(/\s(href|src)="(\/[^"#?]*)/g)) {
      if (url === '/') {
        continue;
      }
      if (!url.startsWith(BASE)) {
        failures.push(`${name}: ${attribute}="${url}" escapes ${BASE}`);
        continue;
      }
      const target = join(dist, url.slice(BASE.length));
      const file = url.endsWith('/') ? join(target, 'index.html') : target;
      check(existsSync(file), `${name}: ${attribute}="${url}" does not resolve to a built file`);
    }
  }

  await checkLogos(dist);
} finally {
  rmSync(work, { recursive: true, force: true });
}

// Serves the fixture under its base path and checks that exactly one logo shows in each mode.
async function checkLogos(dist) {
  const types = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.js': 'text/javascript' };
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const relativePath = path.startsWith(BASE) ? path.slice(BASE.length) : null;
    const file = relativePath === null ? null : join(dist, relativePath.endsWith('/') || relativePath === '' ? join(relativePath, 'index.html') : relativePath);
    if (!file || !file.startsWith(dist) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    const extension = file.slice(file.lastIndexOf('.'));
    response.writeHead(200, { 'content-type': types[extension] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}${BASE}`;
  const browser = await chromium.launch();
  try {
    const cases = [
      { name: 'light, stored', colorScheme: 'dark', stored: 'light', javaScriptEnabled: true, expected: 'logo.svg' },
      { name: 'dark, stored', colorScheme: 'light', stored: 'dark', javaScriptEnabled: true, expected: 'logo-dark.svg' },
      { name: 'dark system, no JavaScript', colorScheme: 'dark', stored: null, javaScriptEnabled: false, expected: 'logo-dark.svg' },
      { name: 'light system, no JavaScript', colorScheme: 'light', stored: null, javaScriptEnabled: false, expected: 'logo.svg' },
    ];
    for (const { name, colorScheme, stored, javaScriptEnabled, expected } of cases) {
      const context = await browser.newContext({ colorScheme, javaScriptEnabled });
      if (stored) await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_STORAGE_KEY, stored]);
      const page = await context.newPage();
      await page.goto(url);
      const visible = await page.locator('header img').evaluateAll((images) =>
        images.filter((image) => globalThis.getComputedStyle(image).display !== 'none').map((image) => image.getAttribute('src')),
      );
      check(
        visible.length === 1 && visible[0] === `${BASE}${expected}`,
        `${name}: expected only ${BASE}${expected} visible, got ${JSON.stringify(visible)}`,
      );
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

if (failures.length > 0) {
  console.error(`Theme consumer test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Theme consumer test passed: ${tarball || 'the packed theme'} builds under ${BASE} with working assets and links.`);
