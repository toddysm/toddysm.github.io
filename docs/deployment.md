# Deployment, scheduled refresh and dependency updates

The site is built and deployed by GitHub Actions. This guide explains what each workflow does, how to check and roll back a deployment, what to do when the daily refresh stops, and how to handle Dependabot updates.

## Workflows

| Workflow | File | Runs on | What it does |
| --- | --- | --- | --- |
| CI | `.github/workflows/ci.yml` | Every pull request; pushes to `main` and `integration/**` | The **Validate** job: lint, `astro check`, tests, a production build checked with `check:dist`, and the `site-dist` preview artifact. Never deploys. |
| Deploy site | `.github/workflows/deploy.yml` | Pushes to `main`, daily (scheduled for 06:23 UTC; GitHub may start it later), manual runs | Builds and checks `dist/`, then deploys it to GitHub Pages |
| Release site theme | `.github/workflows/release-theme.yml` | Pushed `site-theme-v<version>` tags | Releases the shared theme; see [the theme guide](theme.md#release-a-new-version) |

Each workflow grants only the permissions its jobs need. Third-party actions are pinned to full commit SHAs. Pull requests from forks get a read-only token and no secrets.

## What triggers a deployment

The **Deploy site** workflow has two jobs:

- **build** decides whether to deploy, installs the dependencies, builds with the workflow token (for GitHub status) and the [`PUBLIC_GA4_ID` and `PUBLIC_PRIVACY_CONTACT` repository variables](status-and-analytics.md#turning-analytics-on), and runs `check:dist`.
- **deploy** publishes `dist/` to GitHub Pages.

The **deploy** job runs only when both are true:

- The run is for `main`. Manual runs on other branches build and check the site, then skip the deployment with a warning.
- The Pages source is **GitHub Actions**, as it has been since 2026-12-25. If it were ever set back to a branch, every run would skip the deployment with the warning "The Pages source is still a branch"; see [Pages source](#pages-source).

Deployments never overlap. Runs for `main` wait for each other, and a newer waiting run replaces an older waiting one.

The daily run redeploys the same source, refreshing the GitHub status and its **GitHub status updated** time.

To deploy without a code change, run the workflow manually:

```sh
gh workflow run deploy.yml --ref main
```

## Verify a deployment

1. Check the latest run:

   ```sh
   gh run list --workflow deploy.yml --limit 3
   gh run view <run-id>
   ```

   The **deploy** job must have succeeded, not been skipped. Its summary links to the site.

2. Open https://toddysm.github.io/ and https://toddysm.github.io/privacy/. Check that **GitHub status updated** shows the run's time.

3. Check that any live project site under `/<repo>/` still loads. The portfolio never publishes those paths, and `check:dist` fails the build if it would.

## Roll back

To undo a change that broke the site, revert its commit on `main` through a pull request:

```sh
git fetch origin
git switch -c revert/<short-name> origin/main
git revert <commit>
npm run validate
git push -u origin HEAD
gh pr create --base main
```

Merging the revert deploys the previous version. For a faster temporary fix, you can re-run the last good **Deploy site** run (**Re-run all jobs**), if it's less than 30 days old; GitHub doesn't re-run older runs. The re-run rebuilds that run's commit, but the next push or daily run deploys `main` again, so still revert the change.

## Pages source

GitHub Pages publishes the site from GitHub Actions (**Settings** → **Pages** → **Build and deployment** → **Source**: **GitHub Actions**). The repository owner switched it from the `main` branch root on 2026-12-25. To check it:

```sh
gh api repos/toddysm/toddysm.github.io/pages --jq .build_type
```

It must print `workflow`; otherwise the deploy job skips every deployment. If it prints anything else, set **Source** back to **GitHub Actions**, run `gh workflow run deploy.yml --ref main`, and [verify the deployment](#verify-a-deployment).

Don't switch the source back to **Deploy from a branch**. The repository root no longer has a placeholder page or a `.nojekyll` file, so Pages would run Jekyll on the repository and publish its files instead of the site. To undo a bad change, [roll back](#roll-back) instead.

## Branch rulesets

The rules for `main` and `integration/**` are defined in `.github/rulesets/main.json` and `.github/rulesets/integration.json`; [the development workflow](development-workflow.md#branch-protection) summarizes them. GitHub doesn't read these files on its own. The repository owner applied them on 2026-12-27 with the steps below; use the same steps if they ever need to be applied again, for example after being deleted.

Before applying them, check that the repository allows both merge commits and squash merging (**Settings** → **General** → **Pull Requests**). A ruleset can only narrow the merge methods the repository allows, and integration branches need merge commits for syncs. `main`'s ruleset still allows only squash.

```sh
gh repo view toddysm/toddysm.github.io --json mergeCommitAllowed,squashMergeAllowed
```

Both values must be `true`. To turn merge commits on, run `gh repo edit toddysm/toddysm.github.io --enable-merge-commit`.

1. Check whether the rulesets already exist. If `main` or `integration branches` is listed, don't run step 2 for it, because that creates a duplicate; to change it, use the `PUT` command below.

   ```sh
   gh api repos/toddysm/toddysm.github.io/rulesets --jq '.[] | "\(.id) \(.name) \(.enforcement)"'
   ```

2. Apply them:

   ```sh
   gh api -X POST repos/toddysm/toddysm.github.io/rulesets --input .github/rulesets/main.json
   gh api -X POST repos/toddysm/toddysm.github.io/rulesets --input .github/rulesets/integration.json
   ```

   You can also import them under **Settings** → **Rules** → **Rulesets** → **New ruleset** → **Import a ruleset**.

3. Run the command from step 1 again. It should list `main` and `integration branches`, both `active`.

4. Check that a new integration branch can still be created with a push, then delete it:

   ```sh
   git fetch origin
   git push origin origin/main:refs/heads/integration/ruleset-check
   git push origin --delete integration/ruleset-check
   ```

   If the first push is rejected, the integration ruleset also blocks branch creation; update it before anyone needs an integration branch.

To change a rule later, update the JSON file through a pull request, then apply it to the existing ruleset with its ID from step 1:

```sh
gh api -X PUT repos/toddysm/toddysm.github.io/rulesets/<id> --input .github/rulesets/<file>.json
```

To remove a ruleset, run `gh api -X DELETE repos/toddysm/toddysm.github.io/rulesets/<id>`.

## When the daily refresh stops

GitHub disables scheduled workflows in a public repository after 60 days without activity in it. When that happens, the **GitHub status updated** time on the site stops advancing, and the **Deploy site** workflow shows as disabled.

To check:

```sh
gh workflow list --all
```

A disabled workflow shows a state such as `disabled_inactivity`. On GitHub, the workflow's page in the **Actions** tab shows a banner.

To re-enable it and refresh the site:

```sh
gh workflow enable deploy.yml
gh workflow run deploy.yml --ref main
```

You can also select **Enable workflow** on the workflow's page.

## Dependabot updates

Dependabot (`.github/dependabot.yml`) checks every week for updates to the npm packages, including the theme's, and to the GitHub Actions:

- Minor and patch updates are grouped into one pull request per ecosystem. Each major update gets its own pull request.
- A new release is proposed only after it has been out for 7 days. Security updates aren't delayed.
- Action updates keep the full commit SHA pins and update the version comment next to each one.
- Dependabot can download npm packages only from the public registry, so every package in `package-lock.json` must come from `https://registry.npmjs.org/`. `npm run lint` fails otherwise.

If your npm installs go through a mirror, run `npm run fix:lockfile` after installing. It rewrites URLs from mirrors that use the `…/npm/registry/<package>/-/<file>.tgz` layout, such as Azure Artifacts feeds; installs through the mirror keep working afterwards. If it still reports URLs, reinstall those packages from the public registry, as its output says. CI then confirms that every package installs from the public registry; to check locally, run `npm ci --registry=https://registry.npmjs.org/` if you can reach it.

To handle a Dependabot pull request:

1. Wait for **Validate** to pass. CI runs the full test suite and builds the preview artifact. If the pull request is out of date with `main`, comment `@dependabot rebase` and wait for **Validate** again. Don't use **Update branch**; Dependabot stops maintaining a pull request that someone else changed.
2. For a major update, read the release notes for breaking changes. Check out the branch, run `npm run validate`, and [preview the site](development-workflow.md#preview-a-pull-request).
3. Squash-merge it. Merging deploys the site, so check the deployment afterwards.

If an update breaks the build, tell Dependabot to skip it with a comment on its pull request, and open an issue to track the fix:

- On a pull request for one dependency: `@dependabot ignore this major version`, `@dependabot ignore this minor version` or `@dependabot ignore this patch version`, whichever matches the update
- On a grouped minor and patch pull request, name the dependency: `@dependabot ignore <dependency-name> minor version` or `@dependabot ignore <dependency-name> patch version`, or `@dependabot ignore <dependency-name>` to skip all its updates
