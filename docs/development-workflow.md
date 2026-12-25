# Branches, validation and pull request previews

Every change reaches `main` through a pull request that passes CI, and every merge to `main` deploys the live site (after the one-time [Pages cutover](deployment.md#switch-the-pages-source-one-time-cutover)). This guide covers the everyday flow, previewing a pull request, and integration branches for larger changes that take several pull requests.

## Make a change

1. Create a feature branch from the latest `main`:

   ```sh
   git fetch origin
   git switch -c feature/<short-name> origin/main
   ```

2. Make the change and preview it with `npm run dev`.

3. Before every push, run the full validation, the same checks CI runs:

   ```sh
   npm run validate
   ```

   It does a clean `npm ci`, then lint, `astro check`, the unit, browser and accessibility tests, the built-site check, the theme consumer test and a production build.

4. Push the branch and open a pull request into `main`:

   ```sh
   git push -u origin HEAD
   gh pr create --base main
   ```

5. Wait for the **Validate** check to pass and resolve every review comment. Then squash-merge the pull request. The merge deploys the site; see [deployment](deployment.md).

## Preview a pull request

CI builds the site for every pull request, the same way as the deploy, and attaches it to the run as the `site-dist` artifact for 7 days. To see exactly what would ship:

1. Find the CI run for the pull request:

   ```sh
   gh run list --workflow ci.yml --branch <branch>
   ```

2. Download its artifact into `dist/` and serve it. You need `npm ci` to have run in your clone.

   ```sh
   rm -rf dist
   gh run download <run-id> --name site-dist --dir dist
   npm run preview
   ```

3. Open http://localhost:4321/.

You can also download `site-dist` from the run's **Summary** page on GitHub.

If tests fail in CI, the run also keeps a `playwright-results` artifact with the Playwright report and traces.

## Larger changes: integration branches

Use an integration branch when a change needs several pull requests that shouldn't reach the live site one at a time, such as a redesign. An integration branch is named `integration/<name>`. It runs the same CI as `main`, but never deploys.

### Create the branch

```sh
git fetch origin
git switch -c integration/<name> origin/main
git push -u origin integration/<name>
```

### Target it with pull requests

Create feature branches from the integration branch and open their pull requests into it:

```sh
git switch -c feature/<part> origin/integration/<name>
# make, validate and push the change
gh pr create --base integration/<name>
```

Each pull request runs **Validate** and attaches its own `site-dist` preview.

### Keep it up to date with main

When `main` moves on, bring its changes in with a pull request. Integration branches don't accept force pushes or, once the rulesets are active, direct pushes.

```sh
git switch -c sync/<name> origin/integration/<name>
git merge origin/main
# resolve any conflicts, then run npm run validate
git push -u origin HEAD
gh pr create --base integration/<name> --title "Sync integration/<name> with main"
```

### Merge it into main

When the whole change is ready, open a pull request from the integration branch into `main`:

```sh
gh pr create --base main --head integration/<name>
```

After it passes **Validate**, the review comments are resolved and it's squash-merged, the site deploys.

### Delete it

After the merge, delete the integration branch:

```sh
git push origin --delete integration/<name>
git branch -D integration/<name>
```

## Branch protection

Two repository rulesets protect the branches. Their definitions are in `.github/rulesets/`, and they take effect once the repository owner applies them.

| Branch | Rules |
| --- | --- |
| `main` | Changes only through pull requests; **Validate** must pass on an up-to-date branch; review threads resolved; squash merge only; no force pushes; can't be deleted |
| `integration/**` | The same pull request, **Validate**, review-thread and squash rules; no force pushes; can be deleted after merging |

How to apply or change the rulesets is described in [deployment](deployment.md#branch-rulesets).
