import { defineConfig } from '@playwright/test'
/** Uses the installed Chrome with the real graphics card. Run `npm run build` first; the tests start the preview server themselves. */
export default defineConfig({
  testDir: 'tests/e2e', timeout: 60_000, workers: 3, fullyParallel: true, reporter: 'list', outputDir: 'test-results',
  use: { baseURL: 'http://127.0.0.1:4112', channel: 'chrome', viewport: { width: 1440, height: 900 }, launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }, screenshot: 'only-on-failure' },
  webServer: { command: 'node scripts/serve.mjs 4112', url: 'http://127.0.0.1:4112', reuseExistingServer: false },
})
