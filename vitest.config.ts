import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // Several files run full Astro builds in this project, which share generated files, so files run one at a time.
    fileParallelism: false,
  },
});
