// Feature 10e1: the Customizer with Divi active, side by side with the reference: the pane as it opens (the preview of
// Divi's home), each of Divi's panels, a few of their sections (font styles, sliders, colour pickers, selects), the Menus
// panel, and the Widgets panel with its block editor for Divi's Sidebar.
import { test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 60_000 });
const mask = ['#wp-admin-bar-wp-logo'];

// Now and then the reference's login form comes back with the password emptied and no error (seen in
// admin-email.spec too, not understood yet): one more try.
async function login(page: Page, base: string, again = true) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	const ok = await page.waitForURL(/wp-admin/, { timeout: 20_000 }).then(() => true, () => false);
	if (!ok && again) return login(page, base, false);
	if (!ok) throw new Error(`${base}: the login did not go through`);
}
// The Customizer, once its controls and the preview frame have loaded.
async function customizer(page: Page, base: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/customize.php`);
	await page.locator('#accordion-panel-et_divi_general_settings').waitFor({ timeout: 60_000 });
	await page.frameLocator('#customize-preview iframe').locator('body').waitFor({ timeout: 60_000 });
	await page.waitForFunction("wp.customize.previewer.preview && wp.customize.previewer.preview.deferred.active.state() === 'resolved'", null, { timeout: 60_000 }).catch(() => {});
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(1500);
}
const open = async (page: Page, kind: 'panel' | 'section', id: string) => {
	await page.click(`#accordion-${kind}-${id} > .accordion-section-title`);
	await page.waitForTimeout(900);
};

test('Divi Customizer: the pane, Divi\'s panels and sections, Menus and Widgets', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	// The reference sends the first request after Divi's activation to Divi's onboarding (once): spend it.
	for (const base of [REF, OURS]) await fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	try {
		await compare(browser, 'divi-customize', (page, base) => customizer(page, base), { mask });
		const panels = ['et_divi_general_settings', 'et_divi_header_panel', 'et_divi_footer_panel', 'et_divi_buttons_settings', 'et_divi_blog_settings', 'et_divi_mobile', 'nav_menus', 'widgets'];
		for (const panel of panels) {
			await compare(browser, `divi-customize-${panel}`, async (page, base) => { await customizer(page, base); await open(page, 'panel', panel); }, { mask });
		}
		// Sections with each of Divi's control types.
		const sections: [string, string][] = [
			['et_divi_general_settings', 'et_divi_general_layout'], ['et_divi_general_settings', 'et_divi_general_typography'],
			['et_divi_header_panel', 'et_divi_header_primary'], ['et_divi_buttons_settings', 'et_divi_buttons'], ['widgets', 'sidebar-widgets-sidebar-1'],
		];
		for (const [panel, section] of sections) {
			await compare(browser, `divi-customize-${section}`, async (page, base) => {
				await customizer(page, base);
				await open(page, 'panel', panel);
				await open(page, 'section', section);
				await page.waitForTimeout(1200);
			}, { mask });
		}
	} finally {
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
