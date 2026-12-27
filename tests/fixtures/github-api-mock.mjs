// A local stand-in for the GitHub REST API, so tests never call the real one.
import { createServer } from 'node:http';

/** Default scenarios: one healthy project, one without a release and rate-limited search, one failing. */
export const DEFAULT_SCENARIOS = {
  'toddysm/regshape': 'ok',
  'toddysm/custos': 'no-release-rate-limited-search',
  'toddysm/regtrellis': 'failing',
};

export const OK_DATA = {
  issues: 8,
  pulls: 3,
  contributors: 5,
  release: { name: 'v0.4.0', html_url: 'https://github.com/toddysm/regshape/releases/tag/v0.4.0', published_at: '2026-11-02T10:00:00Z' },
  commitDate: '2026-12-20T08:30:00Z',
};

/** A valid 1 × 1 PNG, served as RegShape's README logo. */
export const LOGO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const README = {
  // Badges and an image in a code sample come first; the logo is the first image inside the repository.
  ok: [
    '# RegShape',
    '![Issues](https://img.shields.io/github/issues-raw/toddysm/regshape)',
    '```markdown',
    '![sample](docs/sample.png)',
    '```',
    '<p align="center"><img src="./docs/media/regshape-logo.png" alt="RegShape" width="256"></p>',
  ].join('\n'),
  // The only image inside the repository is an SVG, which the build must not publish.
  'no-release-rate-limited-search': ['<img src="media/custos.svg" alt="Custos">', '# Custos'].join('\n'),
  // A logo path the repository doesn't have, so the image request fails.
  'missing-logo': '![logo](media/missing.png)',
};
const FILES = {
  'docs/media/regshape-logo.png': LOGO_PNG,
  'media/custos.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
};

/**
 * Starts the mock on 127.0.0.1. `requests` records every path and Authorization header.
 * Scenarios: ok, no-release-rate-limited-search, failing (HTTP 500), malformed (invalid JSON), and for
 * logos only, missing-logo (the README's logo file returns HTTP 404).
 * @param {{ scenarios?: Record<string, string>, port?: number }} [options]
 */
export async function startMockApi({ scenarios = DEFAULT_SCENARIOS, port = 0 } = {}) {
  const requests = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    requests.push({ path: `${url.pathname}${url.search}`, authorization: request.headers.authorization ?? null });
    const json = (status, body, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...headers });
      response.end(body === undefined ? '' : JSON.stringify(body));
    };
    let repo;
    if (url.pathname === '/search/issues') repo = url.searchParams.get('q')?.match(/repo:(\S+)/)?.[1];
    else repo = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\//)?.[1];
    const scenario = scenarios[repo] ?? 'failing';
    if (scenario === 'failing') return json(500, { message: 'Server Error' });
    if (scenario === 'malformed') {
      response.writeHead(200, { 'content-type': 'application/json' });
      return response.end('{not json');
    }
    if (url.pathname === '/search/issues') {
      if (scenario === 'no-release-rate-limited-search') {
        return json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' });
      }
      const isPull = url.searchParams.get('q').includes('is:pr');
      return json(200, { total_count: isPull ? OK_DATA.pulls : OK_DATA.issues, incomplete_results: false, items: [] });
    }
    if (url.pathname.endsWith('/contributors')) {
      const last = `<http://127.0.0.1/repositories/1/contributors?per_page=1&page=${OK_DATA.contributors}>; rel="last"`;
      return json(200, [{ login: 'toddysm' }], { link: `<http://127.0.0.1/x?page=2>; rel="next", ${last}` });
    }
    if (url.pathname.endsWith('/releases/latest')) {
      if (scenario === 'no-release-rate-limited-search') return json(404, { message: 'Not Found' });
      return json(200, OK_DATA.release);
    }
    if (url.pathname.endsWith('/commits')) return json(200, [{ commit: { committer: { date: OK_DATA.commitDate } } }]);
    if (url.pathname.endsWith('/readme')) {
      const text = README[scenario];
      if (text === undefined) return json(404, { message: 'Not Found' });
      return json(200, { path: 'README.md', encoding: 'base64', content: Buffer.from(text).toString('base64') });
    }
    const file = url.pathname.match(/^\/repos\/[^/]+\/[^/]+\/contents\/(.+)$/)?.[1];
    if (file !== undefined) {
      const bytes = FILES[decodeURIComponent(file)];
      if (!bytes) return json(404, { message: 'Not Found' });
      response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': bytes.length });
      return response.end(bytes);
    }
    return json(404, { message: 'Not Found' });
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
