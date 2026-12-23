/** Shared `localStorage` key for the light/dark preference on every site under toddysm.github.io. */
export const THEME_STORAGE_KEY = 'toddysm-site-theme';

/** Values stored under {@link THEME_STORAGE_KEY}. */
export const THEME_MODES = Object.freeze(['light', 'dark']);

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

/**
 * Resolve a site-relative link against the site's base path.
 * External URLs, protocol-relative URLs, fragments and root-absolute paths are returned unchanged.
 * @param {string} href
 * @param {string} base
 * @returns {string}
 */
export function withBase(href, base = '/') {
  if (EXTERNAL.test(href) || href.startsWith('/')) return href;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${href.replace(/^\.\//, '')}`;
}
