// Builds the site against the local GitHub API mock, then serves it for Playwright:
// - the default build (no analytics) with `astro preview` on <port>
// - an analytics build (test GA4 ID and contact) on <port + 2>, from dist-e2e-analytics/
// Browser tests therefore never depend on the real GitHub API or real analytics configuration.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { E2E_GA4_ID, E2E_PRIVACY_CONTACT } from '../tests/fixtures/analytics.mjs';
import { startMockApi } from '../tests/fixtures/github-api-mock.mjs';

const port = Number(process.argv[2] ?? '4322');
const root = resolve(import.meta.dirname, '..');
const astro = join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');
const npmCli = process.env.npm_execpath;
const analyticsDist = join(root, 'dist-e2e-analytics');

const mock = await startMockApi();
const baseEnv = { ...process.env, PORTFOLIO_GITHUB_API: mock.url };
for (const name of ['GITHUB_TOKEN', 'PUBLIC_GA4_ID', 'PUBLIC_PRIVACY_CONTACT']) delete baseEnv[name];
const analyticsEnv = { ...baseEnv, PUBLIC_GA4_ID: E2E_GA4_ID, PUBLIC_PRIVACY_CONTACT: E2E_PRIVACY_CONTACT };

// Async spawn keeps this process's event loop free, so the mock can answer the build's requests.
const run = (command, args, env) =>
  new Promise((done) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', shell: !npmCli && process.platform === 'win32' });
    child.on('exit', (code) => done(code ?? 1));
  });
// The default build runs the project's own build script. The analytics variant reuses the theme it
// built, builds into its own directory and must pass check-dist with the analytics settings.
const steps = [
  [...(npmCli ? [process.execPath, [npmCli, 'run', 'build']] : ['npm', ['run', 'build']]), baseEnv],
  [process.execPath, [astro, 'build', '--outDir', analyticsDist], analyticsEnv],
  [process.execPath, [join(root, 'scripts', 'check-dist.mjs'), analyticsDist], analyticsEnv],
];
for (const [command, args, env] of steps) {
  const code = await run(command, args, env);
  if (code !== 0) {
    await mock.close();
    process.exit(code);
  }
}
await mock.close();

const types = { '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain' };
const analyticsServer = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  let file = resolve(analyticsDist, `.${path}`);
  if (file.startsWith(analyticsDist) && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(analyticsDist) || !existsSync(file)) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
analyticsServer.listen(port + 2, '127.0.0.1');

const preview = spawn(process.execPath, [astro, 'preview', '--port', String(port)], { cwd: root, env: baseEnv, stdio: 'inherit' });
const stop = () => {
  analyticsServer.close();
  preview.kill('SIGTERM');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
preview.on('exit', (code) => process.exit(code ?? 0));
