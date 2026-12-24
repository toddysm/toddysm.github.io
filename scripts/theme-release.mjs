// Helpers for releasing packages/site-theme as a GitHub Release tarball (design revision 3).
// Usage:
//   node scripts/theme-release.mjs check-tag <tag>              fails unless the tag matches the package version
//   node scripts/theme-release.mjs asset <tag>                  prints the tarball file name
//   node scripts/theme-release.mjs url <tag> <owner/repo>       prints the tarball download URL
//   node scripts/theme-release.mjs integrity <tarball>          prints the tarball's npm integrity value
//   node scripts/theme-release.mjs prerelease <tag>             prints true for a prerelease version
//   node scripts/theme-release.mjs signer <owner/repo>          prints the --signer-workflow value
//   node scripts/theme-release.mjs notes <tag> <tarball> <owner/repo>   prints the release notes
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Strict SemVer 2.0.0 without build metadata (no leading zeros or empty identifiers).
const IDENTIFIER = '(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)';
const SEMVER = new RegExp(`^(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-${IDENTIFIER}(?:\\.${IDENTIFIER})*)?$`);
export const WORKFLOW = '.github/workflows/release-theme.yml';
const packagePath = resolve(import.meta.dirname, '..', 'packages', 'site-theme', 'package.json');

export function readPackage(path = packagePath) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** The version a `site-theme-v<semver>` tag names; throws for any other tag. */
export function tagVersion(tag) {
  const version = /^site-theme-v(.+)$/.exec(tag ?? '')?.[1];
  if (version?.includes('+')) throw new Error(`"${tag}" has build metadata, which theme releases don't use`);
  if (!version || !SEMVER.test(version)) throw new Error(`"${tag}" is not a site-theme-v<semver> tag`);
  return version;
}

export const isPrerelease = (version) => version.includes('-');

/** The `--signer-workflow` value that binds an attestation to this release workflow. */
export const signerWorkflow = (repository) => `${repository}/${WORKFLOW}`;

/** Throws unless the tag names exactly the package's version. */
export function checkTag(tag, version) {
  const tagged = tagVersion(tag);
  if (tagged !== version) throw new Error(`Tag ${tag} doesn't match packages/site-theme/package.json version ${version}`);
  return tagged;
}

/** File name `npm pack` gives the theme, for example toddysm-site-theme-0.1.0.tgz. */
export function assetName(name, version) {
  return `${name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`;
}

export function downloadUrl(repository, tag, file) {
  return `https://github.com/${repository}/releases/download/${tag}/${file}`;
}

/** The npm integrity value npm records in lockfiles for a tarball. */
export function integrity(buffer) {
  return `sha512-${createHash('sha512').update(buffer).digest('base64')}`;
}

export function releaseNotes({ name, version, peerDependencies = {}, repository, tag, file, integrity: hash }) {
  const url = downloadUrl(repository, tag, file);
  const peers = Object.entries(peerDependencies).map(([peer, range]) => `\`${peer}\` ${range}`).join(', ');
  return `Shared theme for toddysm.github.io and its project sites, version ${version}.

## Install

Add the release to \`dependencies\` in a site's \`package.json\`, then run \`npm install\`. The lockfile records the integrity hash.

\`\`\`json
"${name}": "${url}"
\`\`\`
${peers ? `\nPeer dependencies: ${peers}.\n` : ''}
## Verify

- Integrity: \`${hash}\`
- Build provenance: \`gh attestation verify ${file} --repo ${repository} --signer-workflow ${signerWorkflow(repository)}\`
`;
}

// Compare real paths, so a symlinked checkout can't silently skip the CLI (and its tag check).
const isMain = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const [command, tag, ...rest] = process.argv.slice(2);
  try {
    if (command === 'integrity') {
      console.log(integrity(readFileSync(tag)));
      process.exit(0);
    }
    if (command === 'signer') {
      if (!/^[\w.-]+\/[\w.-]+$/.test(tag ?? '')) throw new Error(`"${tag}" is not an owner/repo name`);
      console.log(signerWorkflow(tag));
      process.exit(0);
    }
    if (command === 'prerelease') {
      console.log(String(isPrerelease(tagVersion(tag))));
      process.exit(0);
    }
    const pkg = readPackage();
    const version = checkTag(tag, pkg.version);
    const file = assetName(pkg.name, version);
    if (command === 'check-tag') console.log(`Tag ${tag} matches ${pkg.name}@${version}`);
    else if (command === 'asset') console.log(file);
    else if (command === 'url') console.log(downloadUrl(rest[0], tag, file));
    else if (command === 'notes') {
      const [tarball, repository] = rest;
      if (basename(tarball) !== file) throw new Error(`Expected ${file}, got ${basename(tarball)}`);
      process.stdout.write(releaseNotes({ ...pkg, version, repository, tag, file, integrity: integrity(readFileSync(tarball)) }));
    } else throw new Error(`Unknown command "${command}"`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
