// Builds the site against the local GitHub API mock, then serves it with `astro preview`.
// Used by Playwright, so browser tests never depend on the real GitHub API.
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { startMockApi } from '../tests/fixtures/github-api-mock.mjs';

const port = process.argv[2] ?? '4322';
const root = resolve(import.meta.dirname, '..');
const astro = join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');
const npmCli = process.env.npm_execpath;

const mock = await startMockApi();
const env = { ...process.env, PORTFOLIO_GITHUB_API: mock.url };
delete env.GITHUB_TOKEN;
// The project's own build script, so browser tests always cover the real production build.
const steps = [npmCli ? [process.execPath, [npmCli, 'run', 'build']] : ['npm', ['run', 'build']]];
// Async spawn keeps this process's event loop free, so the mock can answer the build's requests.
const run = (command, args) =>
  new Promise((done) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', shell: !npmCli && process.platform === 'win32' });
    child.on('exit', (code) => done(code ?? 1));
  });
for (const [command, args] of steps) {
  const code = await run(command, args);
  if (code !== 0) {
    await mock.close();
    process.exit(code);
  }
}
await mock.close();

const preview = spawn(process.execPath, [astro, 'preview', '--port', port], { cwd: root, env, stdio: 'inherit' });
const stop = () => preview.kill('SIGTERM');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
preview.on('exit', (code) => process.exit(code ?? 0));
