# toddysm.github.io

Source for [toddysm.github.io](https://toddysm.github.io/), the portfolio of Toddy Mladenov's open source projects. Each project gets a card with its logo (taken from its README, when it has one), links to its repository, docs and contribution guide, plus its GitHub status (open issues and pull requests, contributors, latest release and last commit), refreshed whenever the site is rebuilt, normally daily.

This repository also contains the shared theme, `@toddysm/site-theme`, which the portfolio and the project sites use for a common look and a shared light/dark mode. Each project publishes its own site from its own repository under `https://toddysm.github.io/<repo>/`. This repository never publishes those paths.

The site is built with [Astro](https://astro.build/) and [Tailwind CSS](https://tailwindcss.com/). The only client-side JavaScript is the theme's light/dark script and, when analytics is enabled, the consent script.

## Quick start

You need [Node.js](https://nodejs.org/) 26 (the version is in `.nvmrc`; with nvm, run `nvm use`) and Git.

```sh
git clone https://github.com/toddysm/toddysm.github.io.git
cd toddysm.github.io
npm ci
npm run dev
```

Open http://localhost:4321/. The dev server reloads when you change the portfolio or the theme. It fetches GitHub status on the first page load and reuses it while it runs. Without network access, the status shows **Unavailable**.

The tests run in Chromium through Playwright, which `npm test` downloads the first time. On Linux, install the browser's system libraries once with `npx playwright install --with-deps chromium` (needs `sudo`).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Builds the theme, then runs the theme's CSS watcher and the Astro dev server together |
| `npm run lint` | Runs ESLint on the repository (configured in `eslint.config.js`) and checks that `package-lock.json` uses only the public npm registry |
| `npm run fix:lockfile` | Rewrites package URLs from a recognized npm mirror to the public registry; see [Dependabot updates](docs/deployment.md#dependabot-updates) |
| `npm run check` | Builds the theme, then type-checks the site with `astro check` |
| `npm test` | Unit tests, browser and accessibility tests, the built-site check and the theme consumer test. The browser tests install Chromium for Playwright the first time. |
| `npm run build` | Builds the site into `dist/` |
| `npm run check:dist` | Checks `dist/` (top-level paths, card logo files, sitemaps, links to unpublished project sites, scripts and analytics code) |
| `npm run preview` | Serves `dist/` at http://localhost:4321/ as it would deploy |
| `npm run validate` | The same checks as CI: a clean `npm ci`, lint, check, all tests and a build. (CI also builds with the repository's analytics variables and checks that build.) Run it before every push. |

## Repository layout

| Path | Contents |
| --- | --- |
| `src/content/projects/` | One JSON file per featured project |
| `src/site.config.ts` | Site title, logo, icons, header navigation (empty), the footer's About link and profile links |
| `src/site-paths.json` | The site's origin, its pages and the top-level paths it may publish |
| `src/pages/`, `src/components/`, `src/layouts/`, `src/lib/` | The portfolio's pages and code |
| `packages/site-theme/` | The shared theme, released separately as a GitHub Release tarball |
| `scripts/` | Dev server, built-site check, test server, theme consumer test, release helpers and the lockfile registry check |
| `tests/` | Unit and browser tests and the theme consumer fixture |
| `.github/` | CI, deploy and theme release workflows, Dependabot and the ruleset definitions |

## Documentation

- [Add or change a featured project](docs/add-a-project.md)
- [Project entry and site configuration reference](docs/content-schema.md)
- [How GitHub status and analytics work](docs/status-and-analytics.md)
- [Release and adopt the shared theme](docs/theme.md)
- [Branches, validation and pull request previews](docs/development-workflow.md)
- [Deployment, scheduled refresh and dependency updates](docs/deployment.md)
