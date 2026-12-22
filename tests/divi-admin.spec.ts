// Feature 10d1: wp-admin with Divi active, side by side with the reference: the menus Divi and a classic theme bring
// (Appearance, Projects, Divi), Divi's admin assets and body classes, the classic welcome panel, the posts lists' Divi
// links, the Themes screen's buttons and the builder's import/export dialog. Ipsum is put back.
import { test, type Browser, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { resetDashboard } from './sites';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000 });
// Where WordPress names itself we print our brand; dates differ by install time; news and events are live.
const BRAND = ['#wp-admin-bar-wp-logo', '.welcome-panel-header h2', '#wp-version', '#footer-thankyou'];
const LIVE = ['#published-posts li span', '.wordpress-news', '.community-events-results', '#community-events-location-message', '.drafts time'];
const mask = [...BRAND, ...LIVE];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// Activate a theme from the Themes screen on both sites, unless it is active (no screenshot).
async function activate(browser: Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await login(page, base);
		await page.goto(`${base}/wp-admin/themes.php`);
		const link = page.locator(`.theme:has(#${slug}-name) a.activate`);
		if (await link.count()) {
			await page.goto(await link.getAttribute('href') ?? '');
			await page.waitForURL(/themes\.php|page=et_onboarding/); // Divi sends the reference on to its onboarding screen
		}
		await context.close();
	}
}
async function screen(page: Page, base: string, path: string) {
	await login(page, base);
	await page.goto(base + path);
	await page.waitForLoadState('load');
	await page.mouse.move(0, 790);
	await page.waitForTimeout(500);
}

const SCREENS: [string, string][] = [
	['divi-admin-posts', '/wp-admin/edit.php'], ['divi-admin-pages', '/wp-admin/edit.php?post_type=page'], ['divi-admin-media', '/wp-admin/upload.php?mode=list'],
	['divi-admin-users', '/wp-admin/users.php'], ['divi-admin-general', '/wp-admin/options-general.php'], ['divi-admin-reading', '/wp-admin/options-reading.php'],
	['divi-admin-permalinks', '/wp-admin/options-permalink.php'], ['divi-admin-themes', '/wp-admin/themes.php'], ['divi-admin-profile', '/wp-admin/profile.php'],
];

test('Divi: the admin screens', async ({ browser }) => {
	await activate(browser, 'Divi');
	try {
		for (const base of [REF, OURS]) resetDashboard(base);
		await compare(browser, 'divi-admin-dashboard', async (page, base) => {
			await screen(page, base, '/wp-admin/');
			await page.waitForSelector('.wordpress-news .rss-widget', { timeout: 20_000 });
			await page.waitForSelector('.community-events-results li', { timeout: 20_000 });
		}, { mask });
		for (const [name, path] of SCREENS) await compare(browser, name, (page, base) => screen(page, base, path), { mask });
		// The menus Divi adds to, open on hover.
		for (const [name, item] of [['divi-admin-menu-divi', '#toplevel_page_et_divi_options'], ['divi-admin-menu-appearance', '#menu-appearance'], ['divi-admin-menu-projects', '#menu-posts-project']]) {
			await compare(browser, name, async (page, base) => {
				await screen(page, base, '/wp-admin/options-general.php');
				await page.hover(`${item} > a`);
				await page.waitForTimeout(600);
			}, { mask });
		}
		// The active theme's details, with the Appearance screens as buttons.
		await compare(browser, 'divi-admin-theme-details', async (page, base) => {
			await screen(page, base, '/wp-admin/themes.php');
			await page.click('.theme.active .more-details');
			await page.waitForSelector('.theme-overlay .theme-actions');
			await page.waitForTimeout(500);
		}, { mask });
	} finally {
		await activate(browser, 'ipsum');
	}
});
