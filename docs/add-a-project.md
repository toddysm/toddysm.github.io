# Add or change a featured project

Each card on the portfolio comes from one JSON file in `src/content/projects/`. This guide shows how to add a project, change or remove one, show its logo, and link to its project site once that site is live.

## Before you start

- Set up the repository and check that `npm run dev` works. See the [quick start](../README.md#quick-start).
- Install the [GitHub CLI](https://cli.github.com/) and sign in with `gh auth login`. You also need push access to this repository.
- Have the project's GitHub repository (`owner/name`), a one-sentence description, a link to its current documentation and a link to its contribution guide.

## Add a project

1. Create a branch from the latest `main`:

   ```sh
   git fetch origin
   git switch -c feature/add-<project> origin/main
   ```

2. Create `src/content/projects/<project>.json`. The file name (without `.json`) becomes the entry's ID, so use lowercase letters, digits and hyphens. For example:

   ```json
   {
     "repo": "toddysm/example",
     "name": "Example",
     "description": "One or two sentences about what the project does and who it's for.",
     "docsFallbackUrl": "https://github.com/toddysm/example#readme",
     "contributeUrl": "https://github.com/toddysm/example/blob/main/CONTRIBUTING.md",
     "order": 4
   }
   ```

   - `order` sets the card's position. Use a number that no other project uses.
   - `docsFallbackUrl` is where the **Docs** link points until the project's own site is live. It must not be on `toddysm.github.io`.
   - Optional `newsUrl` and `guidesUrl` add **News** and **Guides** links.

   Every field and rule is listed in the [content schema reference](content-schema.md#project-entries).

3. Preview it. With `npm run dev` running, open http://localhost:4321/ and check the new card, including its GitHub status.

4. Stop the dev server (Ctrl+C). Then check that the site builds and passes the built-site check:

   ```sh
   npm run build
   npm run check:dist
   ```

   If an entry breaks a rule, the build fails with a message naming the entry and field, for example a missing field, a duplicate `order` or a link to a project site that isn't live yet.

5. Run the full validation, then commit, push and open a pull request into `main`:

   ```sh
   npm run validate
   git add src/content/projects/
   git commit -m "<describe the change, for example: Add Example to the portfolio>"
   git push -u origin HEAD
   gh pr create --base main
   ```

   CI runs the same checks and attaches a preview of the built site. See [make a change](development-workflow.md#make-a-change) and [preview a pull request](development-workflow.md#preview-a-pull-request).

## Change or remove a project

- **Change:** edit the project's JSON file. To reorder cards, change the `order` values; they must stay unique.
- **Remove:** delete the project's JSON file. The project's own site under `/<repo>/` is unaffected; this repository never publishes that path.

Do this on a new branch (step 1 above), then follow steps 3–5.

## Show the project's logo

The card shows the project's logo when the project's README has one. This is a change in the project's repository, not this one.

1. On the project's default branch, commit the logo as a PNG, JPEG, WebP or GIF of at most 1 MB, ideally square and at least 128 × 128 px. SVG isn't accepted, and an animated image keeps only its first frame.
2. In the project's README on the default branch, make the logo the first image with a path inside the repository, outside code and HTML comments. Badges and other external images may come before it. Use an inline Markdown image (`![Example](docs/media/logo.png)`) or an HTML `<img src>`; reference-style images (`![Example][logo]`) aren't recognized. An image whose path ends in `#gh-dark-mode-only` is skipped, so with a light/dark pair the light image becomes the logo. For example:

   ```html
   <p align="center"><img src="docs/media/logo.png" alt="Example" width="160"></p>
   ```

3. The portfolio picks it up at its next deployment: the next push to `main`, the daily run, or a manual run (`gh workflow run deploy.yml --ref main`).

To check, once the change is on the project's default branch, run `npm run build` in this repository with a token as described in [the optional token](status-and-analytics.md#the-optional-token). The build reads the project from GitHub, not from a local clone. The logo is then in `dist/project-logos/<entry-id>.webp`; otherwise the build output has a `[logo]` line for the project that says why there's no logo. The rules are in [project logos](status-and-analytics.md#project-logos).

## Link to the project's own site

When the project publishes its site at `https://toddysm.github.io/<repo>/`, point the card's **Docs** link to it:

1. Check that the project site is live. This command should report `HTTP/2 200`:

   ```sh
   curl -sSI https://toddysm.github.io/<repo>/ | head -1
   ```

2. On a new branch (step 1 above), add these fields to the project's JSON file:

   ```json
   "pagesUrl": "https://toddysm.github.io/example/",
   "pagesLive": true
   ```

   `pagesUrl` must be exactly `https://toddysm.github.io/<repo name>/`, with the trailing slash. While `pagesLive` is `false`, the build and `npm run check:dist` reject links to that address, so the portfolio never links to a site that doesn't exist yet.

3. Follow steps 3–5 above.

To go back to the fallback docs, set `pagesLive` to `false` on a new branch (step 1 above). If `contributeUrl`, `newsUrl` or `guidesUrl` point to the project site, change them back to addresses outside it at the same time, or the build fails. Then follow steps 3–5.
