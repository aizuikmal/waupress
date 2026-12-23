// Feature 10g1: Divi → Theme Options (ePanel, admin.php?page=et_divi_options) with Divi active, side by side with the
// reference: the page as it opens (General), then each main tab and each of its sub tabs, with the et_divi values of a
// fresh activation; and the page's HTML (tools/htmldiff.ts) identical. Saving comes with 10g2. Ipsum is put back.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, REF } from './compare';
import { sql } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const PATH = '/wp-admin/admin.php?page=et_divi_options';
// Where WordPress names itself we print our brand.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// The page, once functions-init.js has built it (the yes/no switches, the tabs). #epanel keeps its et-onload class on both
// sites: Divi swaps WordPress's React 18 for its own React 16 on this page, and WordPress's command palette script then
// stops with "createRoot is not a function" before Divi's apps finish (the reference does the same).
async function open(page: Page, base: string) {
	await login(page, base);
	await page.goto(base + PATH);
	await page.waitForLoadState('networkidle');
	await page.waitForSelector('#epanel-mainmenu', { state: 'visible', timeout: 20_000 });
	await page.mouse.move(0, 790);
	await page.waitForTimeout(800);
}

test('Divi: Theme Options (ePanel)', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		// The tabs, as the reference lists them: [main tab href, its sub tab hrefs].
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, REF);
		const tabs: [string, string[]][] = [];
		for (const link of await page.locator('#epanel-mainmenu > li > a').all()) {
			const main = (await link.getAttribute('href')) ?? '';
			const subs = await Promise.all((await page.locator(`${main} .et-id-tabs a`).all()).map(async s => (await s.getAttribute('href')) ?? ''));
			tabs.push([main, subs]);
		}
		await context.close();
		expect(tabs.length).toBeGreaterThan(0);

		await compare(browser, 'divi-epanel', (page, base) => open(page, base), { mask });
		for (const [main, subs] of tabs) {
			const name = main.replace('#wrap-', '');
			await compare(browser, `divi-epanel-${name}`, async (page, base) => {
				await open(page, base);
				await page.click(`#epanel-mainmenu a[href="${main}"]`);
				await page.waitForTimeout(500);
			}, { mask });
			for (const sub of subs.slice(1)) { // the first sub tab is the one the main tab opens on
				await compare(browser, `divi-epanel-${name}-${sub.replace('#', '')}`, async (page, base) => {
					await open(page, base);
					await page.click(`#epanel-mainmenu a[href="${main}"]`);
					await page.click(`${main} .et-id-tabs a[href="${sub}"]`);
					await page.waitForTimeout(500);
				}, { mask });
			}
		}
		// The reset dialog and the import & export dialog, open.
		await compare(browser, 'divi-epanel-reset', async (page, base) => {
			await open(page, base);
			await page.click('#epanel-header .epanel-reset');
			await page.waitForTimeout(600);
		}, { mask });
		await compare(browser, 'divi-epanel-portability', async (page, base) => {
			await open(page, base);
			await page.click('#epanel-header .epanel-portability');
			await page.waitForTimeout(600);
		}, { mask });

		// The page's HTML (nonces, hosts and where WordPress names itself normalised by htmldiff).
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all'], { encoding: 'utf8' });
		expect(out.startsWith('identical:'), out).toBe(true);
	} finally {
		// The page's et_common_data makes the reference cache wordpress.org's translations list (a site transient the set-up
		// never has, which General Settings' language list then shows): removed, as this test's own trace.
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
