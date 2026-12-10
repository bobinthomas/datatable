import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke tests (roadmap item 22). These cover the paths where a real
 * regression slipped past the unit suite — the bulk-adjust no-op only ever
 * showed up through the UI — so they run the built-as-served dev app in
 * Chromium rather than exercising components in jsdom.
 *
 * The suite gets its own port so it never disturbs a dev server already
 * running on 5173, and every test starts from an empty browser profile, so
 * IndexedDB and localStorage state cannot leak between tests.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /phone\.spec\.ts/,
    },
    {
      // The phone pass (roadmap item 30): iPhone metrics at the viewport and
      // touch level, on the default engine.
      name: 'phone',
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
      testMatch: /phone\.spec\.ts/,
    },
    // The iOS engine, when WebKit is installed: `npx playwright install webkit`
    // then `PHONE_WEBKIT=1 npx playwright test --project=phone-webkit`. Opt-in so
    // the everyday suite stays Chromium-only.
    ...(process.env.PHONE_WEBKIT
      ? [
          {
            name: 'phone-webkit',
            use: { ...devices['iPhone 13'], browserName: 'webkit' as const },
            testMatch: /phone\.spec\.ts/,
          },
        ]
      : []),
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
