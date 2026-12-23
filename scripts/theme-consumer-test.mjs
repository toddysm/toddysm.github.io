// Installs the packed theme into a minimal Astro site served under /regshape/ and checks its links and assets.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

try {
  npm(['run', 'build', '--workspace', '@toddysm/site-theme'], root);
  const [packed] = JSON.parse(
    npm(['pack', '--json', '--ignore-scripts', '--pack-destination', work, '--workspace', '@toddysm/site-theme'], root),
  );
  const packedFiles = packed.files.map((file) => file.path);
  check(packedFiles.includes('dist/styles.css'), 'Packed theme is missing dist/styles.css');
  check(packedFiles.includes('src/SiteLayout.astro'), 'Packed theme is missing src/SiteLayout.astro');

  const site = join(work, 'site');
  cpSync(join(root, 'tests', 'consumer-fixture'), site, { recursive: true });
  const astroVersion = JSON.parse(readFileSync(join(root, 'node_modules', 'astro', 'package.json'), 'utf8')).version;
  const manifest = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8'));
  manifest.dependencies = { '@toddysm/site-theme': `file:../${packed.filename}`, astro: astroVersion };
  writeFileSync(join(site, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  npm(['install', '--no-audit', '--no-fund', '--prefer-offline'], site);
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
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`Theme consumer test failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Theme consumer test passed: packed theme builds under ${BASE} with working assets and links.`);
