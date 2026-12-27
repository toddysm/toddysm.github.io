// Build-time project logos for the cards. A project's logo is the first image in its README whose
// path is inside the repository (external images, such as badges, are skipped). It is downloaded
// through the GitHub API, checked to be a PNG, JPEG, WebP or GIF of at most 1 MB, and re-encoded as a
// small WebP that the site serves itself. Like the status, a missing or failed logo never fails the build.
import { posix } from 'node:path';
import sharp from 'sharp';
import { mayReceiveToken } from './github-status';

export const MAX_LOGO_BYTES = 1024 * 1024;
/** Rendered box is 64 px; 128 px keeps logos sharp on high-density screens. */
export const LOGO_PIXELS = 128;

export type LogoFormat = 'png' | 'jpeg' | 'webp' | 'gif';
export type LogoResult = { ok: true; webp: Uint8Array; source: string } | { ok: false; reason: string };

export interface LogoOptions {
  fetch?: typeof globalThis.fetch;
  apiUrl?: string;
  token?: string;
  timeoutMs?: number;
  log?: (message: string) => void;
}

class LogoError extends Error {}

const isTimeout = (error: unknown) => error instanceof Error && error.name === 'TimeoutError';

/** Reads a body of at most MAX_LOGO_BYTES, stopping as soon as it's larger, with or without a length header. */
async function readLimited(response: Response, source: string): Promise<Uint8Array> {
  const tooLarge = () => new LogoError(`${source} is larger than 1 MB`);
  if (Number(response.headers.get('content-length')) > MAX_LOGO_BYTES) {
    await response.body?.cancel();
    throw tooLarge();
  }
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_LOGO_BYTES) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const DEFAULT_API = 'https://api.github.com';
const NO_RETRY = new Set([403, 429]);

/**
 * Removes code and comments, so that sample or commented-out images aren't mistaken for the logo:
 * fenced blocks (also indented, with longer closing fences, or unclosed to the end), then inline code
 * spans, then HTML comments (an unclosed one hides the rest, as on GitHub).
 */
function stripCode(markdown: string): string {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of markdown.split('\n')) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && /^\s*[`~]+\s*$/.test(line)) fence = undefined;
      lines.push('');
    } else if (marker) {
      fence = marker;
      lines.push('');
    } else {
      lines.push(line);
    }
  }
  return lines
    .join('\n')
    .replace(/(`+)[^`\n]+?\1/g, '')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '');
}

/**
 * Finds the README's logo: the first Markdown or HTML image whose source is a path inside the
 * repository, resolved against the README's folder. External images and paths that leave the
 * repository, can't be decoded or contain control characters are skipped. Returns the
 * repository-relative path, or undefined when there is no such image.
 */
export function findReadmeLogo(markdown: string, readmePath = 'README.md'): string | undefined {
  const text = stripCode(markdown);
  const sources: { index: number; src: string }[] = [];
  // ![alt](path), ![alt](path "title") and ![alt](<path with spaces>)
  for (const match of text.matchAll(/!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+["'][^)]*["'])?\s*\)/g)) {
    sources.push({ index: match.index, src: match[1] ?? match[2] });
  }
  for (const match of text.matchAll(/<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    sources.push({ index: match.index, src: match[1] ?? match[2] ?? match[3] });
  }
  sources.sort((a, b) => a.index - b.index);
  for (const { src } of sources) {
    const path = src.trim().split(/[?#]/)[0];
    // External images (any scheme, protocol-relative or data: URLs) are skipped, for example badges.
    if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      continue;
    }
    // Paths end up in build logs, so control characters (which could forge log lines) are refused.
    if ([...decoded].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) continue;
    const base = posix.dirname(readmePath);
    const joined = decoded.startsWith('/') ? decoded.slice(1) : posix.join(base, decoded);
    const normalized = posix.normalize(joined);
    if (normalized === '..' || normalized.startsWith('../') || posix.isAbsolute(normalized) || normalized === '.') continue;
    return normalized;
  }
  return undefined;
}

/** Identifies an accepted raster format from its first bytes; anything else (including SVG) is rejected. */
export function sniffImage(bytes: Uint8Array): LogoFormat | undefined {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (starts(0xff, 0xd8, 0xff)) return 'jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp';
  return undefined;
}

/** Fetches and re-encodes one project's logo. `null` means the README has no usable logo. */
export async function fetchProjectLogo(repo: string, options: LogoOptions = {}): Promise<LogoResult | null> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const apiUrl = (options.apiUrl ?? DEFAULT_API).replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? 10_000;
  const log = options.log ?? (() => {});
  const headers: Record<string, string> = { 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'toddysm-portfolio-build' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  // At most one retry, and never after a 403 or 429 response, as for the status.
  async function request(path: string, accept: string): Promise<Response> {
    let lastError = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await doFetch(`${apiUrl}${path}`, { headers: { ...headers, Accept: accept }, signal: AbortSignal.timeout(timeoutMs) });
        if (NO_RETRY.has(response.status)) {
          const limited = response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after');
          throw new LogoError(`HTTP ${response.status}${limited ? ' (rate limited)' : ''}`);
        }
        if (response.status >= 500) {
          lastError = `HTTP ${response.status}`;
          continue;
        }
        if (response.status !== 200) throw new LogoError(`HTTP ${response.status}`);
        return response;
      } catch (error) {
        if (error instanceof LogoError) throw error;
        lastError = error instanceof Error && error.name === 'TimeoutError' ? 'request timed out' : 'network error';
      }
    }
    throw new LogoError(lastError);
  }

  try {
    const readme = (await (await request(`/repos/${repo}/readme`, 'application/vnd.github+json')).json().catch((error: unknown) => {
      throw isTimeout(error) ? error : new LogoError('malformed README response');
    })) as { path?: unknown; content?: unknown; encoding?: unknown } | null;
    if (typeof readme?.path !== 'string' || typeof readme.content !== 'string' || readme.encoding !== 'base64') {
      throw new LogoError('unexpected README response');
    }
    const source = findReadmeLogo(Buffer.from(readme.content, 'base64').toString('utf8'), readme.path);
    if (!source) {
      log(`[logo] ${repo}: no logo, because the README has no image with a path inside the repository`);
      return null;
    }
    const encodedPath = source.split('/').map(encodeURIComponent).join('/');
    const response = await request(`/repos/${repo}/contents/${encodedPath}`, 'application/vnd.github.raw');
    const bytes = await readLimited(response, source);
    if (!sniffImage(bytes)) throw new LogoError(`${source} isn't a PNG, JPEG, WebP or GIF image`);
    let webp: Uint8Array;
    try {
      webp = await sharp(bytes, { animated: false, limitInputPixels: 50_000_000 })
        .resize(LOGO_PIXELS, LOGO_PIXELS, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer();
    } catch {
      throw new LogoError(`${source} couldn't be decoded`);
    }
    return { ok: true, webp, source };
  } catch (error) {
    const reason = error instanceof LogoError ? error.message : isTimeout(error) ? 'request timed out' : 'unexpected error';
    log(`[logo] ${repo} unavailable: ${reason}`);
    return { ok: false, reason };
  }
}

export interface ProjectLogo {
  /** Site path of the re-encoded logo, for example `/project-logos/regshape.webp`. */
  href: string;
  file: string;
  webp: Uint8Array;
}

// The card page and the logo endpoint both need the logos; fetch them once per project list.
const cache = new Map<string, Promise<Map<string, ProjectLogo>>>();

/** Logos keyed by project entry ID, read from the build environment like the status. */
export function fetchAllLogos(projects: { id: string; repo: string }[]): Promise<Map<string, ProjectLogo>> {
  const key = projects.map((project) => `${project.id}=${project.repo}`).join('\n');
  let pending = cache.get(key);
  if (!pending) {
    const apiUrl = process.env.PORTFOLIO_GITHUB_API || DEFAULT_API;
    const options: LogoOptions = {
      apiUrl,
      token: mayReceiveToken(apiUrl) ? process.env.GITHUB_TOKEN || undefined : undefined,
      log: (message) => console.warn(message),
    };
    pending = (async () => {
      const results = await Promise.all(projects.map((project) => fetchProjectLogo(project.repo, options)));
      const logos = new Map<string, ProjectLogo>();
      projects.forEach((project, index) => {
        const result = results[index];
        if (result?.ok) {
          const file = `${project.id}.webp`;
          logos.set(project.id, { href: `/project-logos/${file}`, file, webp: result.webp });
        }
      });
      return logos;
    })();
    cache.set(key, pending);
  }
  return pending;
}
