import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assetName, checkTag, downloadUrl, integrity, isPrerelease, readPackage, releaseNotes, tagVersion } from '../../scripts/theme-release.mjs';

const cli = (...args: string[]) =>
  spawnSync(process.execPath, [resolve(import.meta.dirname, '..', '..', 'scripts', 'theme-release.mjs'), ...args], { encoding: 'utf8' });

describe('theme release helpers', () => {
  it('accepts site-theme-v<semver> tags only', () => {
    expect(tagVersion('site-theme-v0.1.0')).toBe('0.1.0');
    expect(tagVersion('site-theme-v1.2.3-rc.1')).toBe('1.2.3-rc.1');
    expect(tagVersion('site-theme-v1.0.0-alpha.0.x-y')).toBe('1.0.0-alpha.0.x-y');
    for (const tag of ['v0.1.0', 'site-theme-0.1.0', 'site-theme-v0.1', 'site-theme-v0.1.0 ', '', 'site-theme-v01.2.3', 'site-theme-v1.2.3-rc..1', 'site-theme-v1.2.3-01', 'site-theme-v1.2.3-']) {
      expect(() => tagVersion(tag), tag).toThrow(/is not a site-theme-v<semver> tag/);
    }
    expect(() => tagVersion('site-theme-v1.2.3+build.1')).toThrow(/has build metadata/);
    expect(isPrerelease('1.2.3-rc.1')).toBe(true);
    expect(isPrerelease('1.2.3')).toBe(false);
  });

  it('the command line exits non-zero for a mismatched or invalid tag', () => {
    expect(cli('check-tag', `site-theme-v${readPackage().version}`).status).toBe(0);
    const mismatch = cli('check-tag', 'site-theme-v99.0.0');
    expect(mismatch.status).not.toBe(0);
    expect(mismatch.stderr).toContain("doesn't match packages/site-theme/package.json version");
    expect(cli('asset', 'not-a-tag').status).not.toBe(0);
    expect(cli('prerelease', 'site-theme-v1.0.0-rc.1').stdout.trim()).toBe('true');
    expect(cli('prerelease', 'site-theme-v1.0.0').stdout.trim()).toBe('false');
    expect(cli('prerelease', 'site-theme-v01.0.0').status).not.toBe(0);
    expect(cli('signer', 'toddysm/toddysm.github.io').stdout.trim()).toBe('toddysm/toddysm.github.io/.github/workflows/release-theme.yml');
  });

  it('fails when the tag does not match the package version', () => {
    expect(checkTag('site-theme-v0.1.0', '0.1.0')).toBe('0.1.0');
    expect(() => checkTag('site-theme-v0.2.0', '0.1.0')).toThrow("Tag site-theme-v0.2.0 doesn't match packages/site-theme/package.json version 0.1.0");
  });

  it('names the asset like npm pack and builds the download URL', () => {
    expect(assetName('@toddysm/site-theme', '0.1.0')).toBe('toddysm-site-theme-0.1.0.tgz');
    expect(downloadUrl('toddysm/toddysm.github.io', 'site-theme-v0.1.0', 'toddysm-site-theme-0.1.0.tgz')).toBe(
      'https://github.com/toddysm/toddysm.github.io/releases/download/site-theme-v0.1.0/toddysm-site-theme-0.1.0.tgz',
    );
  });

  it('computes the npm integrity value of a tarball', () => {
    const data = Buffer.from('tarball bytes');
    expect(integrity(data)).toBe(`sha512-${createHash('sha512').update(data).digest('base64')}`);
  });

  it('writes release notes with the dependency line, integrity and verification command', () => {
    const notes = releaseNotes({
      name: '@toddysm/site-theme',
      version: '0.1.0',
      peerDependencies: { astro: '^7.0.0' },
      repository: 'toddysm/toddysm.github.io',
      tag: 'site-theme-v0.1.0',
      file: 'toddysm-site-theme-0.1.0.tgz',
      integrity: 'sha512-abc',
    });
    expect(notes).toContain(
      '"@toddysm/site-theme": "https://github.com/toddysm/toddysm.github.io/releases/download/site-theme-v0.1.0/toddysm-site-theme-0.1.0.tgz"',
    );
    expect(notes).toContain('Integrity: `sha512-abc`');
    expect(notes).toContain(
      'gh attestation verify toddysm-site-theme-0.1.0.tgz --repo toddysm/toddysm.github.io --signer-workflow toddysm/toddysm.github.io/.github/workflows/release-theme.yml',
    );
    expect(notes).toContain('Peer dependencies: `astro` ^7.0.0.');
  });

  it('keeps the theme package private, so it is never published to the npm registry', () => {
    expect(readPackage().private).toBe(true);
  });
});
