# Release and adopt the shared theme

The shared theme, `@toddysm/site-theme`, gives the portfolio and the project sites the same header, layout, styles and light/dark mode. It lives in `packages/site-theme/`. Each version is released as a tarball attached to a GitHub Release of this repository, not on the npm registry, and project repositories install it from the release URL.

- [Release a new version](#release-a-new-version) (in this repository)
- [Adopt the theme in a project site](#adopt-the-theme-in-a-project-site)
- [Upgrade a project site](#upgrade-a-project-site)

For the theme's components, props, slots and Tailwind setup, see the [theme README](../packages/site-theme/README.md).

## Release a new version

You need push access to this repository, and the [GitHub CLI](https://cli.github.com/) for the checks.

1. On a branch, make the theme changes and set the new version. Use [semantic versioning](https://semver.org/); a prerelease such as `0.2.0-rc.1` is published as a GitHub prerelease. Build metadata (`+…`) isn't allowed.

   ```sh
   npm version 0.2.0 --workspace @toddysm/site-theme --no-git-tag-version
   ```

   This updates `packages/site-theme/package.json` and `package-lock.json`.

2. Run `npm run validate`, then open a pull request into `main` and merge it once CI passes. The portfolio builds with the theme in this repository, so the merge also ships the theme change to the portfolio at its next deployment, whatever happens to the release.

3. Tag the pull request's merge commit with `site-theme-v<version>` and push the tag. Use the merge commit's SHA, not the tip of `main`, so later merges don't end up in the release:

   ```sh
   git fetch origin
   sha="$(gh pr view <pr-number> --json mergeCommit --jq .mergeCommit.oid)"
   git tag -a site-theme-v0.2.0 "$sha" -m "@toddysm/site-theme 0.2.0"
   git push origin site-theme-v0.2.0
   ```

   The tag must match the version in `packages/site-theme/package.json` exactly. If it doesn't, the release workflow fails before creating anything.

4. Watch the **Release site theme** workflow. Its run appears a few seconds after the push, filed under the tag's name:

   ```sh
   gh run list --workflow release-theme.yml --branch site-theme-v0.2.0
   gh run watch <run-id>
   ```

   It has three jobs:
   - **build** checks the tag, runs the checks and tests, packs the theme and tests that exact tarball in a sample site.
   - **release** creates a build-provenance attestation for the tarball and publishes the GitHub Release.
   - **verify** installs the theme from the release URL, checks its integrity hash, and verifies the attestation.

   If a job fails:
   - **verify** only, for example on a network error: re-run that job. The release isn't created again.
   - **build** or **release**, on a temporary error: re-run the failed jobs.
   - **build** or **release**, because something needs a fix: first check that no release exists (`gh release view site-theme-v0.2.0` reports "release not found"). Fix the problem through a pull request, delete the tag, then tag the new merge commit as in step 3. Deleting the tag is safe only while nothing has been released.

     ```sh
     git push origin --delete site-theme-v0.2.0
     git tag -d site-theme-v0.2.0
     ```

5. Check the release. Its notes show the dependency line, the tarball's integrity hash and the attestation command. To verify the tarball yourself:

   ```sh
   gh release download site-theme-v0.2.0 --repo toddysm/toddysm.github.io --pattern '*.tgz'
   gh attestation verify toddysm-site-theme-0.2.0.tgz --repo toddysm/toddysm.github.io \
     --signer-workflow toddysm/toddysm.github.io/.github/workflows/release-theme.yml
   ```

Don't replace a published version: project lockfiles record its integrity hash, so their installs would fail. To fix a bad release, release the next patch version.

Releasing doesn't change any live site. The portfolio always builds with the theme in this repository; project sites change only when they update their dependency.

## Adopt the theme in a project site

A project site is an Astro site in the project's own repository, published by that repository to `https://toddysm.github.io/<repo>/`.

You need Astro 7 (`astro` `^7.0.0` is the theme's peer dependency). This repository builds and tests the theme with Node.js 26.

1. In the project site's `astro.config.mjs`, set the origin and the project's base path:

   ```js
   import { defineConfig } from 'astro/config';

   export default defineConfig({
     site: 'https://toddysm.github.io',
     base: '/regshape/',
   });
   ```

2. Add the theme to `dependencies` in the site's `package.json`, using the URL from the [latest release](https://github.com/toddysm/toddysm.github.io/releases?q=site-theme&expanded=true), then run `npm install`:

   ```json
   "@toddysm/site-theme": "https://github.com/toddysm/toddysm.github.io/releases/download/site-theme-v0.1.0/toddysm-site-theme-0.1.0.tgz"
   ```

   The lockfile records the tarball's integrity hash. Check that it matches the hash in the release notes:

   ```sh
   node -p "require('./package-lock.json').packages['node_modules/@toddysm/site-theme'].integrity"
   ```

3. Use `SiteLayout` for the site's pages:

   ```astro
   ---
   import SiteLayout from '@toddysm/site-theme/SiteLayout.astro';
   const nav = [{ label: 'Guide', href: 'docs/guide/' }];
   ---

   <SiteLayout title="regshape" nav={nav} logo={{ src: 'logo.svg' }} homeLabel="All projects">
     <h1>regshape</h1>
   </SiteLayout>
   ```

   Relative `href` and `src` values resolve under the base path, so `docs/guide/` links to `/regshape/docs/guide/`. The header also links home to the portfolio at `/`.

4. Leave the light/dark mode as it is. Every site using the theme stores the visitor's choice under the same `localStorage` key, `toddysm-site-theme`, so the choice carries across the portfolio and all project sites. Don't add another theme toggle or mode script.

5. Build and preview the site, for example with `npx astro build` and `npx astro preview`. Check that every page, link and asset is under `/<repo>/`, except the header's shared home link to `/`. Then publish the site from the project repository's own GitHub Pages workflow.

6. Once the site is live, switch the project's card on the portfolio to it; see [link to the project's own site](add-a-project.md#link-to-the-projects-own-site).

## Upgrade a project site

1. Change the theme URL in the project site's `package.json` to the newer release, and run `npm install`.
2. Check that the lockfile's integrity hash for `@toddysm/site-theme` matches the new release notes, with the command in [adoption step 2](#adopt-the-theme-in-a-project-site).
3. Build and check the site, then deploy it.

To go back, restore the previous URL and lockfile, and deploy again.
