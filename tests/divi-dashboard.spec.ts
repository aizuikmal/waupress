// Feature 10g6: Divi → Dashboard (admin.php?page=et_onboarding, the onboarding app) and Divi → Support Center
// (admin.php?page=et_support_center_divi), reduced: as the reference shows them with no Elegant Themes account and no network
// for Divi's API. Side by side with the reference: the landing after an activation (the first request after Divi is activated
// is sent on to the Dashboard), each page's screens and HTML (tools/htmldiff.ts --login --brand, plus --server on the Support
// Center), and the ajax each page fires as it loads, answered the same.
// Masked: where WordPress names itself (our brand); on the Support Center the System Status values that describe each server
// (its PHP settings: the reference's PHP versus what a Worker has; htmldiff --server) and the documentation's YouTube player
// (a third-party frame that loads at its own pace).
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { sql } from './sites';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000 });
const DASHBOARD = '/wp-admin/admin.php?page=et_onboarding';
const SUPPORT = '/wp-admin/admin.php?page=et_support_center_divi';
const brand = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// A page once it has settled: its scripts run, its load-time ajax answered.
async function open(page: Page, base: string, path: string, ready: string) {
	await login(page, base);
	await page.goto(base + path);
	await page.waitForLoadState('networkidle');
	await page.waitForSelector(ready, { state: 'attached', timeout: 20_000 });
	await page.mouse.move(0, 790);
	await page.waitForTimeout(1000);
}
// The admin-ajax requests a page makes while it loads: action (and post type) -> status and body.
async function ajax_on_load(page: Page, base: string, path: string, ready: string): Promise<Record<string, string>> {
	const seen: Record<string, string> = {};
	page.on('response', async r => {
		if (!r.url().includes('/wp-admin/admin-ajax.php')) return;
		const body = new URLSearchParams(r.request().postData() ?? '');
		const key = [body.get('action'), body.get('post_type'), body.get('support_update')].filter(Boolean).join(' ');
		seen[key] = `${r.status()} ${await r.text().catch(() => '')}`;
	});
	await open(page, base, path, ready);
	return seen;
}
const fetch_manual = (url: string) => fetch(url, { redirect: 'manual' });

test('Divi: Dashboard and Support Center', async ({ browser }) => {
	// Divi activated afresh on both sites (switching away from Divi clears its "redirected" transient).
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		// The landing: the first request after the activation (here the login page) is sent on to the Dashboard, once.
		for (const base of [REF, OURS]) {
			const first = await fetch_manual(`${base}/wp-login.php`);
			expect([first.status, first.headers.get('location')], `${base}: the request after the activation`).toEqual([302, `${base}${DASHBOARD}&content=disabled`]);
			const second = await fetch_manual(`${base}/wp-login.php`);
			expect(second.status, `${base}: the next request`).toBe(200);
			await fetch(`${base}/`); // the front page once (Divi writes its et-cache folder: the System Status checks it)
		}

		// Dashboard: the onboarding app, rendered.
		const dashboard_ready = '#et-onboarding > *';
		await compare(browser, 'divi-dashboard', (page, base) => open(page, base, DASHBOARD, dashboard_ready), { mask: brand });

		// Support Center: the summary as it opens (only what needs attention shows), then the full report.
		const sc_mask = [...brand, '#et_documentation_player'];
		await compare(browser, 'divi-support-center', (page, base) => open(page, base, SUPPORT, '#et_support_center .et_system_status'), { mask: sc_mask });
		await compare(browser, 'divi-support-center-full', async (page, base) => {
			await open(page, base, SUPPORT, '#et_support_center .et_system_status');
			await page.click('.full_report_show');
			await page.waitForTimeout(800);
		}, { mask: [...sc_mask, '.et_system_status_row .actual'] });

		// The ajax each page fires on load (the Dashboard's overview counts and the onboarding's pages; the Support Center's
		// Remote Access check): the same answers.
		for (const [path, ready] of [[DASHBOARD, dashboard_ready], [SUPPORT, '#et_support_center .et_system_status']]) {
			const answers = [];
			for (const base of [REF, OURS]) {
				const context = await browser.newContext();
				answers.push(await ajax_on_load(await context.newPage(), base, path, ready));
				await context.close();
			}
			expect(answers[1], `${path}: the ajax it fires on load (reference: ${JSON.stringify(answers[0])})`).toEqual(answers[0]);
		}

		// The pages' HTML (nonces, hosts, where WordPress names itself, and the Support Center's server values normalised).
		for (const [path, flags] of [[DASHBOARD, []], [SUPPORT, ['--server']]] as [string, string[]][]) {
			const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--login', '--brand', '--all', ...flags], { encoding: 'utf8' });
			expect(out.startsWith('identical:'), out).toBe(true);
		}
	} finally {
		// The apps' language lists make the reference cache wordpress.org's translations list (as on Theme Options): removed.
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
