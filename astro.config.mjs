import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://toddysm.github.io',
  base: '/',
  vite: {
    plugins: [tailwindcss()],
  },
});
