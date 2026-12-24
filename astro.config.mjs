import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { readAnalyticsConfig } from './src/lib/analytics-config.mjs';
import paths from './src/site-paths.json' with { type: 'json' };

// Fails the build early for a malformed GA4 ID or an ID without a privacy contact.
readAnalyticsConfig();

export default defineConfig({
  site: paths.origin,
  base: '/',
  // Tests build fixture content in isolation; see tests/unit/content.test.ts.
  ...(process.env.PORTFOLIO_CACHE_DIR ? { cacheDir: process.env.PORTFOLIO_CACHE_DIR } : {}),
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
