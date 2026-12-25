import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    'dist/',
    'dist-e2e-analytics/',
    '.astro/',
    'packages/site-theme/dist/',
    'test-results/',
    'playwright-report/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      // Storage and file reads are allowed to fail silently where a fallback follows.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // Scripts inside .astro components run in the browser.
    files: ['**/*.astro/*.js', '**/*.astro/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    // gtag.js processes only Arguments objects, so the consent script's gtag() must push `arguments`.
    // The exception lives here because comments in inline scripts ship in the HTML.
    files: ['src/components/ConsentBanner.astro/*.js', 'src/components/ConsentBanner.astro/*.ts'],
    rules: { 'prefer-rest-params': 'off' },
  },
]);
