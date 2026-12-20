// Feature 2: the admin shell (dashboard, admin menu, admin bar). Same steps on the reference and on ours.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { resetDashboard } from './sites';

test.setTimeout(120_000);
// Where WordPress names itself we print our brand; dates differ by install time; news and events are live.
const BRAND = ['#wp-admin-bar-wp-logo', '.welcome-panel-header h2', '#wp-version', '#footer-thankyou', '#tab-panel-overview', '#tab-panel-help-navigation'];
const LIVE = ['#published-posts li span', '.wordpress-news', '.community-events-results', '#community-events-location-message', '.drafts time'];
const mask = [...BRAND, ...LIVE];

async function login(page: Page, base: string, user = 'admin', pass = 'admin') {
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', user);
	await page.fill('#user_pass', pass);
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}

// The dashboard once its News and Events boxes have loaded.
async function dashboard(page: Page, base: string) {
	await login(page, base);
	if (!page.url().endsWith('/wp-admin/')) await page.goto(`${base}/wp-admin/`);
	await page.waitForSelector('.wordpress-news .rss-widget', { timeout: 20_000 });
	await page.waitForSelector('.community-events-results li', { timeout: 20_000 });
	await page.mouse.move(0, 790);
	await page.waitForTimeout(500);
}

test.beforeEach(() => { for (const base of [REF, OURS]) resetDashboard(base); });

test('dashboard', async ({ browser }) => {
	await compare(browser, 'dashboard', dashboard, { mask });
});

test('menu flyout on hover', async ({ browser }) => {
	await compare(browser, 'menu-flyout', async (page, base) => {
		await dashboard(page, base);
		await page.hover('#menu-posts > a');
		await page.waitForTimeout(600);
	}, { mask });
});

test('collapse menu, still collapsed after reload', async ({ browser }) => {
	await compare(browser, 'menu-collapsed', async (page, base) => {
		await dashboard(page, base);
		await page.click('#collapse-button');
		await page.waitForTimeout(300);
		await page.reload();
		await page.waitForSelector('.wordpress-news .rss-widget', { timeout: 20_000 });
		await expect(page.locator('body')).toHaveClass(/\bfolded\b/);
		await page.mouse.move(0, 790);
		await page.waitForTimeout(500);
	}, { mask });
});

test('Screen Options open', async ({ browser }) => {
	await compare(browser, 'screen-options', async (page, base) => {
		await dashboard(page, base);
		await page.click('#show-settings-link');
		await page.waitForTimeout(600);
	}, { mask });
});

test('Help open', async ({ browser }) => {
	await compare(browser, 'help', async (page, base) => {
		await dashboard(page, base);
		await page.click('#contextual-help-link');
		await page.waitForTimeout(600);
	}, { mask });
});

test('toolbar: New and account menus', async ({ browser }) => {
	for (const [name, item] of [['toolbar-new', '#wp-admin-bar-new-content'], ['toolbar-account', '#wp-admin-bar-my-account']]) {
		await compare(browser, name, async (page, base) => {
			await dashboard(page, base);
			await page.hover(`${item} > .ab-item`);
			await page.waitForTimeout(600);
		}, { mask });
	}
});

test('dismiss Welcome, collapse a box, hide a box: all kept after reload', async ({ browser }) => {
	await compare(browser, 'dashboard-customized', async (page, base) => {
		await dashboard(page, base);
		await page.click('.welcome-panel-close');
		await page.click('#dashboard_right_now .handlediv');
		await page.click('#show-settings-link');
		await page.uncheck('#dashboard_activity-hide');
		await page.click('#show-settings-link');
		await page.waitForTimeout(800);
		await page.reload();
		await page.waitForSelector('.wordpress-news .rss-widget', { timeout: 20_000 });
		await expect(page.locator('#welcome-panel')).toBeHidden();
		await expect(page.locator('#dashboard_right_now')).toHaveClass(/closed/);
		await expect(page.locator('#dashboard_activity')).toBeHidden();
		await page.evaluate('scrollTo(0, 0)'); // the reload keeps the scroll position
		await page.mouse.move(0, 790);
		await page.waitForTimeout(500);
	}, { mask });
});

test('Quick Draft saves a draft', async ({ browser }) => {
	const title = `Quick ${Date.now()}`;
	await compare(browser, 'quick-draft', async (page, base) => {
		await dashboard(page, base);
		await page.fill('#title', title);
		await page.fill('#content', 'Written from the dashboard.');
		await page.click('#save-post');
		await page.waitForSelector('#quick-press .notice-success');
		await expect(page.locator('#dashboard_quick_press .drafts')).toContainText(title);
		await page.waitForTimeout(400);
	}, { mask: [...mask, '#dashboard_quick_press .drafts'] });
});

test('session expired: the login dialog opens', async ({ browser }) => {
	await compare(browser, 'session-expired', async (page, base) => {
		await dashboard(page, base);
		// Log out in another tab, then let the heartbeat notice.
		const other = await page.context().newPage();
		await other.goto(`${base}/wp-admin/`);
		await other.goto((await other.locator('#wp-admin-bar-logout a').getAttribute('href'))!);
		await other.close();
		await page.bringToFront();
		for (let i = 0; i < 10 && await page.locator('#wp-auth-check-wrap.hidden').count(); i++) {
			await page.evaluate('wp.heartbeat.connectNow()');
			await page.waitForTimeout(2000);
		}
		await page.waitForSelector('#wp-auth-check-wrap:not(.hidden) #wp-auth-check', { timeout: 5_000 });
		await page.waitForTimeout(1500);
	}, { mask: [...mask, '#wp-auth-check-form'] });
});

test('subscriber sees the short menu', async ({ browser }) => {
	await compare(browser, 'dashboard-subscriber', async (page, base) => {
		await login(page, base, 'resetme', 'resetme-Pass-1');
		await page.goto(`${base}/wp-admin/`);
		await page.waitForSelector('.wordpress-news .rss-widget', { timeout: 20_000 });
		await page.waitForSelector('.community-events-results li', { timeout: 20_000 });
		await page.mouse.move(0, 790);
		await page.waitForTimeout(500);
	}, { mask });
});
