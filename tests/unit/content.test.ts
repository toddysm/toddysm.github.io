// Builds the portfolio against fixture project entries to prove the content contract.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..', '..');
const realEntries = readdirSync(join(root, 'src', 'content', 'projects')).filter((name) => name.endsWith('.json')).length;
const work = mkdtempSync(join(tmpdir(), 'portfolio-content-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let run = 0;
function build(edit: (dir: string) => void) {
  run += 1;
  const projects = join(work, `projects-${run}`);
  cpSync(join(root, 'src', 'content', 'projects'), projects, { recursive: true });
  edit(projects);
  const outDir = join(work, `dist-${run}`);
  // Color off and codes stripped, so assertions on error text don't depend on the terminal.
  const env = {
    ...process.env,
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    // No live GitHub API calls: port 9 has no listener, so status is simply unavailable.
    PORTFOLIO_GITHUB_API: 'http://127.0.0.1:9',
    GITHUB_TOKEN: undefined,
    PORTFOLIO_PROJECTS_DIR: projects,
    PORTFOLIO_CACHE_DIR: join(work, `cache-${run}`),
  };
  // spawnSync blocks vitest's own timeout, so each child gets its own.
  const options = { cwd: root, encoding: 'utf8' as const, env, timeout: 100_000 };
  const result = spawnSync(
    process.execPath,
    [join(root, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--force', '--outDir', outDir],
    options,
  );
  const output = stripVTControlCharacters(
    `${result.stdout}\n${result.stderr}\n${result.error ?? ''}${result.signal ? ` (signal ${result.signal})` : ''}`,
  );
  const checkDist = () => {
    const check = spawnSync(process.execPath, [join(root, 'scripts', 'check-dist.mjs'), outDir], options);
    return { status: check.status, output: stripVTControlCharacters(`${check.stdout}\n${check.stderr}\n${check.error ?? ''}`) };
  };
  return { status: result.status, output, outDir, checkDist };
}

const write = (dir: string, name: string, entry: object) =>
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(entry, null, 2));
const read = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));

describe('project content entries', { timeout: 120_000 }, () => {
  it('adds a project with one new entry and no code changes', () => {
    const { status, output, outDir, checkDist } = build((dir) =>
      write(dir, 'example', {
        repo: 'toddysm/example',
        name: 'Example',
        description: 'A fixture project.',
        docsFallbackUrl: 'https://github.com/toddysm/example#readme',
        contributeUrl: 'https://github.com/toddysm/example/contribute',
        order: 999,
        // pagesLive defaults to false, so the card must use the fallback docs, not pagesUrl.
        pagesUrl: 'https://toddysm.github.io/example/',
        newsUrl: 'https://github.com/toddysm/example/releases',
      }),
    );
    expect(status, output).toBe(0);
    const check = checkDist();
    expect(check.status, check.output).toBe(0);
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html.match(/data-project="/g)).toHaveLength(realEntries + 1);
    expect(html).toContain('data-project="toddysm/example"');
    expect(html).toContain('href="https://github.com/toddysm/example/releases"');
    expect(html).toContain('href="https://github.com/toddysm/example#readme"');
    expect(html).not.toContain('toddysm.github.io/example/');
  });

  it('fails the build for a missing field, naming the entry and field', () => {
    const { status, output } = build((dir) => {
      const entry = read(dir, 'custos');
      delete entry.contributeUrl;
      write(dir, 'custos', entry);
    });
    expect(status).not.toBe(0);
    expect(output).toContain('custos');
    expect(output).toContain('contributeUrl');
  });

  it('fails the build for an invalid field, naming the entry and field', () => {
    const { status, output } = build((dir) => write(dir, 'regtrellis', { ...read(dir, 'regtrellis'), docsFallbackUrl: 'http://example.com' }));
    expect(status).not.toBe(0);
    expect(output).toContain('regtrellis');
    expect(output).toContain('docsFallbackUrl');
  });

  it('fails the build for a URL without a scheme, naming the entry and field', () => {
    const { status, output } = build((dir) =>
      write(dir, 'regtrellis', { ...read(dir, 'regtrellis'), docsFallbackUrl: 'github.com/toddysm/regtrellis' }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain('regtrellis');
    expect(output).toContain('docsFallbackUrl: Invalid URL');
    expect(output).not.toContain('TypeError');
  });

  it('fails the build for a duplicate repository, naming both entries', () => {
    const { status, output } = build((dir) => write(dir, 'copy', { ...read(dir, 'regshape'), order: 9 }));
    expect(status).not.toBe(0);
    expect(output).toMatch(/copy: repo "toddysm\/regshape" duplicates regshape|regshape: repo "toddysm\/regshape" duplicates copy/);
  });

  it('fails the build for a duplicate order, naming both entries', () => {
    const { status, output } = build((dir) => write(dir, 'copy', { ...read(dir, 'regshape'), pagesUrl: undefined, pagesLive: false, repo: 'toddysm/copy', order: 1 }));
    expect(status).not.toBe(0);
    expect(output).toMatch(/copy: order 1 duplicates regshape|regshape: order 1 duplicates copy/);
  });

  it('fails the build for a duplicate repository in different letter case', () => {
    const { status, output } = build((dir) => write(dir, 'copy', { ...read(dir, 'regshape'), pagesUrl: undefined, pagesLive: false, repo: 'TODDYSM/RegShape', order: 998 }));
    expect(status).not.toBe(0);
    expect(output).toMatch(/repo "toddysm\/regshape" duplicates/);
  });

  it('fails the build when news would link to an unpublished project site', () => {
    const { status, output } = build((dir) =>
      write(dir, 'regshape', { ...read(dir, 'regshape'), pagesLive: false, newsUrl: 'https://toddysm.github.io:443/RegShape/news/' }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain('regshape');
    expect(output).toContain('newsUrl');
  });

  it('path guard fails a build that emits a top-level path named after a featured repository', () => {
    // The fixture relies on the build emitting `_astro/` (the bundled stylesheet), so a repository with that name collides.
    const { status, output, outDir, checkDist } = build((dir) =>
      write(dir, 'collision', {
        repo: 'toddysm/_astro',
        name: 'Collision',
        description: 'A fixture whose repository name matches a portfolio path.',
        docsFallbackUrl: 'https://github.com/toddysm/_astro#readme',
        contributeUrl: 'https://github.com/toddysm/_astro/contribute',
        order: 997,
      }),
    );
    expect(status, output).toBe(0);
    expect(readdirSync(outDir), 'fixture relies on _astro/ being emitted').toContain('_astro');
    const check = checkDist();
    expect(check.status).not.toBe(0);
    expect(check.output).toContain('/_astro is named after featured repository toddysm/_astro');
  });

  it('fails the build when a card would link to an unpublished project site', () => {
    const { status, output } = build((dir) =>
      write(dir, 'regshape', { ...read(dir, 'regshape'), pagesLive: false, docsFallbackUrl: 'https://toddysm.github.io:443/regshape/' }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain('regshape');
    expect(output).toContain('docsFallbackUrl');
  });
});
