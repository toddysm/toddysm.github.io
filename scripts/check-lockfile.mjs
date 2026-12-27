// Fails when package-lock.json downloads a package from anywhere but registry.npmjs.org.
// Usage: node scripts/check-lockfile.mjs [--fix]   (--fix rewrites mirror URLs to the public registry)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLockfile, fixLockfile } from './lib/lockfile-registry.mjs';

const file = join(import.meta.dirname, '..', 'package-lock.json');
const lock = JSON.parse(readFileSync(file, 'utf8'));
if (process.argv.includes('--fix')) {
  const changed = fixLockfile(lock);
  if (changed > 0) writeFileSync(file, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`Rewrote ${changed} package URL(s) to the public npm registry.`);
}
const problems = checkLockfile(lock);
if (problems.length > 0) {
  console.error(`package-lock.json downloads ${problems.length} package(s) from outside https://registry.npmjs.org/:`);
  for (const problem of problems.slice(0, 10)) console.error(`- ${problem}`);
  if (problems.length > 10) console.error(`- … and ${problems.length - 10} more`);
  console.error('Run `npm run fix:lockfile`, then `npm ci` to check that the lockfile still installs.');
  process.exit(1);
}
