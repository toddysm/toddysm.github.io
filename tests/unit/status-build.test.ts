// Builds the portfolio against the local GitHub API mock to prove how status renders.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { OK_DATA, startMockApi } from '../fixtures/github-api-mock.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const work = mkdtempSync(join(tmpdir(), 'portfolio-status-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let run = 0;
// Async spawn keeps the event loop free, so the in-process mock can answer the build.
function build(env: Record<string, string | undefined>) {
  run += 1;
  const outDir = join(work, `dist-${run}`);
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    PORTFOLIO_CACHE_DIR: join(work, `cache-${run}`),
    GITHUB_TOKEN: undefined,
    ...env,
  };
  return new Promise<{ status: number | null; output: string; outDir: string; html: string }>((done) => {
    const child = spawn(process.execPath, [join(root, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', outDir], {
      cwd: root,
      env: childEnv,
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill('SIGKILL'), 100_000);
    // 'close' waits for stdout and stderr to drain; 'exit' can fire first.
    child.on('close', (status) => {
      clearTimeout(timer);
      let html = '';
      try {
        html = readFileSync(join(outDir, 'index.html'), 'utf8');
      } catch {}
      done({ status, output: stripVTControlCharacters(output), outDir, html });
    });
  });
}

/** The status list of one project card as label → text. */
function card(html: string, repo: string) {
  const article = html.match(new RegExp(`<article[^>]*data-project="${repo}"[\\s\\S]*?</article>`))?.[0] ?? '';
  const dl = article.match(/<dl[^>]*data-status[^>]*>([\s\S]*?)<\/dl>/)?.[1] ?? '';
  const text = (fragment: string) => fragment.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return Object.fromEntries([...dl.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd([^>]*)>([\s\S]*?)<\/dd>/g)].map(([, dt, , dd]) => [text(dt), text(dd)]));
}

function allFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? allFiles(path) : [path];
  });
}

describe('build-time GitHub status', { timeout: 120_000 }, () => {
  it('renders fetched values, "No release yet" and "Unavailable", never zero for a failure', async () => {
    const mock = await startMockApi();
    const { status, output, html, outDir } = await build({ PORTFOLIO_GITHUB_API: mock.url });
    await mock.close();
    expect(status, output).toBe(0);
    // Only RegShape's README has a usable logo; Custos's is an SVG and RegTrellis's requests fail.
    expect(readdirSync(join(outDir, 'project-logos'))).toEqual(['regshape.webp']);
    expect(html.match(/<img [^>]*data-project-logo[^>]*>/g)).toEqual([
      expect.stringContaining('src="/project-logos/regshape.webp"'),
    ]);
    expect(output).toContain("[logo] toddysm/custos unavailable: media/custos.svg isn't a PNG, JPEG, WebP or GIF image");
    expect(output).toContain('[logo] toddysm/regtrellis unavailable: HTTP 500');
    expect(card(html, 'toddysm/regshape')).toEqual({
      'Open issues': String(OK_DATA.issues),
      'Open pull requests': String(OK_DATA.pulls),
      Contributors: String(OK_DATA.contributors),
      // Includes the visually hidden project context of the release link.
      'Latest release': 'RegShape release v0.4.0 ( Nov 2, 2026 )',
      'Last commit': 'Dec 20, 2026',
    });
    expect(html).toContain(`href="${OK_DATA.release.html_url}"`);
    expect(card(html, 'toddysm/custos')).toMatchObject({
      'Open issues': 'Unavailable',
      'Open pull requests': 'Unavailable',
      'Latest release': 'No release yet',
    });
    expect(Object.values(card(html, 'toddysm/regtrellis'))).toEqual(Array(5).fill('Unavailable'));
    expect(output).toContain('[status] toddysm/regtrellis lastCommit unavailable: HTTP 500');
    expect(output).toContain('[status] toddysm/custos openIssues unavailable: HTTP 403 (rate limited)');
    expect(html).toMatch(/GitHub status updated\s*<time datetime="\d{4}-\d{2}-\d{2}T[^"]+Z">[^<]+ UTC<\/time>/);
  });

  it('builds offline and without a token, with every value unavailable', async () => {
    // Port 9 (discard) has no listener, so every request fails to connect.
    const { status, output, html, outDir } = await build({ PORTFOLIO_GITHUB_API: 'http://127.0.0.1:9' });
    expect(status, output).toBe(0);
    expect(existsSync(join(outDir, 'project-logos'))).toBe(false);
    expect(html).not.toContain('data-project-logo');
    for (const repo of ['toddysm/regshape', 'toddysm/custos', 'toddysm/regtrellis']) {
      expect(Object.values(card(html, repo))).toEqual(Array(5).fill('Unavailable'));
    }
    expect(html).toMatch(/GitHub status couldn(?:'|&#39;)t be fetched; last checked\s*<time datetime="[^"]+">[^<]+ UTC<\/time>/);
  });

  it('sends GITHUB_TOKEN to the API and keeps it out of the logs and the built site', async () => {
    const token = 'ghs_portfolioTestToken1234567890';
    const mock = await startMockApi();
    const { status, output, outDir } = await build({ PORTFOLIO_GITHUB_API: mock.url, GITHUB_TOKEN: token });
    await mock.close();
    expect(status, output).toBe(0);
    expect(mock.requests.length).toBeGreaterThan(0);
    expect(mock.requests.every((request) => request.authorization === `Bearer ${token}`)).toBe(true);
    expect(output).not.toContain(token);
    for (const file of allFiles(outDir)) expect(readFileSync(file, 'latin1'), file).not.toContain(token);
  });
});
