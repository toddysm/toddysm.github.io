export declare const THEME_STORAGE_KEY: 'toddysm-site-theme';
export declare const THEME_MODES: readonly ['light', 'dark'];
export declare function withBase(href: string, base?: string): string;

export interface NavLink {
  label: string;
  /** Site-relative (resolved under the base path), root-absolute or external URL. */
  href: string;
}

export interface SiteLogo {
  /** Site-relative (resolved under the base path), root-absolute or external URL. */
  src: string;
  /** Optional logo for dark mode, resolved like `src`. Without it, `src` is used in both modes. */
  srcDark?: string;
  /** Leave empty when the logo sits next to the site title, or when the title is visually hidden but still in the home link. */
  alt?: string;
  /** Intrinsic width; with `height` it sets the aspect ratio. Defaults to 32. */
  width?: number;
  /** Intrinsic height. Defaults to 32. */
  height?: number;
  /** Rendered height in CSS pixels; the width follows the aspect ratio. Defaults to 32. */
  size?: number;
}
