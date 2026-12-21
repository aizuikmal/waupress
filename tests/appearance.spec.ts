// Feature 9: Appearance for a block theme: Themes, the Site Editor, the Customizer, and what they do to the site.
// Every test puts the theme and its styles back, so the specs after this one see the usual site.
import { test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000 });
// The toolbar logo, the footer, and the auto-update estimate that moves with the clock.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou', '.auto-update-time'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.waitForFunction('[...document.images].every(i => i.complete)', null, { timeout: 5_000 }).catch(() => {});
	await page.waitForTimeout(500);
}
async function open(page: Page, base: string, screen: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/${screen}`);
	await settle(page);
}
// Activate a theme from the Themes screen on both sites (no screenshot).
async function activate(browser: import('@playwright/test').Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, base, 'themes.php');
		await page.goto(await page.locator(`.theme:has(#${slug}-name) a.activate`).getAttribute('href') ?? '');
		await page.waitForSelector('#message2'); // the canonical script strips activated=true from the URL
		await context.close();
	}
}

test('Themes: the grid, Theme Details, help', async ({ browser }) => {
	await compare(browser, 'themes', (page, base) => open(page, base, 'themes.php'), { mask });
	await compare(browser, 'themes-details', async (page, base) => {
		await open(page, base, 'themes.php');
		await page.click('#twentytwentyfive-action');
		await page.waitForSelector('.theme-overlay .theme-wrap');
		await settle(page);
	}, { mask });
	await compare(browser, 'themes-details-active', async (page, base) => {
		await open(page, base, 'themes.php?theme=ipsum');
		await page.waitForSelector('.theme-overlay .theme-wrap');
		await settle(page);
	}, { mask });
	await compare(browser, 'themes-help', async (page, base) => { await open(page, base, 'themes.php'); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
});

test('Themes: Activate, the notice, and back', async ({ browser }) => {
	try {
		await compare(browser, 'themes-activated', async (page, base) => {
			await open(page, base, 'themes.php');
			await page.click('.theme:has(#twentytwentyfive-name) a.activate', { force: true });
			await page.waitForSelector('#message2');
			await settle(page);
		}, { mask });
	} finally {
		await activate(browser, 'ipsum');
	}
});

test('Twenty Twenty-Five on the public site, then back to Ipsum', async ({ browser }) => {
	await activate(browser, 'twentytwentyfive');
	try {
		for (const [name, path] of [['tt5-home', '/'], ['tt5-single', '/2026/10/04/a-walk-in-the-park/'], ['tt5-page', '/about/'], ['tt5-category', '/category/news/'], ['tt5-search', '/?s=coffee'], ['tt5-404', '/missing/']]) {
			await compare(browser, name, async (page, base) => { await page.goto(base + path); await page.waitForLoadState('load'); await page.waitForTimeout(500); });
		}
		await compare(browser, 'tt5-home-phone', async (page, base) => { await page.goto(base + '/'); await page.waitForLoadState('load'); await page.waitForTimeout(500); }, { width: 375 });
	} finally {
		await activate(browser, 'ipsum');
	}
});
