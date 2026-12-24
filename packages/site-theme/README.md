# @toddysm/site-theme

> **Provisional package name.** The npm scope is not confirmed yet. It is confirmed, and the first version published, in [toddysm/toddysm.github.io#7](https://github.com/toddysm/toddysm.github.io/issues/7). Until then, the package is used only from this repository's workspace.

Shared Astro layout, components and precompiled Tailwind CSS for https://toddysm.github.io/ and the project sites published under it.

## What it provides

- `SiteLayout.astro`: page shell with skip link, header, navigation and light/dark toggle. It renders a footer only when the `footer` slot is filled. It accepts extra `<head>` content through the `head` slot, and content above the header, such as a site's own notice banner, through the `before-header` slot (after the skip link, so the skip link stays the first focus stop).
- `components/*`: `Header`, `Footer`, `ThemeToggle` and `ThemeScript`. `ThemeToggle` works only with `ThemeScript` in `<head>`; `SiteLayout` includes both. Its optional `label` prop sets the accessible name (default "Dark mode").
- `styles.css`: precompiled Tailwind CSS. `SiteLayout` imports it automatically.
- `tailwind.css`: color tokens, Tailwind `@theme` values and a `dark` variant that follows the toggle, for a site's own Tailwind entry (see below).
- `THEME_STORAGE_KEY` and `withBase()` from the package root.

The theme contains no analytics and no project content.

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

The logo renders 32 px tall; pass its intrinsic `width` and `height` when it isn't square. Add `srcDark` to show a different logo in dark mode. Relative `href` and `src` values resolve under the site's Astro `base`, for example `/regshape/`. On a site with a base path, the header also shows a shared home link to `/`.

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
