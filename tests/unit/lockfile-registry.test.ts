import { describe, expect, it } from 'vitest';
import { checkLockfile, fixLockfile } from '../../scripts/lib/lockfile-registry.mjs';

const mirror = 'https://ms-feed-25.pkgs.visualstudio.com/1es-public/_packaging/npm-public/npm/registry';

describe('lockfile registry', () => {
  it('rewrites mirror URLs to the public registry and keeps integrity', () => {
    const lock = {
      packages: {
        '': { name: 'site' },
        'node_modules/astro': { resolved: `${mirror}/astro/-/astro-7.5.2.tgz`, integrity: 'sha512-a' },
        'node_modules/@types/node': { resolved: `${mirror}/@types/node/-/node-26.6.12.tgz`, integrity: 'sha512-b' },
        'node_modules/@toddysm/site-theme': { resolved: 'packages/site-theme', link: true },
      },
    };
    expect(checkLockfile(lock)).toHaveLength(2);
    expect(fixLockfile(lock)).toBe(2);
    expect(lock.packages['node_modules/astro']).toEqual({
      resolved: 'https://registry.npmjs.org/astro/-/astro-7.5.2.tgz',
      integrity: 'sha512-a',
    });
    expect(lock.packages['node_modules/@types/node'].resolved).toBe('https://registry.npmjs.org/@types/node/-/node-26.6.12.tgz');
    expect(checkLockfile(lock)).toEqual([]);
  });

  it('reports URLs it cannot rewrite', () => {
    const lock = { packages: { 'node_modules/x': { resolved: 'https://example.com/x.tgz' } } };
    expect(fixLockfile(lock)).toBe(0);
    expect(checkLockfile(lock)).toEqual(['node_modules/x: https://example.com/x.tgz']);
  });
});
