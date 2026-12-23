import { describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY, withBase } from '@toddysm/site-theme';

describe('withBase', () => {
  it('resolves site-relative links under the base path', () => {
    expect(withBase('docs/guide/', '/regshape/')).toBe('/regshape/docs/guide/');
    expect(withBase('./logo.svg', '/regshape')).toBe('/regshape/logo.svg');
    expect(withBase('', '/regshape/')).toBe('/regshape/');
    expect(withBase('logo.svg', '/')).toBe('/logo.svg');
  });

  it('leaves root-absolute, external and fragment links unchanged', () => {
    for (const href of ['/', '/privacy/', 'https://www.toddysm.com', '//cdn.example.com/a.js', 'mailto:a@b.c', '#projects']) {
      expect(withBase(href, '/regshape/')).toBe(href);
    }
  });
});

describe('THEME_STORAGE_KEY', () => {
  it('stays stable so every site on the domain shares one preference', () => {
    expect(THEME_STORAGE_KEY).toBe('toddysm-site-theme');
  });
});
