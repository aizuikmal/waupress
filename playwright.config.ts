import { defineConfig } from '@playwright/test';
import './tests/keep-alive'; // fetch() without kept-alive sockets, in the runner and its workers

// Needs both sites running: `npm run ref:up` (:8081) and `npm run dev` (:8084).
export default defineConfig({
	testDir: 'tests',
	globalSetup: './tests/global-setup.ts', // resets both local sites to identical data (SKIP_RESET=1 to skip)
	outputDir: 'tests/out/results',
	workers: 1,
	use: { viewport: { width: 1280, height: 800 }, browserName: 'chromium' },
});
