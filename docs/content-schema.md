# Content and site configuration reference

This reference lists every field of a project entry, the site settings in `src/site.config.ts` and the reserved paths in `src/site-paths.json`.

- `npm run build` enforces the project entry rules. Its error message names the entry and the field.
- `npm run check:dist` enforces the rules about links to project sites, top-level paths and card logo files. Its message names the page or the path.

## Project entries

Each featured project is one JSON file in `src/content/projects/`. The file name without `.json` is the entry's ID; it appears in error messages and in the card's HTML IDs. Fields not listed here are rejected.

| Field | Required | Type | Rules |
| --- | --- | --- | --- |
| `repo` | Yes | string | `owner/name` on GitHub, for example `toddysm/regshape`. Each part contains only letters, digits, `_`, `.` and `-`. Unique across entries (case-insensitive). Used for the **Repository** link and the GitHub status. |
| `name` | Yes | string | Display name. Not empty. |
| `description` | Yes | string | 1–280 characters. |
| `docsFallbackUrl` | Yes | `https://` URL | Target of the **Docs** link while `pagesLive` is `false`. Must not be on `toddysm.github.io`. |
| `contributeUrl` | Yes | `https://` URL | Target of the **Contribute** link. |
| `order` | Yes | positive integer | Card position, lowest first. Unique across entries. |
| `pagesUrl` | No | `https://` URL | The project site. Must be exactly `https://toddysm.github.io/<repo name>/`, with the trailing slash and the repository name's letter case. Required when `pagesLive` is `true`. |
| `pagesLive` | No | boolean | Default `false`. When `true`, the **Docs** link points to `pagesUrl`. |
| `newsUrl` | No | `https://` URL | Adds a **News** link. |
| `guidesUrl` | No | `https://` URL | Adds a **Guides** link. |

While `pagesLive` is `false`, `contributeUrl`, `newsUrl` and `guidesUrl` must not point to the project's site (`https://toddysm.github.io/<repo name>/…`). The built-site check also fails if any page links there.

### Card links

| Link | Target |
| --- | --- |
| Repository | `https://github.com/<repo>` |
| Docs | `pagesUrl` when `pagesLive` is `true`; otherwise `docsFallbackUrl` |
| Contribute | `contributeUrl` |
| News | `newsUrl`, if set |
| Guides | `guidesUrl`, if set |

### Card logo

The logo isn't a field. It comes from the first in-repository image in the project's README; see [project logos](status-and-analytics.md#project-logos).

### Example

```json
{
  "repo": "toddysm/regshape",
  "name": "RegShape",
  "description": "A command-line tool and Python library for working with artifacts in OCI registries.",
  "docsFallbackUrl": "https://github.com/toddysm/regshape/tree/main/docs",
  "contributeUrl": "https://github.com/toddysm/regshape/blob/main/CONTRIBUTING.md",
  "order": 1,
  "pagesUrl": "https://toddysm.github.io/regshape/",
  "pagesLive": true
}
```

## Site settings

`src/site.config.ts` exports `site` with these settings:

| Setting | Purpose |
| --- | --- |
| `title`, `description` | Site title and default page description |
| `logo` | Header logo. Required: `src`, a site-relative, root-absolute or external URL. Optional: `alt` (leave empty when the site title names the home link, as here), `srcDark` for dark mode, `width` and `height` (the image's intrinsic size, default 32), and `size`, the rendered height in pixels (default 32; the portfolio uses 96). |
| `showTitle` | Boolean, default `true` in the theme. Whether the header shows the site title next to the logo. The portfolio sets `false`: the title is visually hidden but still names the home link for screen readers. |
| `icons` | Favicon and touch icon `<link>` elements; the files are in `public/` |
| `nav` | Header navigation links (`label`, `href`). Empty in the portfolio, so the header shows no menu. |
| `about` | The footer's **About** link (`label`, `href`), pointing to `https://toddysm.com/about/` |
| `personalSite` | Link to toddysm.com, listed first under **Elsewhere** |
| `operator` | Who runs the site, named on the privacy page |
| `analyticsRetention` | Google Analytics data retention stated on the privacy page; see [status and analytics](status-and-analytics.md#analytics-and-consent) |
| `profiles` | Profile links under **Elsewhere** (`label`, `href`), rendered with `rel="me"` |

To add a profile link, add `{ label: 'Name', href: 'https://…' }` to `profiles`.

## Reserved paths

The portfolio shares `https://toddysm.github.io/` with the project sites. Each project site owns `/<repo>/`, so the portfolio may publish only the top-level paths listed in `src/site-paths.json`:

| Key | Contents |
| --- | --- |
| `origin` | `https://toddysm.github.io` |
| `pages` | Portfolio pages that go in the sitemap: `/` and `/privacy/` |
| `reserved` | Every top-level file and folder the build may produce, for example `_astro`, `privacy`, `project-logos`, `index.html`, `robots.txt`, the sitemaps and the icons |

`npm run check:dist` fails if `dist/` contains a top-level path that isn't reserved, or one named after a featured project's repository. It also fails if `project-logos/` contains a file that isn't a WebP named after a project entry (`<entry-id>.webp`), or one larger than 1 MB. When you add a page or a top-level file in `public/`, add its top-level name to `reserved`. Add a page's path to `pages` too. Never reserve the name of a project repository.
