import {defineConfig} from '@playwright/test';

// Journeys against the running local stack (web :3000, API :4100, AI :8100, demo data loaded).
// Start the stack first; see docs/DEMO_SCRIPT.md. Use 127.0.0.1, not localhost (secure session cookie).
export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 60000,
  retries: 1, // the first Chromium launch can fail on a low-memory machine (GPU process error 63)
  use: {
    baseURL: process.env.SKILLSETU_WEB ?? 'http://127.0.0.1:3000',
    viewport: {width: 1280, height: 860},
    reducedMotion: 'reduce',
    // Low-memory machines: no separate GPU process.
    launchOptions: {args: ['--disable-gpu', '--disable-software-rasterizer']},
  },
});
