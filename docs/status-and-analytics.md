# How GitHub status and analytics work

The portfolio is a static site: everything on it is computed when it's built. This article explains where the GitHub status and the logo on each project card come from, what **Unavailable** means, and how optional Google Analytics and the consent banner work.

## GitHub status

When the site is built, it asks the GitHub REST API for five values per project:

| Value | Source |
| --- | --- |
| Open issues | Issue search: `repo:<repo> is:issue is:open` |
| Open pull requests | Issue search: `repo:<repo> is:pr is:open` |
| Contributors | The repository's contributors list |
| Latest release | The repository's latest release. A repository without releases shows **No release yet**. |
| Last commit | Date of the latest commit on the default branch |

Above the cards, **GitHub status updated** shows when the values were fetched, in UTC.

### What "Unavailable" means

Each value is fetched on its own. If a request fails, that value shows **Unavailable**; it never shows as 0, and the build still succeeds. Common reasons are rate limiting, a network error, a 10-second timeout or an unexpected response. Each request is tried at most twice, and never retried after an HTTP 403 or 429 response. The build log names each value that's unavailable and why, for example `[status] toddysm/regshape openIssues unavailable: HTTP 403 (rate limited)`.

If no value could be fetched at all, for example when building offline, the line above the cards changes to **GitHub status couldn't be fetched; last checked** with the time.

### How the status stays current

The status changes only when the site is rebuilt. The deploy workflow rebuilds on every push to `main` and once a day (scheduled for 06:23 UTC; GitHub may start scheduled runs later), so the status is normally no more than about a day old. If the time stops advancing, see [when the daily refresh stops](deployment.md#when-the-daily-refresh-stops).

During `npm run dev`, the dev server fetches the status on the first page load and reuses it while it runs.

### The optional token

Without a token, GitHub's API allows only a small number of requests per IP address, and its search API has its own, lower limit; see [GitHub's rate limits](https://docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api). Building several times in a short time locally may therefore show **Unavailable**.

To raise the limits, build with a token in `GITHUB_TOKEN`. All the data is public, so use a token that can only read public data, for example a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with **Public repositories** read-only access. Every package that runs during the build can read the environment, so don't use a token with wider access. Keep the token out of your shell history and limit it to the build: this command waits for you to paste the token (nothing is shown) and press Enter, then builds with it in a subshell:

```sh
( read -rs GITHUB_TOKEN && export GITHUB_TOKEN && npm run build )
```

Don't export it in your main shell. Other commands would see it too, and the GitHub CLI would use it instead of your own sign-in.

The build sends the token only to `https://api.github.com`, or to a loopback test server, never to any other host. In GitHub Actions, the workflows pass the workflow's own read-only token automatically.

## Project logos

A card can also show the project's logo, which the build reads from the project's README on its default branch, the same way it reads the status.

- **Which image:** the first image in the README, Markdown (`![…](…)`) or HTML (`<img src>`), whose path is inside the repository. Paths resolve against the README's folder; a path starting with `/` resolves against the repository root.
  - Skipped: external images such as badges, `#gh-dark-mode-only` variants (the light variant is used), paths that leave the repository, and images in code (fenced or indented code blocks and inline code) or HTML comments.
  - Only the first image with a path inside the repository is considered. If that file isn't usable, the card shows no logo; the build doesn't try a later image.
- **What's accepted:** PNG, JPEG, WebP or GIF up to 1 MB, recognized by the file's contents. SVG isn't accepted. An animated GIF or WebP keeps only its first frame.
- **How it's served:** the build re-encodes the image as a WebP of at most 128 × 128 px and publishes it at `/project-logos/<entry-id>.webp`. Visitors' browsers never contact GitHub for it. The card shows it in a 64 × 64 px box next to the project name. It's decorative (empty `alt`), because the name is right next to it.
- **When there's no logo:** the README and the image are requested through the GitHub API, with the same timeout, retry and token rules as the status. Whenever a card has no logo, the build log says why, and the build still succeeds. For example:
  - `[logo] toddysm/example: no logo, because the README has no image with a path inside the repository`
  - `[logo] toddysm/example unavailable: docs/media/logo.svg isn't a PNG, JPEG, WebP or GIF image`
  - `[logo] toddysm/example unavailable: HTTP 404` (the README, or the image at the path it names, isn't on the default branch)

Like the status, a logo changes only when the site is rebuilt. To add or change one, see [show the project's logo](add-a-project.md#show-the-projects-logo).

## Analytics and consent

Analytics is off unless the site is built with a Google Analytics 4 (GA4) measurement ID. Without one, the built pages contain no analytics or consent code at all, and `npm run check:dist` fails if any appears.

### Turning analytics on

Turning on analytics changes what the live site collects, so only the repository owner does it, after the checks below.

Two build settings control analytics. In GitHub, they're repository variables (**Settings** → **Secrets and variables** → **Actions** → **Variables**); the deploy workflow and the CI preview build both read them.

| Variable | Value |
| --- | --- |
| `PUBLIC_GA4_ID` | The measurement ID, in the form `G-XXXXXXXXXX` |
| `PUBLIC_PRIVACY_CONTACT` | An email address or `https://` URL for data-rights requests. It appears on the privacy page. |

The build fails if:

- `PUBLIC_GA4_ID` is malformed
- `PUBLIC_GA4_ID` is set without `PUBLIC_PRIVACY_CONTACT`
- `PUBLIC_PRIVACY_CONTACT` is set to something other than an email address or an `https://` URL, even when analytics is off

Before setting the variables:

1. Review the privacy page text (`src/pages/privacy.astro`) with analytics enabled. To preview it locally, run `PUBLIC_GA4_ID=G-TEST1234 PUBLIC_PRIVACY_CONTACT=you@example.com npm run dev`.
2. Apply the GA4 settings that the privacy page states. They're listed in the comment above `analyticsRetention` in `src/site.config.ts`:
   - **Property settings** → **Data retention**: event data and user data both set to the `analyticsRetention` value, with **Reset user data on new activity** on.
   - **Property settings** → **Data collection**: Google signals and ads personalization off.
   - **Account settings** → **Data sharing settings**: every option off.
   - **Account settings**: Google's data processing terms accepted.

If you change the retention in GA4, change `analyticsRetention` to match.

Set `PUBLIC_PRIVACY_CONTACT` before `PUBLIC_GA4_ID`; any build that runs in between with only the ID fails. The variables take effect at the next deployment; run the deploy workflow to apply them right away. See [deployment](deployment.md#what-triggers-a-deployment).

### Turning analytics off

Delete `PUBLIC_GA4_ID` first (that alone turns analytics off), then `PUBLIC_PRIVACY_CONTACT` if you no longer need it, and redeploy. The rebuilt site contains no analytics or consent code. Because the consent script is gone too, the site no longer deletes `_ga` cookies; visitors' existing cookies stay until they expire or are cleared.

### What visitors see

With analytics on, a banner above the header asks whether the site may use analytics cookies. Visitors can accept or reject.

- **Before a choice, or after Reject:** gtag.js isn't requested and no cookies are set. The site uses Google Consent Mode v2 in its basic form: every consent type starts as denied.
- **After Accept:** gtag.js loads, and only `analytics_storage` is granted. Advertising consent is never granted.
- **Changing the choice:** **Cookie settings**, in the footer and on the privacy page, reopens the banner. Withdrawing consent deletes the `_ga` cookies and reloads the page, so nothing more is sent.

The choice is stored in the browser's `localStorage` under `toddysm-analytics-consent`, together with the privacy policy version. A change in one tab applies to the site's other open tabs.

## Updating the privacy page

The privacy page is `src/pages/privacy.astro`. Its text adapts to whether analytics is on.

1. Edit the page and set `lastUpdated` near the top of the file to today's date (`YYYY-MM-DD`).
2. If the change is material, for example new data collected or a new purpose, increase `CONSENT_POLICY_VERSION` in `src/lib/consent.ts` by one. Visitors whose stored choice has an older version have their `_ga` cookies cleared and are asked again.
3. Validate and open a pull request as usual; see the [development workflow](development-workflow.md).
