import { describe, expect, it, vi } from 'vitest';
import { fetchAllStatuses, fetchProjectStatus, mayReceiveToken, type ProjectStatus } from '../../src/lib/github-status';

type Route = (url: URL) => Response | Promise<Response>;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const ok: Route = (url) => {
  if (url.pathname === '/search/issues') {
    return json(200, { total_count: url.searchParams.get('q')!.includes('is:pr') ? 2 : 7, incomplete_results: false });
  }
  if (url.pathname.endsWith('/contributors')) {
    return json(200, [{}], { link: '<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=12>; rel="last"' });
  }
  if (url.pathname.endsWith('/releases/latest')) {
    return json(200, { tag_name: 'v1.2.0', name: '', html_url: 'https://github.com/o/r/releases/tag/v1.2.0', published_at: '2026-10-01T00:00:00Z' });
  }
  if (url.pathname.endsWith('/commits')) return json(200, [{ commit: { committer: { date: '2026-12-01T12:00:00Z' } } }]);
  return json(404, {});
};

function mockFetch(route: Route) {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (init?.signal?.aborted) throw init.signal.reason;
    return route(url);
  });
  return fetch as typeof fetch & typeof globalThis.fetch;
}

const values = (status: ProjectStatus) => Object.values(status) as { ok: boolean; reason?: string; value?: unknown }[];

describe('fetchProjectStatus', () => {
  it('reads every value on success', async () => {
    const fetch = mockFetch(ok);
    const status = await fetchProjectStatus('o/r', { fetch, apiUrl: 'https://api.test' });
    expect(status).toEqual({
      openIssues: { ok: true, value: 7 },
      openPullRequests: { ok: true, value: 2 },
      contributors: { ok: true, value: 12 },
      latestRelease: {
        ok: true,
        value: { name: 'v1.2.0', url: 'https://github.com/o/r/releases/tag/v1.2.0', publishedAt: '2026-10-01T00:00:00Z' },
      },
      lastCommit: { ok: true, value: '2026-12-01T12:00:00Z' },
    });
    const queries = fetch.mock.calls.map(([input]) => new URL(String(input)).searchParams.get('q')).filter(Boolean);
    expect(queries.sort()).toEqual(['repo:o/r is:issue is:open', 'repo:o/r is:pr is:open']);
  });

  it('reports a missing release as "no release yet", not as unavailable', async () => {
    const fetch = mockFetch((url) => (url.pathname.endsWith('/releases/latest') ? json(404, { message: 'Not Found' }) : ok(url)));
    const status = await fetchProjectStatus('o/r', { fetch });
    expect(status.latestRelease).toEqual({ ok: true, value: null });
  });

  it.each([
    { code: 429, signal: 'status 429', headers: {} as Record<string, string> },
    { code: 403, signal: 'x-ratelimit-remaining: 0', headers: { 'x-ratelimit-remaining': '0' } },
    { code: 403, signal: 'retry-after', headers: { 'retry-after': '60' } },
  ] as { code: number; signal: string; headers: Record<string, string> }[])('marks rate-limited values unavailable without retrying ($code, $signal)', async ({ code, headers }) => {
    const fetch = mockFetch(() => json(code, { message: 'rate limit' }, headers));
    const status = await fetchProjectStatus('o/r', { fetch });
    for (const value of values(status)) expect(value).toEqual({ ok: false, reason: `HTTP ${code} (rate limited)` });
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('reports a 403 without rate-limit signals as a plain 403, without retrying', async () => {
    const fetch = mockFetch(() => json(403, { message: 'Resource not accessible' }));
    const status = await fetchProjectStatus('o/r', { fetch });
    for (const value of values(status)) expect(value).toEqual({ ok: false, reason: 'HTTP 403' });
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('retries a network failure once, then marks the value unavailable', async () => {
    const fetch = mockFetch(() => {
      throw new TypeError('fetch failed');
    });
    const status = await fetchProjectStatus('o/r', { fetch });
    for (const value of values(status)) expect(value).toEqual({ ok: false, reason: 'network error' });
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it('recovers when the retry succeeds', async () => {
    let failed = false;
    const fetch = mockFetch((url) => {
      if (url.pathname.endsWith('/commits') && !failed) {
        failed = true;
        return json(502, {});
      }
      return ok(url);
    });
    const status = await fetchProjectStatus('o/r', { fetch });
    expect(status.lastCommit).toEqual({ ok: true, value: '2026-12-01T12:00:00Z' });
  });

  it('marks a timed-out request unavailable', async () => {
    const fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))),
    ) as unknown as typeof globalThis.fetch;
    const status = await fetchProjectStatus('o/r', { fetch, timeoutMs: 20 });
    for (const value of values(status)) expect(value).toEqual({ ok: false, reason: 'request timed out' });
  });

  it('keeps good values from a partial or malformed response', async () => {
    const fetch = mockFetch((url) => {
      if (url.pathname.endsWith('/contributors')) return json(200, { message: 'not a list' });
      if (url.pathname.endsWith('/commits')) return new Response('{not json', { status: 200 });
      if (url.searchParams.get('q')?.includes('is:pr')) return json(200, { incomplete_results: false });
      if (url.searchParams.get('q')?.includes('is:issue')) return json(200, { total_count: 4, incomplete_results: true });
      return ok(url);
    });
    const status = await fetchProjectStatus('o/r', { fetch });
    expect(status.contributors).toEqual({ ok: false, reason: 'unexpected response shape' });
    expect(status.lastCommit).toEqual({ ok: false, reason: 'malformed JSON response' });
    expect(status.openPullRequests).toEqual({ ok: false, reason: 'unexpected response shape' });
    expect(status.openIssues).toEqual({ ok: false, reason: 'incomplete search results' });
    expect(status.latestRelease.ok).toBe(true);
  });

  it('never turns an unavailable value into zero', async () => {
    const fetch = mockFetch(() => json(500, {}));
    const status = await fetchProjectStatus('o/r', { fetch });
    for (const value of values(status)) {
      expect(value.ok).toBe(false);
      expect(value).not.toHaveProperty('value');
    }
  });

  it.each([
    ['only rel="next"', '<https://api.github.com/x?per_page=1&page=2>; rel="next"'],
    ['a last page of 0', '<https://api.github.com/x?per_page=1&page=0>; rel="last"'],
  ])('marks contributors unavailable for a Link header with %s', async (_case, link) => {
    const fetch = mockFetch((url) => (url.pathname.endsWith('/contributors') ? json(200, [{}], { link }) : ok(url)));
    const status = await fetchProjectStatus('o/r', { fetch });
    expect(status.contributors).toEqual({ ok: false, reason: 'unexpected pagination' });
  });

  it('counts a single page of contributors and treats an empty repository as zero contributors', async () => {
    const single = await fetchProjectStatus('o/r', {
      fetch: mockFetch((url) => (url.pathname.endsWith('/contributors') ? json(200, [{}]) : ok(url))),
    });
    expect(single.contributors).toEqual({ ok: true, value: 1 });
    const empty = await fetchProjectStatus('o/r', {
      fetch: mockFetch((url) => (url.pathname.endsWith('/contributors') ? new Response(null, { status: 204 }) : ok(url))),
    });
    expect(empty.contributors).toEqual({ ok: true, value: 0 });
  });

  it('sends the token only when one is configured and never logs it', async () => {
    const withToken = mockFetch(ok);
    const log = vi.fn();
    await fetchProjectStatus('o/r', { fetch: withToken, token: 'secret-token', log });
    for (const [, init] of withToken.mock.calls) {
      expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
    }
    const failing = mockFetch(() => json(500, {}));
    await fetchProjectStatus('o/r', { fetch: failing, token: 'secret-token', log });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token');

    const withoutToken = mockFetch(ok);
    await fetchProjectStatus('o/r', { fetch: withoutToken });
    for (const [, init] of withoutToken.mock.calls) {
      expect(init!.headers).not.toHaveProperty('Authorization');
    }
  });
});

describe('mayReceiveToken', () => {
  it('allows the real API and loopback test servers only', () => {
    expect(mayReceiveToken('https://api.github.com')).toBe(true);
    expect(mayReceiveToken('https://api.github.com/')).toBe(true);
    expect(mayReceiveToken('http://127.0.0.1:4323')).toBe(true);
    expect(mayReceiveToken('http://localhost:4323')).toBe(true);
    expect(mayReceiveToken('https://example.com')).toBe(false);
    expect(mayReceiveToken('http://api.github.com')).toBe(false);
    expect(mayReceiveToken('http://10.0.0.5:8080')).toBe(false);
    expect(mayReceiveToken('api.github.com')).toBe(false);
  });
});

describe('fetchAllStatuses', () => {
  it('fetches once per repository list and reuses the result', async () => {
    const fetch = mockFetch(ok);
    vi.stubGlobal('fetch', fetch);
    try {
      const first = await fetchAllStatuses(['memo/one', 'memo/two']);
      const second = await fetchAllStatuses(['memo/one', 'memo/two']);
      expect(second).toBe(first);
      expect(fetch).toHaveBeenCalledTimes(10);
      expect(first.nothingFetched).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('degrades to unavailable, not a failed build, for a malformed API URL', async () => {
    vi.stubEnv('PORTFOLIO_GITHUB_API', 'not a url');
    try {
      const { nothingFetched } = await fetchAllStatuses(['malformed/api']);
      expect(nothingFetched).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('does not send the token to a host other than the real API or loopback', async () => {
    const fetch = mockFetch(ok);
    vi.stubGlobal('fetch', fetch);
    vi.stubEnv('PORTFOLIO_GITHUB_API', 'https://example.com');
    vi.stubEnv('GITHUB_TOKEN', 'secret-token');
    try {
      await fetchAllStatuses(['untrusted/host']);
      expect(fetch).toHaveBeenCalled();
      for (const [, init] of fetch.mock.calls) expect(init!.headers).not.toHaveProperty('Authorization');
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
