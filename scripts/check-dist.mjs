// Fails when the built site ships more client JavaScript than the theme's pre-paint script and toggle.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const MAX_INLINE_SCRIPT_BYTES = 2048;
const FRAMEWORK_MARKERS = ['astro-island', 'react-dom', 'preact', 'svelte', 'vue', 'solid-js'];

const dist = resolve(import.meta.dirname, '..', 'dist');
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
};
walk(dist);

const failures = [];
const scripts = files.filter((file) => /\.(?:m?js|cjs)$/.test(file));
if (scripts.length > 0) {
  failures.push(`Unexpected JavaScript files: ${scripts.map((file) => relative(dist, file)).join(', ')}`);
}

for (const file of files.filter((path) => path.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  const name = relative(dist, file);
  for (const marker of FRAMEWORK_MARKERS) {
    if (html.includes(marker)) failures.push(`${name}: contains UI framework marker "${marker}"`);
  }
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  for (const [, attributes] of inline) {
    if (/\bsrc=/.test(attributes)) failures.push(`${name}: loads an external script`);
  }
  const bytes = inline.reduce((total, [, , body]) => total + Buffer.byteLength(body), 0);
  if (inline.length > 1) failures.push(`${name}: has ${inline.length} scripts; only the theme script is allowed`);
  if (bytes > MAX_INLINE_SCRIPT_BYTES) {
    failures.push(`${name}: inline script is ${bytes} bytes (limit ${MAX_INLINE_SCRIPT_BYTES})`);
  }
}

if (failures.length > 0) {
  console.error(`check-dist failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`check-dist passed: ${files.length} files, no client JavaScript beyond the theme script.`);
