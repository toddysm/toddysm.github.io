// package-lock.json must download every package from the public npm registry: Dependabot can reach
// only registry.npmjs.org (no private registries are configured), and contributors may not reach a
// private mirror. Installs through a mirror (such as an Azure Artifacts upstream feed) record the
// mirror's URLs; fixLockfile rewrites them, keeping each package's integrity hash. Installs through a
// mirror keep working afterwards, because npm's default replace-registry-host=npmjs fetches
// registry.npmjs.org URLs from the configured registry.

export const NPM_REGISTRY = 'https://registry.npmjs.org/';
// Azure Artifacts and similar mirrors serve "<feed>/npm/registry/<package>/-/<file>.tgz".
const MIRROR_PATH = /^https:\/\/[^/]+\/.*?\/npm\/registry\/((?:@[^/]+\/)?[^/@]+\/-\/[^/]+\.tgz)$/;

/** Lists every downloaded package whose resolved URL isn't on the public npm registry. */
export function checkLockfile(lock) {
  const problems = [];
  for (const [path, entry] of Object.entries(lock.packages ?? {})) {
    const resolved = entry.resolved;
    if (typeof resolved !== 'string' || !/^[a-z+]+:\/\//.test(resolved)) continue;
    if (!resolved.startsWith(NPM_REGISTRY)) problems.push(`${path}: ${resolved}`);
  }
  return problems;
}

/** Rewrites mirror URLs to the public registry in place; returns how many entries changed. */
export function fixLockfile(lock) {
  let changed = 0;
  for (const entry of Object.values(lock.packages ?? {})) {
    const match = typeof entry.resolved === 'string' ? MIRROR_PATH.exec(entry.resolved) : null;
    if (match && !entry.resolved.startsWith(NPM_REGISTRY)) {
      entry.resolved = `${NPM_REGISTRY}${match[1]}`;
      changed++;
    }
  }
  return changed;
}
