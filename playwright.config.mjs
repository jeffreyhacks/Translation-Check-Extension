// Playwright end-to-end tests for the built extension. Run: npm run e2e   Report: npm run e2e:report
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.TC_PORT || 8792);

export default defineConfig({
  testDir: 'test/playwright',
  testMatch: '**/*.spec.mjs',
  timeout: 180_000,
  expect: { timeout: 10_000 },
  // each test starts its own Chromium with the extension; two at a time is safe on a laptop without a GPU
  workers: process.env.TC_WORKERS ? Number(process.env.TC_WORKERS) : 2,
  retries: 1, // a test that passes only on retry is shown as "flaky" in the report, not hidden
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'playwright-report/results.json' }],
    ['./test/playwright/summary-reporter.mjs', { outputFile: 'playwright-report/summary.md' }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node test/playwright/serve.mjs',
    url: `http://127.0.0.1:${PORT}/de.html`,
    reuseExistingServer: true,
    env: { TC_PORT: String(PORT) },
  },
});
