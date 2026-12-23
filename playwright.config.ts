import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, workers: 4, timeout: 20_000, reporter: 'line', outputDir: 'test-results',
  use: { baseURL: 'http://localhost:4173', locale: 'en-US', launchOptions: { executablePath: process.env.CHROME_PATH || undefined } },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: true },
});
