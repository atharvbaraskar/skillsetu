import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:55175',
    viewport: {width: 375, height: 812},
    reducedMotion: 'reduce',
  },
  webServer: {
    command: 'node tests/preview/serve.mjs',
    url: 'http://127.0.0.1:55175',
    reuseExistingServer: false,
  },
});
