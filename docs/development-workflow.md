# Branches, validation and pull request previews

Every change reaches `main` through a pull request that passes CI, and every merge to `main` deploys the live site (after the one-time [Pages cutover](deployment.md#switch-the-pages-source-one-time-cutover)). This guide covers the everyday flow, previewing a pull request, and integration branches for larger changes that take several pull requests.

The commands use Git and the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login`, and need push access to this repository.

## Make a change

1. Create a feature branch from the latest `main`:

   ```sh
   git fetch origin
   git switch -c feature/<short-name> origin/main
   ```

2. Make the change and preview it with `npm run dev`.

3. Stop the dev server (Ctrl+C), then run the full validation before every push:

   ```sh
   npm run validate
   ```

   It does a clean `npm ci`, then lint, `astro check`, the unit, browser and accessibility tests, the built-site check, the theme consumer test and a production build. These are the same checks as CI, except that CI also builds with the repository's analytics variables and checks that build.

4. Commit, push the branch and open a pull request into `main`:

   ```sh
   git add <files>
   git commit -m "<what changed>"
   git push -u origin HEAD
   gh pr create --base main
   ```

5. Wait for the **Validate** check to pass and resolve every review comment. Then squash-merge the pull request. The merge deploys the site; see [deployment](deployment.md).

## Preview a pull request

When all its checks pass, CI builds the site for the pull request the same way as the deploy, and attaches it to the run as the `site-dist` artifact for 7 days. If an earlier check fails, there's no preview. To see exactly what would ship:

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

If the browser tests fail in CI, the run keeps a `playwright-results` artifact instead, with Playwright's HTML report and a trace for each test that was retried.

## Larger changes: integration branches

Use an integration branch when a change needs several pull requests that shouldn't reach the live site one at a time, such as a redesign. An integration branch is named `integration/<name>`. It runs the same CI as `main`, but never deploys.

Once the rulesets are active, integration branches accept neither force pushes nor direct pushes. You create the branch with a push, and every later change goes through a pull request.

### Create the branch

```sh
git fetch origin
git switch -c integration/<name> origin/main
git push -u origin integration/<name>
```

### Target it with pull requests

Create feature branches from the integration branch and open their pull requests into it. You can squash-merge these.

```sh
git fetch origin
git switch -c feature/<part> origin/integration/<name>
# make, validate and push the change
gh pr create --base integration/<name>
```

Each pull request runs **Validate** and attaches its own `site-dist` preview.

### Keep it up to date with main

When `main` moves on, bring its changes in through a sync pull request from a temporary branch:

```sh
git fetch origin
git switch -c sync/<name> origin/integration/<name>
git merge origin/main
# resolve any conflicts, then run npm run validate
git push -u origin HEAD
gh pr create --base integration/<name> --title "Sync integration/<name> with main"
```

After **Validate** passes, merge it with a merge commit and delete the sync branch, locally and on GitHub:

```sh
gh pr merge <pr-number> --merge --delete-branch
```

Use a merge commit (**Create a merge commit** on GitHub), not squash. This needs the repository to allow merge commits; see [branch rulesets](deployment.md#branch-rulesets). The merge commit is what makes `main`'s commits part of the integration branch's history; without it, the final pull request into `main` can never be up to date. If a sync was squashed by mistake, the fix is another sync merged with a merge commit.

If the integration branch moves before the sync pull request merges, update the sync branch with `git merge origin/integration/<name>` (after `git fetch origin`) and push it.

Don't open the sync pull request with `main` itself as the head branch. Once the integration branch has its own commits, `main` can't be brought up to date with it.

### Merge it into main

1. If `main` has moved since the last sync, sync first, so the pull request into `main` is up to date. To check, run `git fetch origin`, then `git merge-base --is-ancestor origin/main origin/integration/<name>`. It exits with status 0 when no sync is needed.
2. Open the pull request:

   ```sh
   gh pr create --base main --head integration/<name>
   ```

3. After it passes **Validate** and the review comments are resolved, squash-merge it and delete the integration branch, locally and on GitHub. The site deploys.

   ```sh
   gh pr merge <pr-number> --squash --delete-branch
   ```

If `main` moves before the merge, sync again. Don't use GitHub's **Update branch** button on this pull request: it pushes directly to the integration branch, which accepts changes only through pull requests.

### Delete it

`gh pr merge --delete-branch` in the previous step already deletes the integration branch. If you merged on GitHub instead, delete it there (or with `git push origin --delete integration/<name>`), then delete your local copy, if you have one:

```sh
git switch main
git branch -D integration/<name>
```

## Branch protection

Two repository rulesets protect the branches. Their definitions are in `.github/rulesets/`, and they take effect once the repository owner applies them.

| Branch | Rules |
| --- | --- |
| `main` | Changes only through pull requests; **Validate** must pass on an up-to-date branch; review threads resolved; squash merge only; no force pushes; can't be deleted |
| `integration/**` | The same pull request, **Validate** and review-thread rules; merge commits (for syncs) or squash; no force pushes; can be deleted after merging |

How to apply or change the rulesets is described in [deployment](deployment.md#branch-rulesets).
