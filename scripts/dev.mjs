// Runs the theme's Tailwind watcher alongside `astro dev`, so theme and portfolio changes both live-reload.
import { spawn, spawnSync } from 'node:child_process';

const windows = process.platform === 'win32';
const npm = windows ? 'npm.cmd' : 'npm';
const npx = windows ? 'npx.cmd' : 'npx';
const extra = process.argv.slice(2);

const build = spawnSync(npm, ['run', 'build:theme'], { stdio: 'inherit', shell: windows });
if (build.status !== 0) process.exit(build.status ?? 1);

const children = [
  spawn(npm, ['run', 'dev', '--workspace', '@toddysm/site-theme'], { stdio: 'inherit', shell: windows }),
  spawn(npx, ['--no-install', 'astro', 'dev', ...extra], { stdio: 'inherit', shell: windows }),
];

const stop = (code) => {
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  process.exit(code);
};
for (const child of children) child.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));
