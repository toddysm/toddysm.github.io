import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { fetchProjectLogo, findReadmeLogo, LOGO_PIXELS, MAX_LOGO_BYTES, sniffImage } from '../../src/lib/project-logos';
import { LOGO_PNG, startMockApi } from '../fixtures/github-api-mock.mjs';

describe('findReadmeLogo', () => {
  it('skips badges and external images and resolves the first in-repository image', () => {
    const readme = [
      '![Issues](https://img.shields.io/github/issues-raw/toddysm/regshape)',
      '[![Build](https://github.com/toddysm/regshape/actions/workflows/ci.yml/badge.svg)](https://github.com/x)',
      '<img src="//cdn.example.com/a.png"> ![data](data:image/png;base64,AAAA)',
      '<p align="center"><img src="./docs/media/regshape-logo.png" alt="RegShape" width="256"></p>',
      '![second](docs/other.png)',
    ].join('\n');
    expect(findReadmeLogo(readme)).toBe('docs/media/regshape-logo.png');
  });

  it('handles Markdown images, titles, root-relative paths, encoding and query strings', () => {
    expect(findReadmeLogo('![Custos](media/custos-icon.png "Custos")')).toBe('media/custos-icon.png');
    expect(findReadmeLogo('![x](<media/my logo.png>)')).toBe('media/my logo.png');
    expect(findReadmeLogo('![x](/media/logo%20v2.png?raw=true#top)')).toBe('media/logo v2.png');
    expect(findReadmeLogo("<IMG alt='x' SRC='assets/logo.gif'>")).toBe('assets/logo.gif');
    expect(findReadmeLogo('![x](../assets/logo.png)', 'docs/README.md')).toBe('assets/logo.png');
  });

  it('ignores code samples and comments', () => {
    expect(findReadmeLogo('```md\n![sample](sample.png)\n```\n<!-- <img src="old.png"> -->\n![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('Use `![logo](docs/sample.png)` in Markdown.\n![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('- Example:\n  ```md\n  ![s](s.png)\n  ```\n![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('````md\n```\n![s](s.png)\n````\n![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('```html\n<!-- sample\n```\n![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('![logo](logo.png)\n```\n![s](s.png)')).toBe('logo.png');
    expect(findReadmeLogo('```\n![s](s.png)\n![t](t.png)')).toBeUndefined();
    expect(findReadmeLogo('Example:\n\n    ![sample](sample.png)\n\n![Logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('  ```\n  ![sample](sample.png)\n  ```\n![Logo](logo.png)')).toBe('logo.png');
    // An indented <img> inside an HTML block is not code.
    expect(findReadmeLogo('<p align="center">\n\n    <img src="media/logo.png">\n</p>')).toBeUndefined();
    expect(findReadmeLogo('<p align="center">\n    <img src="media/logo.png">\n</p>')).toBe('media/logo.png');
  });

  it('prefers the light-mode variant', () => {
    expect(findReadmeLogo('![dark](docs/logo-dark.png#gh-dark-mode-only)\n![light](docs/logo-light.png#gh-light-mode-only)')).toBe('docs/logo-light.png');
  });

  // The unbounded parser needed minutes for this input; the limit is generous so a busy runner doesn't flake.
  it('stays fast on crafted input', { timeout: 15_000 }, () => {
    const started = performance.now();
    const increasingRuns = Array.from({ length: 1400 }, (_, n) => '`'.repeat(n + 1) + 'a').join('') + '<!--';
    for (const crafted of ['!['.repeat(100_000), '<img '.repeat(100_000), 'x' + '`'.repeat(100_000), '![](<'.repeat(100_000), increasingRuns, '`a'.repeat(200_000), '<!---->'.repeat(150_000) + '`']) {
      expect(findReadmeLogo(crafted)).toBeUndefined();
    }
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(findReadmeLogo(`![x](${'a'.repeat(3000)}.png)\n![logo](logo.png)`)).toBe('logo.png');
    expect(findReadmeLogo(`<img src="https://x.test/b?l=${'A'.repeat(3000)}">\n![logo](logo.png)`)).toBe('logo.png');
    expect(findReadmeLogo(`<img src=${'a'.repeat(3000)}.png>\n![logo](logo.png)`)).toBe('logo.png');
    expect(findReadmeLogo('<img src=media/logo.png alt="x">')).toBe('media/logo.png');
  });

  it('parses Markdown destinations with parentheses and escapes', () => {
    expect(findReadmeLogo('![Logo](media/logo(1).png)')).toBe('media/logo(1).png');
    expect(findReadmeLogo('![Logo](media/logo\\(2\\).png "Logo")')).toBe('media/logo(2).png');
    expect(findReadmeLogo('[![Logo](docs/logo.png)](https://example.com)')).toBe('docs/logo.png');
    expect(findReadmeLogo('![a [nested] alt](nested.png)')).toBe('nested.png');
  });

  it('handles comments, multi-line code spans and escapes the way GitHub renders them', () => {
    // A comment with a blank line and an unmatched fence opener doesn't hide the rest.
    expect(findReadmeLogo('<!-- draft\n\n```\n-->\n![logo](logo.png)')).toBe('logo.png');
    // A `<!--` inside inline code doesn't open a comment.
    expect(findReadmeLogo('Write `<!--` to start a comment.\n![logo](logo.png)')).toBe('logo.png');
    // A code span that crosses lines, and one closed only by an equal-length run.
    expect(findReadmeLogo('Use `![sample](\nsample.png)` here.\n\n![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('``![a](a.png) ` ![b](b.png)`` ![logo](logo.png)')).toBe('logo.png');
    // An escaped opener is text; an escaped backslash before it isn't an escape.
    expect(findReadmeLogo('\\![sample](sample.png) ![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('\\\\![logo](logo.png)')).toBe('logo.png');
    expect(findReadmeLogo('\\<img src="sample.png"> <img src="logo.png">')).toBe('logo.png');
    // A comment line inside an HTML block doesn't end it.
    expect(findReadmeLogo('<p align="center">\n    <!-- Logo -->\n    <img src="media/logo.png" width="200">\n</p>')).toBe('media/logo.png');
    // Windows line endings keep paragraphs apart.
    expect(findReadmeLogo('# Tool `\r\n\r\n![logo](logo.png)\r\n\r\nRun `x`\r\n')).toBe('logo.png');
  });

  it('skips paths that leave the repository, cannot be decoded or contain control characters', () => {
    expect(findReadmeLogo('![x](../banner.png)\n![%E0%A4%A](bad%E0%A4%A.png)\n![x](logo%0A::error::x.png)\n![logo](docs/logo.png)')).toBe('docs/logo.png');
    expect(findReadmeLogo('![x](..logo.png)')).toBe('..logo.png');
    expect(findReadmeLogo('![x](../outside.png)')).toBeUndefined();
    expect(findReadmeLogo('No images, only [a link](docs/README.md).')).toBeUndefined();
  });
});

describe('sniffImage', () => {
  it('accepts PNG, JPEG, GIF and WebP by their first bytes and rejects everything else', () => {
    expect(sniffImage(LOGO_PNG)).toBe('png');
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBe('gif');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp');
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeUndefined();
    expect(sniffImage(new TextEncoder().encode('<?xml version="1.0"?><svg/>'))).toBeUndefined();
  });
});

describe('fetchProjectLogo', () => {
  const readme = (text: string) =>
    new Response(JSON.stringify({ path: 'README.md', encoding: 'base64', content: Buffer.from(text).toString('base64') }), { status: 200 });
  const fakeFetch = (routes: Record<string, () => Response>) => {
    const seen: { url: string; accept: string | null; auth: string | null }[] = [];
    const fetch = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      seen.push({ url, accept: headers.get('accept'), auth: headers.get('authorization') });
      const route = Object.entries(routes).find(([suffix]) => url.endsWith(suffix));
      return route ? route[1]() : new Response('{}', { status: 404 });
    }) as typeof globalThis.fetch;
    return { fetch, seen };
  };

  it('downloads the logo through the contents API and re-encodes it as a small WebP', async () => {
    const big = await sharp({ create: { width: 512, height: 256, channels: 4, background: '#336699' } }).png().toBuffer();
    const { fetch, seen } = fakeFetch({
      '/repos/o/r/readme': () => readme('<img src="docs/media/my logo.png">'),
      '/repos/o/r/contents/docs/media/my%20logo.png': () => new Response(big, { status: 200 }),
    });
    const result = await fetchProjectLogo('o/r', { fetch, apiUrl: 'https://api.github.com', token: 't0ken' });
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(sniffImage(result.webp)).toBe('webp');
    // A 512 × 256 image, tagged to display rotated by 90°, comes out upright: 64 × 128 after scaling.
    const tagged = await sharp(big).withMetadata({ orientation: 6 }).png().toBuffer();
    const rotated = await fetchProjectLogo('o/r', {
      fetch: fakeFetch({ '/repos/o/r/readme': () => readme('![l](l.png)'), '/repos/o/r/contents/l.png': () => new Response(tagged, { status: 200 }) }).fetch,
    });
    if (!rotated?.ok) throw new Error('expected a logo');
    const turned = await sharp(rotated.webp).metadata();
    expect([turned.width, turned.height]).toEqual([LOGO_PIXELS / 2, LOGO_PIXELS]);
    const { width, height } = await sharp(result.webp).metadata();
    expect([width, height]).toEqual([LOGO_PIXELS, LOGO_PIXELS / 2]);
    expect(seen[1].accept).toBe('application/vnd.github.raw');
    expect(seen.every((request) => request.auth === 'Bearer t0ken' && request.url.startsWith('https://api.github.com/'))).toBe(true);
  });

  it('returns null and says so when the README has no logo', async () => {
    const messages: string[] = [];
    const { fetch, seen } = fakeFetch({ '/repos/o/r/readme': () => readme('![badge](https://img.shields.io/x)') });
    expect(await fetchProjectLogo('o/r', { fetch, log: (message) => messages.push(message) })).toBeNull();
    expect(seen).toHaveLength(1);
    expect(messages).toEqual(['[logo] o/r: no logo, because the README has no image with a path inside the repository']);
  });

  it('stops reading a body without a length header once it passes 1 MB', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(256 * 1024).fill(0x89));
        if (pulled > 20) controller.close();
      },
    });
    const { fetch } = fakeFetch({ '/repos/o/r/readme': () => readme('![l](logo.png)'), '/repos/o/r/contents/logo.png': () => new Response(body, { status: 200 }) });
    expect(await fetchProjectLogo('o/r', { fetch })).toEqual({ ok: false, reason: 'logo.png is larger than 1 MB' });
    expect(pulled).toBeLessThan(10);
  });

  it('logs a failing image request against the local API mock', async () => {
    const mock = await startMockApi({ scenarios: { 'o/r': 'missing-logo' } });
    const messages: string[] = [];
    try {
      expect(await fetchProjectLogo('o/r', { apiUrl: mock.url, log: (message) => messages.push(message) })).toEqual({ ok: false, reason: 'HTTP 404' });
    } finally {
      await mock.close();
    }
    expect(messages).toEqual(['[logo] o/r unavailable: HTTP 404']);
    expect(mock.requests.map((request) => request.path)).toEqual(['/repos/o/r/readme', '/repos/o/r/contents/media/missing.png']);
  });

  it.each([
    ['an SVG', () => new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', { status: 200 }), "logo.png isn't a PNG, JPEG, WebP or GIF image"],
    ['a file over 1 MB', () => new Response(new Uint8Array(MAX_LOGO_BYTES + 1).fill(0x89), { status: 200 }), 'logo.png is larger than 1 MB'],
    ['a missing file', () => new Response('{}', { status: 404 }), 'HTTP 404'],
    ['an undecodable PNG', () => new Response(LOGO_PNG.subarray(0, 20), { status: 200 }), "logo.png couldn't be decoded"],
  ])('logs and skips %s', async (_name, image, reason) => {
    const messages: string[] = [];
    const { fetch } = fakeFetch({ '/repos/o/r/readme': () => readme('![l](logo.png)'), '/repos/o/r/contents/logo.png': image });
    expect(await fetchProjectLogo('o/r', { fetch, log: (message) => messages.push(message) })).toEqual({ ok: false, reason });
    expect(messages).toEqual([`[logo] o/r unavailable: ${reason}`]);
  });

  it('retries when the connection drops while reading the image, but not after malformed JSON', async () => {
    let imageCalls = 0;
    const { fetch } = fakeFetch({
      '/repos/o/r/readme': () => readme('![l](logo.png)'),
      '/repos/o/r/contents/logo.png': () =>
        ++imageCalls === 1
          ? new Response(new ReadableStream({ start: (controller) => controller.error(new TypeError('terminated')) }), { status: 200 })
          : new Response(LOGO_PNG, { status: 200 }),
    });
    expect((await fetchProjectLogo('o/r', { fetch }))?.ok).toBe(true);
    expect(imageCalls).toBe(2);
    let readmeCalls = 0;
    const malformed = fakeFetch({ '/repos/o/r/readme': () => (readmeCalls++, new Response('{not json', { status: 200 })) });
    expect(await fetchProjectLogo('o/r', { fetch: malformed.fetch })).toEqual({ ok: false, reason: 'malformed README response' });
    expect(readmeCalls).toBe(1);
  });

  it('does not retry after a rate-limit response', async () => {
    let calls = 0;
    const fetch = (async () => {
      calls++;
      return new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    }) as unknown as typeof globalThis.fetch;
    expect(await fetchProjectLogo('o/r', { fetch })).toEqual({ ok: false, reason: 'HTTP 403 (rate limited)' });
    expect(calls).toBe(1);
  });
});
