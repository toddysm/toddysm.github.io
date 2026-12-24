import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://toddysm.github.io',
  base: '/',
  // Tests build fixture content in isolation; see tests/unit/content.test.ts.
  ...(process.env.PORTFOLIO_CACHE_DIR ? { cacheDir: process.env.PORTFOLIO_CACHE_DIR } : {}),
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
