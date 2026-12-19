import { defineConfig } from '@playwright/test';

// Load .env (BASE_URL, LOGIN_USER, LOGIN_PASS, HEADLESS) if present.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file - rely on real environment variables
}

const headless = /^(1|true|y|yes)$/i.test(process.env.HEADLESS ?? '');

// On CI (Jenkins) also emit a JUnit XML so the build can show test results, and keep the HTML report.
const isCI = /^(1|true)$/i.test(process.env.CI ?? '') || !!process.env.JENKINS_HOME;
const reporters: NonNullable<Parameters<typeof defineConfig>[0]['reporter']> = isCI
  ? [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }]]
  : [['list'], ['html', { open: 'never' }]];

export default defineConfig({
  testDir: './tests',
  // Loan screens are stateful (shared grids, pending tabs) - run one test at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 10 * 60_000,
  expect: { timeout: 50_000 },
  reporter: reporters,
  use: {
    baseURL: process.env.BASE_URL ?? 'https://sit-f1-bondverse.akgroup.co.in/',
    headless,
    viewport: headless ? { width: 1920, height: 1080 } : null,
    ignoreHTTPSErrors: true,
    acceptDownloads: true,
    actionTimeout: 50_000,
    navigationTimeout: 120_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chrome',
      use: {
        browserName: 'chromium',
        channel: 'chrome',
        launchOptions: { args: headless ? [] : ['--start-maximized'] },
      },
    },
  ],
});
