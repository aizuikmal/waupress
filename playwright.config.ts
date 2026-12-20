import { defineConfig } from '@playwright/test';

// Needs both sites running: `npm run ref:up` (:8081) and `npm run dev` (:8084).
export default defineConfig({
	testDir: 'tests',
	outputDir: 'tests/out/results',
	workers: 1,
	use: { viewport: { width: 1280, height: 800 }, browserName: 'chromium' },
});
