// Build-time GitHub status for project cards. Every value is either fetched or explicitly unavailable;
// a failed value never becomes 0 and never fails the build.

export type Value<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface Release {
  name: string;
  url: string;
  publishedAt: string;
}

export interface ProjectStatus {
  openIssues: Value<number>;
  openPullRequests: Value<number>;
  contributors: Value<number>;
  /** `null` means the project has no release yet. */
  latestRelease: Value<Release | null>;
  /** ISO date of the latest commit on the default branch. */
  lastCommit: Value<string>;
}

export interface StatusOptions {
  fetch?: typeof globalThis.fetch;
  apiUrl?: string;
  token?: string;
  timeoutMs?: number;
  log?: (message: string) => void;
}

interface Response_ {
  status: number;
  headers: Headers;
  body: unknown;
}

class StatusError extends Error {}

const DEFAULT_API = 'https://api.github.com';
const RATE_LIMITED = new Set([403, 429]);

const unavailable = (reason: string): Value<never> => ({ ok: false, reason });
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isIsoDate = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isHttpsUrl = (value: unknown): value is string => typeof value === 'string' && /^https:\/\//.test(value);

/** Fetches one project's status. Each value fails independently. */
export async function fetchProjectStatus(repo: string, options: StatusOptions = {}): Promise<ProjectStatus> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const apiUrl = (options.apiUrl ?? DEFAULT_API).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? 10_000;
  const log = options.log ?? (() => {});
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'toddysm-portfolio-build',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  // At most one retry, and never after a rate-limit response.
  async function request(path: string): Promise<Response_> {
    let lastError = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await doFetch(`${apiUrl}${path}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
        if (RATE_LIMITED.has(response.status)) throw new StatusError(`HTTP ${response.status} (rate limited)`);
        if (response.status >= 500) {
          lastError = `HTTP ${response.status}`;
          continue;
        }
        const text = await response.text();
        let body: unknown = null;
        if (text) {
          try {
            body = JSON.parse(text);
          } catch {
            throw new StatusError('malformed JSON response');
          }
        }
        return { status: response.status, headers: response.headers, body };
      } catch (error) {
        if (error instanceof StatusError) throw error;
        lastError = error instanceof Error && error.name === 'TimeoutError' ? 'request timed out' : 'network error';
      }
    }
    throw new StatusError(lastError);
  }

  async function value<T>(name: string, read: () => Promise<T>): Promise<Value<T>> {
    try {
      return { ok: true, value: await read() };
    } catch (error) {
      const reason = error instanceof StatusError ? error.message : 'unexpected error';
      log(`[status] ${repo} ${name} unavailable: ${reason}`);
      return unavailable(reason);
    }
  }

  const expectOk = (response: Response_) => {
    if (response.status !== 200) throw new StatusError(`HTTP ${response.status}`);
    return response.body;
  };

  async function searchCount(kind: 'issue' | 'pr'): Promise<number> {
    const query = encodeURIComponent(`repo:${repo} is:${kind} is:open`);
    const body = expectOk(await request(`/search/issues?q=${query}&per_page=1`)) as Record<string, unknown> | null;
    if (body?.incomplete_results === true) throw new StatusError('incomplete search results');
    if (!isCount(body?.total_count)) throw new StatusError('unexpected response shape');
    return body.total_count;
  }

  async function contributors(): Promise<number> {
    const response = await request(`/repos/${repo}/contributors?per_page=1&anon=false`);
    // GitHub answers 204 for a repository without commits.
    if (response.status === 204) return 0;
    const body = expectOk(response);
    if (!Array.isArray(body)) throw new StatusError('unexpected response shape');
    const last = response.headers.get('link')?.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
    return last ? Number(last[1]) : body.length;
  }

  async function latestRelease(): Promise<Release | null> {
    const response = await request(`/repos/${repo}/releases/latest`);
    if (response.status === 404) return null;
    const body = expectOk(response) as Record<string, unknown> | null;
    const name = body?.name || body?.tag_name;
    if (typeof name !== 'string' || !isHttpsUrl(body?.html_url) || !isIsoDate(body?.published_at)) {
      throw new StatusError('unexpected response shape');
    }
    return { name, url: body.html_url, publishedAt: body.published_at };
  }

  async function lastCommit(): Promise<string> {
    const body = expectOk(await request(`/repos/${repo}/commits?per_page=1`));
    const date = Array.isArray(body) ? (body[0] as { commit?: { committer?: { date?: unknown } } })?.commit?.committer?.date : undefined;
    if (!isIsoDate(date)) throw new StatusError('unexpected response shape');
    return date;
  }

  const [openIssues, openPullRequests, contributorCount, release, commit] = await Promise.all([
    value('openIssues', () => searchCount('issue')),
    value('openPullRequests', () => searchCount('pr')),
    value('contributors', contributors),
    value('latestRelease', latestRelease),
    value('lastCommit', lastCommit),
  ]);
  return { openIssues, openPullRequests, contributors: contributorCount, latestRelease: release, lastCommit: commit };
}

/** Status for every project, read from the build environment. GITHUB_TOKEN is optional. */
export async function fetchAllStatuses(repos: string[]): Promise<{ fetchedAt: Date; statuses: Map<string, ProjectStatus> }> {
  const options: StatusOptions = {
    apiUrl: process.env.PORTFOLIO_GITHUB_API || DEFAULT_API,
    token: process.env.GITHUB_TOKEN || undefined,
    log: (message) => console.warn(message),
  };
  const fetchedAt = new Date();
  const results = await Promise.all(repos.map((repo) => fetchProjectStatus(repo, options)));
  return { fetchedAt, statuses: new Map(repos.map((repo, index) => [repo, results[index]])) };
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const dateTimeFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

/** "Dec 24, 2026" in UTC. */
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
/** "Dec 24, 2026, 6:30 PM UTC". */
export const formatDateTime = (date: Date) => `${dateTimeFormat.format(date)} UTC`;
