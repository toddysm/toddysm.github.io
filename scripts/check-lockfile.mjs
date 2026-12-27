// Fails when package-lock.json downloads a package from anywhere but registry.npmjs.org.
// Usage: node scripts/check-lockfile.mjs [--fix]   (--fix rewrites mirror URLs to the public registry)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLockfile, fixLockfile } from './lib/lockfile-registry.mjs';

const file = join(import.meta.dirname, '..', 'package-lock.json');
const lock = JSON.parse(readFileSync(file, 'utf8'));
const fix = process.argv.includes('--fix');
if (fix) {
  const changed = fixLockfile(lock);
  if (changed > 0) writeFileSync(file, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`Rewrote ${changed} package URL(s) to the public npm registry.`);
}
const problems = checkLockfile(lock);
if (problems.length > 0) {
  console.error(`package-lock.json downloads ${problems.length} package(s) from outside https://registry.npmjs.org/:`);
  for (const problem of problems.slice(0, 10)) console.error(`- ${problem}`);
  if (problems.length > 10) console.error(`- … and ${problems.length - 10} more`);
  const fixable = fix ? 0 : fixLockfile(structuredClone(lock));
  if (fixable > 0) {
    console.error(`Run \`npm run fix:lockfile\` to rewrite ${fixable} of them.`);
  }
  if (fixable < problems.length) {
    console.error('URLs not from a recognized npm mirror need a manual change, for example reinstalling those packages from the public registry.');
  }
  console.error(
    'CI installs from registry.npmjs.org and confirms the result. To check locally, run `npm ci --registry=https://registry.npmjs.org/` if you can reach it.',
  );
  process.exit(1);
}
