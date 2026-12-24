import { defineConfig, devices } from '@playwright/test';

const port = 4322;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    { name: 'chromium', testIgnore: /analytics\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      // The analytics build (test GA4 ID and contact) served by scripts/e2e-server.mjs on port + 2.
      name: 'analytics',
      testMatch: /analytics\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${port + 2}` },
    },
  ],
  webServer: {
    // Always test fresh production builds, never a stale server; GitHub status comes from a local mock.
    command: `node scripts/e2e-server.mjs ${port}`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
