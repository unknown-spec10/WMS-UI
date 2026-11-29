import { defineConfig, devices, type ReporterDescription } from '@playwright/test';
import { loadEnv } from 'vite';

// The harness may provide these in the real environment or an uncommitted
// .env file. Vite's loader merges both, with process.env taking precedence.
const env = loadEnv('test', process.cwd(), '');

// Always non-interactive. The external harness starts both servers itself, so
// there is deliberately no `webServer` block here.
const reporters: ReporterDescription[] = [
  ['list'],
  ['json', { outputFile: env.PLAYWRIGHT_JSON_OUTPUT_FILE || './tmp_eval/report.json' }],
];

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: reporters,
  use: {
    baseURL: env.UI_BASE_URL || env.BASE_URL || 'http://127.0.0.1:3000',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
