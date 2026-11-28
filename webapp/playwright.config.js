const { defineConfig, devices } = require('@playwright/test')

/**
 * Visual regression testing for the webapp's Storybook, mirroring packages/ui's setup
 * (packages/ui/playwright.config.ts) — same idea, same tool, applied to this Storybook instead.
 *
 * Tests run against a built, statically-served Storybook (not the dev server): faster and
 * deterministic per navigation, with no webpack-dev-middleware/HMR overhead in the way.
 * Baseline images live in __screenshots__/ next to each *.visual.spec.js and are committed to git.
 */
module.exports = defineConfig({
  testDir: './components',
  testMatch: '**/*.visual.spec.js',

  fullyParallel: true,
  // CI runners have limited CPU/memory; a single worker avoids resource contention between
  // parallel browser instances and the http-server, which caused networkidle timeouts.
  workers: process.env.CI ? 1 : undefined,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html']] : [['html']],

  use: {
    baseURL: 'http://localhost:6007',
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--disable-gpu'] },
      },
    },
    // The same tests in the dark theme. The stories follow the browser's colour scheme
    // (assets/css/theme-dark.css), so emulating it is all it takes; the baselines are the
    // project's own, in __screenshots__/chromium-dark/.
    {
      name: 'chromium-dark',
      use: {
        ...devices['Desktop Chrome'],
        colorScheme: 'dark',
        launchOptions: { args: ['--disable-gpu'] },
      },
    },
  ],

  webServer: {
    // In CI the Storybook is pre-built by a dedicated workflow step; only the static file server
    // needs to start here. Locally the full build + serve runs so `npm run test:visual` is self-contained.
    command: process.env.CI
      ? './node_modules/.bin/http-server storybook-static -p 6007 -s'
      : 'npm run build-storybook && ./node_modules/.bin/http-server storybook-static -p 6007 -s',
    url: 'http://localhost:6007',
    reuseExistingServer: !process.env.CI,
    timeout: 180000,
  },

  expect: {
    toHaveScreenshot: {
      // Baselines are rendered on Linux (docker-compose.visual.yml) — same platform as CI.
      // No pixel may differ: a ratio scales with the image, and 0.1 % of a form let a whole missing
      // placeholder pass unnoticed (#10549). The per-pixel colour `threshold` (default 0.2) stays.
      maxDiffPixels: 0,
    },
  },

  outputDir: 'test-results',
  snapshotPathTemplate: '{testDir}/{testFileDir}/__screenshots__/{projectName}/{arg}{ext}',
})
