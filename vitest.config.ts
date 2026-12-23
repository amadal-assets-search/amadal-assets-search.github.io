import { defineConfig } from 'vitest/config';
// Browser tests live in tests/e2e and run with Playwright.
export default defineConfig({ test: { include: ['tests/*.test.ts'] } });
