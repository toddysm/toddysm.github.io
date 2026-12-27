# @toddysm/site-theme

> **Released as GitHub Release tarballs, not on the npm registry.** Each version is a `site-theme-v<version>` release of [toddysm/toddysm.github.io](https://github.com/toddysm/toddysm.github.io/releases) with the packed tarball and a build-provenance attestation. The package is marked `private` so it can't be published to the npm registry by accident.

Shared Astro layout, components and precompiled Tailwind CSS for https://toddysm.github.io/ and the project sites published under it.

## What it provides

- `SiteLayout.astro`: page shell with skip link, header, navigation and light/dark toggle. It renders a footer only when the `footer` slot is filled. It accepts extra `<head>` content through the `head` slot, and content above the header, such as a site's own notice banner, through the `before-header` slot (after the skip link, so the skip link stays the first focus stop).
- `components/*`: `Header`, `Footer`, `ThemeToggle` and `ThemeScript`. `ThemeToggle` works only with `ThemeScript` in `<head>`; `SiteLayout` includes both. Its optional `label` prop sets the accessible name (default "Dark mode").
- `styles.css`: precompiled Tailwind CSS. `SiteLayout` imports it automatically.
- `tailwind.css`: color tokens, Tailwind `@theme` values and a `dark` variant that follows the toggle, for a site's own Tailwind entry (see below).
- `THEME_STORAGE_KEY` and `withBase()` from the package root.

The theme contains no analytics and no project content.

## Install

Add a release to `dependencies` in the site's `package.json`, using the URL from the release notes, then run `npm install`. The lockfile records the tarball's integrity hash.

```json
"@toddysm/site-theme": "https://github.com/toddysm/toddysm.github.io/releases/download/site-theme-v0.1.0/toddysm-site-theme-0.1.0.tgz"
```

To upgrade, change the URL to a newer release and redeploy. To check where a tarball came from:

```sh
gh attestation verify toddysm-site-theme-0.1.0.tgz --repo toddysm/toddysm.github.io \
  --signer-workflow toddysm/toddysm.github.io/.github/workflows/release-theme.yml
```

## Use

```astro
---
import SiteLayout from '@toddysm/site-theme/SiteLayout.astro';
const nav = [{ label: 'Guide', href: 'docs/guide/' }];
---

<SiteLayout title="regshape" nav={nav} logo={{ src: 'logo.svg' }} homeLabel="All projects">
  <h1>regshape</h1>
  <Fragment slot="footer"><a href="https://github.com/toddysm/regshape">Source</a></Fragment>
</SiteLayout>
```

The logo renders 32 px tall; set `size` on the logo for a different rendered height, for example `logo={{ src: 'logo.png', width: 192, height: 192, size: 96 }}`. Pass its intrinsic `width` and `height` when it isn't square. Add `srcDark` to show a different logo in dark mode. To show only the logo, pass `showTitle={false}`: the title is then visually hidden but still names the home link for screen readers, so keep the logo's `alt` empty. Without a logo, the title stays visible. `size` and `showTitle` were added after 0.1.0; they need the next theme release. Relative `href` and `src` values resolve under the site's Astro `base`, for example `/regshape/`. On a site with a base path, the header also shows a shared home link to `/`.

## Your own Tailwind utilities

`SiteLayout` already loads the theme's base styles, including Tailwind's preflight. To add utilities of your own, import only Tailwind's theme and utilities layers, then the theme tokens:

```css
@layer theme, base, components, utilities;
@import 'tailwindcss/theme.css' layer(theme);
@import 'tailwindcss/utilities.css' layer(utilities) source('..');
@import '@toddysm/site-theme/tailwind.css';
```

Don't import the full `tailwindcss` entry. Its second copy of preflight overrides the theme's link color and underline.

## Light and dark mode

Every site stores the visitor's choice under the same `localStorage` key (`toddysm-site-theme`), so the choice carries across the portfolio and project sites. With nothing stored, the system setting applies. An inline script in `<head>` applies the mode before first paint.
