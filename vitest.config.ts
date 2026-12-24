import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // Several files run full Astro builds in this project, which share generated files, so files run one at a time.
    fileParallelism: false,
    // No live GitHub API calls from any test or the builds it spawns; tests that need status start a local mock.
    env: { PORTFOLIO_GITHUB_API: 'http://127.0.0.1:9', GITHUB_TOKEN: '' },
  },
});
