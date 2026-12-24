import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assetName, checkTag, downloadUrl, integrity, readPackage, releaseNotes, tagVersion } from '../../scripts/theme-release.mjs';

describe('theme release helpers', () => {
  it('accepts site-theme-v<semver> tags only', () => {
    expect(tagVersion('site-theme-v0.1.0')).toBe('0.1.0');
    expect(tagVersion('site-theme-v1.2.3-rc.1')).toBe('1.2.3-rc.1');
    for (const tag of ['v0.1.0', 'site-theme-0.1.0', 'site-theme-v0.1', 'site-theme-v0.1.0 ', '']) {
      expect(() => tagVersion(tag), tag).toThrow(/is not a site-theme-v<semver> tag/);
    }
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
    expect(notes).toContain('gh attestation verify toddysm-site-theme-0.1.0.tgz --repo toddysm/toddysm.github.io');
    expect(notes).toContain('Peer dependencies: `astro` ^7.0.0.');
  });

  it('keeps the theme package private, so it is never published to the npm registry', () => {
    expect(readPackage().private).toBe(true);
  });
});
