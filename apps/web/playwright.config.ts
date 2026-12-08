import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  use: {
    baseURL: 'http://localhost:3100',
    permissions: ['camera'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
  projects: [
    { name: 'mobile', testIgnore: /sw-update/, use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'desktop', testIgnore: /sw-update/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // Rewrites public/sw.js for a moment, so it runs alone after everything else.
    { name: 'sw-update', testMatch: /sw-update/, dependencies: ['mobile', 'desktop'], use: { ...devices['Pixel 7'], browserName: 'chromium' } },
  ],
  webServer: [
    // Care-network API on a throwaway database (see scripts/e2e-api.mjs); the web app proxies /api to it.
    { command: 'node scripts/e2e-api.mjs', url: 'http://127.0.0.1:8100/health', reuseExistingServer: false, timeout: 60_000 },
    // Serves the build from `npm run test:e2e` (scripts/e2e-build.mjs: folder .next-e2e, API on port 8100).
    { command: 'npx next start -p 3100', port: 3100, reuseExistingServer: true, timeout: 60_000, env: { NEXT_DIST_DIR: '.next-e2e', API_URL: 'http://127.0.0.1:8100' } },
  ],
});
