// Builds the portfolio with and without analytics configuration to prove the build-time contract.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..', '..');
const work = mkdtempSync(join(tmpdir(), 'portfolio-analytics-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let run = 0;
function build(env: Record<string, string>) {
  run += 1;
  const outDir = join(work, `dist-${run}`);
  const options = {
    cwd: root,
    encoding: 'utf8' as const,
    timeout: 100_000,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', PORTFOLIO_CACHE_DIR: join(work, `cache-${run}`), PORTFOLIO_GITHUB_API: 'http://127.0.0.1:9', GITHUB_TOKEN: '', PUBLIC_GA4_ID: '', PUBLIC_PRIVACY_CONTACT: '', ...env },
  };
  const result = spawnSync(process.execPath, [join(root, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', outDir], options);
  const checkDist = (checkEnv: Record<string, string>) => {
    const check = spawnSync(process.execPath, [join(root, 'scripts', 'check-dist.mjs'), outDir], { ...options, env: { ...options.env, ...checkEnv } });
    return { status: check.status, output: stripVTControlCharacters(`${check.stdout}\n${check.stderr}`) };
  };
  // Astro escapes apostrophes only in expressions, and text can wrap across source lines, so normalize both.
  const read = (page: string) => readFileSync(join(outDir, page), 'utf8').replaceAll('&#39;', "'").replace(/\s+/g, ' ');
  return { status: result.status, output: stripVTControlCharacters(`${result.stdout}\n${result.stderr}`), read, checkDist, outDir };
}

describe('analytics build configuration', { timeout: 120_000 }, () => {
  it('fails the build for a malformed measurement ID', () => {
    const { status, output } = build({ PUBLIC_GA4_ID: 'UA-123-1', PUBLIC_PRIVACY_CONTACT: 'privacy@example.com' });
    expect(status).not.toBe(0);
    expect(output).toContain('PUBLIC_GA4_ID "UA-123-1" is not a Google Analytics 4 measurement ID');
  });

  it('fails the build for an ID without a private contact', () => {
    const { status, output } = build({ PUBLIC_GA4_ID: 'G-ABC123XYZ9' });
    expect(status).not.toBe(0);
    expect(output).toContain('PUBLIC_PRIVACY_CONTACT is required when PUBLIC_GA4_ID is set');
  });

  it('ships no analytics code, banner or Cookie settings link without an ID', () => {
    const { status, output, read, checkDist } = build({});
    expect(status, output).toBe(0);
    for (const page of ['index.html', 'privacy/index.html']) {
      const html = read(page);
      expect(html).not.toMatch(/googletagmanager|google-analytics|gtag\(|data-consent|Cookie settings/);
      expect(html).toContain('href="/privacy/"');
    }
    expect(read('privacy/index.html')).toContain("This site doesn't use analytics or tracking, and it sets no cookies.");
    const check = checkDist({});
    expect(check.status, check.output).toBe(0);
  });

  it('check-dist finds analytics markers in any built text file, not only HTML', () => {
    const { status, output, outDir, checkDist } = build({});
    expect(status, output).toBe(0);
    const css = readdirSync(join(outDir, '_astro')).find((name) => name.endsWith('.css'))!;
    writeFileSync(join(outDir, '_astro', css), '/* https://www.googletagmanager.com/gtag/js */', { flag: 'a' });
    const check = checkDist({});
    expect(check.status).not.toBe(0);
    expect(check.output).toContain(`_astro/${css}: contains "googletagmanager" although PUBLIC_GA4_ID isn't set`);
  });

  it('ships the banner, consent script and Cookie settings link with an ID, and no tag before consent', () => {
    const { status, output, read, checkDist } = build({ PUBLIC_GA4_ID: 'G-ABC123XYZ9', PUBLIC_PRIVACY_CONTACT: 'privacy@example.com' });
    expect(status, output).toBe(0);
    for (const page of ['index.html', 'privacy/index.html']) {
      const html = read(page);
      expect(html).toMatch(/<section[^>]*hidden[^>]*data-consent-banner/);
      expect(html).toMatch(/<script data-consent-script>/);
      expect(html).toContain('data-consent-settings>');
      // gtag.js is only ever added by script after consent, never as a tag in the page.
      expect(html).not.toMatch(/<script[^>]+src="[^"]*googletagmanager/);
    }
    const privacy = read('privacy/index.html');
    for (const topic of ['Who runs this site', 'Google Analytics collects', '_ga', 'The legal basis is your consent', 'outside the European Economic Area', "keeps event-level data for 2 months after it's collected, and user-level data linked to cookies or other identifiers for 2 months after your most recent visit.",
      "After that, Google deletes it automatically in a monthly clean-up.", 'note that value before you reject', 'right to lodge a complaint', 'Cookie settings', 'open an issue on GitHub', "Don't post personal information", 'href="mailto:privacy@example.com"', 'Last updated']) {
      expect(privacy, topic).toContain(topic);
    }
    expect(checkDist({ PUBLIC_GA4_ID: 'G-ABC123XYZ9' }).status).toBe(0);
    // The same output fails the guard for a build that's meant to have no analytics.
    const strict = checkDist({ PUBLIC_GA4_ID: '' });
    expect(strict.status).not.toBe(0);
    expect(strict.output).toContain("although PUBLIC_GA4_ID isn't set");
  });
});
