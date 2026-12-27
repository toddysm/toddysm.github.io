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

/** Bound for scanning one Markdown construct, so untrusted READMEs can't make parsing quadratic. */
const MAX_SCAN = 2000;

/** True when the character at `index` is backslash-escaped (preceded by an odd number of backslashes). */
function isEscaped(text: string, index: number): boolean {
  let count = 0;
  while (index - count - 1 >= 0 && text[index - count - 1] === '\\') count++;
  return count % 2 === 1;
}

/** Maximal backtick runs on one line, as [start, length]; an escaped backtick is literal and starts no run. */
function backtickRuns(text: string): [number, number][] {
  const runs: [number, number][] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '`') continue;
    let start = i;
    if (isEscaped(text, i)) start = ++i;
    while (text[i] === '`') i++;
    if (i > start) runs.push([start, i - start]);
    i--;
  }
  return runs;
}

/**
 * Removes inline code spans from one paragraph: an opening run closes at the next run of exactly the
 * same length, possibly on a later line. Linear in the paragraph's length.
 */
function stripCodeSpans(paragraph: string): string {
  const runs = backtickRuns(paragraph);
  const next = new Array<number>(runs.length).fill(-1);
  const seen = new Map<number, number>();
  for (let k = runs.length - 1; k >= 0; k--) {
    next[k] = seen.get(runs[k][1]) ?? -1;
    seen.set(runs[k][1], k);
  }
  let out = '';
  let position = 0;
  for (let k = 0; k < runs.length; k++) {
    const closing = next[k];
    if (closing === -1) continue;
    out += paragraph.slice(position, runs[k][0]);
    position = runs[closing][0] + runs[closing][1];
    k = closing;
  }
  return out + paragraph.slice(position);
}

/**
 * Removes code and comments, so that sample or commented-out images aren't mistaken for the logo. One
 * pass over the lines tracks, as GitHub renders them:
 * - fenced blocks (at any indentation, closed by an equal or longer fence, or unclosed to the end)
 * - indented code blocks (4 spaces or a tab after a blank line), except inside HTML blocks such as an
 *   indented `<img>` within `<p align="center">`
 * - HTML comments, which can span lines; fence markers inside a comment, and comment markers inside
 *   code, have no effect (an unclosed comment hides the rest)
 * Inline code spans are then removed paragraph by paragraph.
 */
function stripCode(markdown: string): string {
  const lines: string[] = [];
  let fence: string | undefined;
  let previousBlank = true;
  let inHtml = false;
  let inIndented = false;
  let inComment = false;
  for (const raw of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    if (fence) {
      const marker = raw.match(/^\s*(`{3,}|~{3,})\s*$/)?.[1];
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      lines.push('');
      continue;
    }
    if (!inComment) {
      const opening = inHtml ? undefined : raw.match(/^\s*(`{3,}|~{3,})/)?.[1];
      if (opening) {
        fence = opening;
        inIndented = false;
        previousBlank = false;
        lines.push('');
        continue;
      }
      if (raw.trim() !== '' && !inHtml && /^( {4}|\t)/.test(raw) && (previousBlank || inIndented)) {
        inIndented = true;
        previousBlank = false;
        lines.push('');
        continue;
      }
    }
    // Remove comments, skipping code spans on the same line so a `<!--` inside code doesn't open one.
    let line = '';
    let i = 0;
    let open = -1;
    let tick = raw.indexOf('`');
    while (i < raw.length) {
      if (inComment) {
        const close = raw.indexOf('-->', i);
        if (close === -1) break;
        inComment = false;
        i = close + 3;
        continue;
      }
      if (open < i) open = raw.indexOf('<!--', i);
      if (open === -1) {
        line += raw.slice(i);
        break;
      }
      if (tick !== -1 && tick < i) tick = raw.indexOf('`', i);
      if (tick !== -1 && tick < open) {
        // Skip a same-line code span (bounded), so its content can't open a comment.
        let length = 0;
        while (raw[tick + length] === '`') length++;
        const run = '`'.repeat(length);
        const segment = raw.slice(tick + length, tick + length + MAX_SCAN);
        let close = segment.indexOf(run);
        while (close !== -1 && (segment[close + length] === '`' || segment[close - 1] === '`')) close = segment.indexOf(run, close + 1);
        const end = close === -1 ? tick + length : tick + length + close + length;
        line += raw.slice(i, end);
        i = end;
        continue;
      }
      line += raw.slice(i, open);
      inComment = true;
      i = open + 4;
    }
    // A line that only held comment text doesn't end an HTML block or start indented code.
    if (raw.trim() !== '' && line.trim() === '') {
      lines.push(line);
      continue;
    }
    const blank = line.trim() === '';
    if (!blank) inIndented = false;
    if (blank && !inComment) inHtml = false;
    else if (!blank && !inHtml && /^ {0,3}</.test(line)) inHtml = true;
    previousBlank = blank && !inComment;
    lines.push(line);
  }
  return lines
    .join('\n')
    .split(/\n[ \t]*\n/)
    .map(stripCodeSpans)
    .join('\n\n');
}

/** Markdown images (`![alt](destination "title")`) with CommonMark destinations: `<...>`, balanced parentheses and backslash escapes. */
function markdownImages(text: string): { index: number; src: string }[] {
  const images: { index: number; src: string }[] = [];
  for (let start = text.indexOf('!['); start !== -1; start = text.indexOf('![', start + 2)) {
    if (isEscaped(text, start)) continue;
    let i = start + 2;
    // Alt text and destinations are bounded, so untrusted READMEs can't make parsing quadratic.
    const limit = Math.min(text.length, start + MAX_SCAN);
    for (let depth = 1; i < limit && depth > 0; i++) {
      if (text[i] === '\\') i++;
      else if (text[i] === '[') depth++;
      else if (text[i] === ']') depth--;
    }
    if (text[i] !== '(') continue;
    i++;
    while (text[i] === ' ' || text[i] === '\t' || text[i] === '\n') i++;
    let destination = '';
    if (text[i] === '<') {
      const segment = text.slice(i + 1, i + 1 + MAX_SCAN);
      const close = segment.indexOf('>');
      if (close === -1 || segment.slice(0, close).includes('\n')) continue;
      destination = segment.slice(0, close);
    } else {
      let depth = 0;
      const end = Math.min(text.length, i + MAX_SCAN);
      for (; i < end; i++) {
        const char = text[i];
        if (char === '\\' && i + 1 < text.length && /[!-/:-@[-`{-~]/.test(text[i + 1])) {
          destination += text[++i];
          continue;
        }
        if (/\s/.test(char)) break;
        if (char === '(') depth++;
        else if (char === ')') {
          if (depth === 0) break;
          depth--;
        }
        destination += char;
      }
      // An unclosed destination, or one longer than MAX_SCAN, isn't an image.
      if (depth !== 0 || i >= end) continue;
    }
    if (destination) images.push({ index: start, src: destination });
  }
  return images;
}

/**
 * Finds the README's logo: the first Markdown or HTML image whose source is a path inside the
 * repository, resolved against the README's folder. External images and paths that leave the
 * repository, can't be decoded or contain control characters are skipped. Returns the
 * repository-relative path, or undefined when there is no such image.
 */
export function findReadmeLogo(markdown: string, readmePath = 'README.md'): string | undefined {
  const text = stripCode(markdown);
  const sources = markdownImages(text);
  // Over-long values (quoted or not) don't match at all, rather than being cut short.
  for (const match of text.matchAll(/<img\b[^>]{0,2000}?\ssrc\s*=\s*(?:"([^"]{0,2000})"|'([^']{0,2000})'|([^\s"'<>]{1,2000})(?=[\s>]|$))/gi)) {
    if (!isEscaped(text, match.index)) sources.push({ index: match.index, src: match[1] ?? match[2] ?? match[3] });
  }
  sources.sort((a, b) => a.index - b.index);
  for (const { src } of sources) {
    // GitHub hides #gh-dark-mode-only images in light mode; the light variant (or fallback) follows.
    if (/#gh-dark-mode-only$/.test(src.trim())) continue;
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

  // At most one retry, and never after a 403 or 429 response, as for the status. The body is read
  // inside the retried operation, so a dropped connection or timeout while reading is retried too.
  async function request<T>(path: string, accept: string, read: (response: Response) => Promise<T>): Promise<T> {
    let lastError = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await doFetch(`${apiUrl}${path}`, { headers: { ...headers, Accept: accept }, signal: AbortSignal.timeout(timeoutMs) });
        if (NO_RETRY.has(response.status)) {
          await response.body?.cancel();
          const limited = response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after');
          throw new LogoError(`HTTP ${response.status}${limited ? ' (rate limited)' : ''}`);
        }
        if (response.status >= 500) {
          await response.body?.cancel();
          lastError = `HTTP ${response.status}`;
          continue;
        }
        if (response.status !== 200) {
          await response.body?.cancel();
          throw new LogoError(`HTTP ${response.status}`);
        }
        return await read(response);
      } catch (error) {
        if (error instanceof LogoError) throw error;
        lastError = isTimeout(error) ? 'request timed out' : 'network error';
      }
    }
    throw new LogoError(lastError);
  }

  try {
    const readme = (await request(`/repos/${repo}/readme`, 'application/vnd.github+json', async (response) => {
      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch {
        throw new LogoError('malformed README response');
      }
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
    const bytes = await request(`/repos/${repo}/contents/${encodedPath}`, 'application/vnd.github.raw', (response) => readLimited(response, source));
    if (!sniffImage(bytes)) throw new LogoError(`${source} isn't a PNG, JPEG, WebP or GIF image`);
    let webp: Uint8Array;
    try {
      webp = await sharp(bytes, { animated: false, limitInputPixels: 50_000_000 })
        // rotate() without arguments applies the EXIF orientation, which re-encoding would drop.
        .rotate()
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
