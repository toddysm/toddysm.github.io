// Builds the portfolio against fixture project entries to prove the content contract.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..', '..');
const work = mkdtempSync(join(tmpdir(), 'portfolio-content-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

let run = 0;
function build(edit: (dir: string) => void) {
  run += 1;
  const projects = join(work, `projects-${run}`);
  cpSync(join(root, 'src', 'content', 'projects'), projects, { recursive: true });
  edit(projects);
  const outDir = join(work, `dist-${run}`);
  const result = spawnSync(
    process.execPath,
    [join(root, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--force', '--outDir', outDir],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PORTFOLIO_PROJECTS_DIR: projects, PORTFOLIO_CACHE_DIR: join(work, `cache-${run}`) },
    },
  );
  return { status: result.status, output: `${result.stdout}\n${result.stderr}`, outDir };
}

const write = (dir: string, name: string, entry: object) =>
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(entry, null, 2));
const read = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));

describe('project content entries', { timeout: 120_000 }, () => {
  it('adds a project with one new entry and no code changes', () => {
    const { status, output, outDir } = build((dir) =>
      write(dir, 'example', {
        repo: 'toddysm/example',
        name: 'Example',
        description: 'A fixture project.',
        docsFallbackUrl: 'https://github.com/toddysm/example#readme',
        contributeUrl: 'https://github.com/toddysm/example/contribute',
        order: 4,
        newsUrl: 'https://github.com/toddysm/example/releases',
      }),
    );
    expect(status, output).toBe(0);
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html.match(/data-project="/g)).toHaveLength(4);
    expect(html).toContain('data-project="toddysm/example"');
    expect(html).toContain('href="https://github.com/toddysm/example/releases"');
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

  it('fails the build for a duplicate repository, naming both entries', () => {
    const { status, output } = build((dir) => write(dir, 'copy', { ...read(dir, 'regshape'), order: 9 }));
    expect(status).not.toBe(0);
    expect(output).toMatch(/copy: repo "toddysm\/regshape" duplicates regshape|regshape: repo "toddysm\/regshape" duplicates copy/);
  });

  it('fails the build when a card would link to an unpublished project site', () => {
    const { status, output } = build((dir) =>
      write(dir, 'regshape', { ...read(dir, 'regshape'), docsFallbackUrl: 'https://toddysm.github.io/regshape/' }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain('regshape');
    expect(output).toContain('docsFallbackUrl');
  });
});
