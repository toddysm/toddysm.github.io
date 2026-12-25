# Add or change a featured project

Each card on the portfolio comes from one JSON file in `src/content/projects/`. This guide shows how to add a project, change or remove one, and link to its project site once that site is live.

## Before you start

- Set up the repository and check that `npm run dev` works. See the [quick start](../README.md#quick-start).
- Have the project's GitHub repository (`owner/name`), a one-sentence description, a link to its current documentation and a link to its contribution guide.

## Add a project

1. Create a branch:

   ```sh
   git switch -c feature/add-<project> origin/main
   ```

2. Create `src/content/projects/<project>.json`. The file name (without `.json`) becomes the card's ID, so use lowercase letters, digits and hyphens. For example:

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

4. Check that the site builds and passes the built-site check:

   ```sh
   npm run build
   npm run check:dist
   ```

   The build fails with a message naming the file and field if an entry breaks a rule, for example a missing field, a duplicate `order` or a link to a project site that isn't live yet.

5. Run `npm run validate`. Then commit, push and open a pull request into `main`. CI runs the same checks and attaches a preview of the built site; see [pull request previews](development-workflow.md#preview-a-pull-request).

## Change or remove a project

- **Change:** edit the project's JSON file. To reorder cards, change the `order` values; they must stay unique.
- **Remove:** delete the project's JSON file. The project's own site under `/<repo>/` is unaffected; this repository never publishes that path.

Then follow steps 3–5 above.

## Link to the project's own site

When the project publishes its site at `https://toddysm.github.io/<repo>/`, point the card's **Docs** link to it:

1. Check that the project site is live at that address.
2. Add these fields to the project's JSON file:

   ```json
   "pagesUrl": "https://toddysm.github.io/example/",
   "pagesLive": true
   ```

   `pagesUrl` must be exactly `https://toddysm.github.io/<repo name>/`, with the trailing slash. While `pagesLive` is `false`, the build rejects any link to that address, so the portfolio never links to a site that doesn't exist yet.

3. Validate and open a pull request as in steps 3–5 above.

To go back to the fallback docs, set `pagesLive` to `false`.
