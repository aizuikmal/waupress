// Feature 10e1: the Customizer with Divi active, side by side with the reference: the pane as it opens (the preview of
// Divi's home), each of Divi's panels, a few of their sections (font styles, sliders, colour pickers, selects), the Menus
// panel, and the Widgets panel with its block editor for Divi's Sidebar.
import { expect, test, type Page } from '@playwright/test';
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
// After activating Divi: the reference's first login goes to Divi's onboarding (spend it), and its first wp-admin page
// that loads the builder (themes.php, customize.php, the editor…) runs Divi's one-time migrations (the Library's), which
// rewrite et_divi as get_option() returns it: in the Customizer that is with every setting's default (the migrations are
// not ported here yet). So the Themes screen is opened first, where WordPress lands after activating.
async function after_activation() {
	for (const base of [REF, OURS]) {
		const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
		await login();
		const res = await login();
		const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
		await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
	}
}
const open = async (page: Page, kind: 'panel' | 'section', id: string) => {
	await page.click(`#accordion-${kind}-${id} > .accordion-section-title`);
	await page.waitForTimeout(900);
};

test('Divi Customizer: the pane, Divi\'s panels and sections, Menus and Widgets', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	await after_activation();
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

// Feature 10e2: two of Divi's settings changed in the Customizer (the header's background, the body's font size), seen in
// the preview, published, then Divi's front end with them: the screen, the page's HTML and Divi's Customizer CSS file.
// The settings are published back at the end (the option then holds every setting's default on both sites, as WordPress
// saves it: the Customizer previews them all).
const CHANGED = { 'et_divi[primary_nav_bg]': '#1e3a5f', 'et_divi[body_font_size]': 18 };
const ORIGINAL = { 'et_divi[primary_nav_bg]': '#ffffff', 'et_divi[body_font_size]': 14 };
async function set(page: Page, values: Record<string, string | number>) {
	await page.evaluate(`for (const [id, value] of Object.entries(${JSON.stringify(values)})) wp.customize(id).set(value);`);
	await page.waitForTimeout(2500); // postMessage: Divi's theme-customizer.js restyles the preview
}
async function publish(page: Page) {
	await page.click('#save');
	await page.waitForFunction("wp.customize.state('saved').get() && !wp.customize.state('processing').get()", null, { timeout: 60_000 });
	await page.waitForTimeout(1500);
}
const html_identical = (path: string) => execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path], { encoding: 'utf8' });

test('Divi Customizer: a header colour and the body font size, previewed, published and on the site', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	await after_activation();
	try {
		await compare(browser, 'divi-customize-changed', async (page, base) => { await customizer(page, base); await set(page, CHANGED); }, { mask });
		await compare(browser, 'divi-customize-published', async (page, base) => { await customizer(page, base); await set(page, CHANGED); await publish(page); }, { mask });
		await compare(browser, 'divi-customize-site', async (page, base) => { await page.goto(`${base}/`); await page.waitForLoadState('load'); });
		await compare(browser, 'divi-customize-site-post', async (page, base) => { await page.goto(`${base}/2026/12/13/a-walk-in-the-park/`); await page.waitForLoadState('load'); });
		// (pages that list no posts other specs make: their ids drift between the sites)
		for (const path of ['/sample-page/', '/2026/12/13/a-walk-in-the-park/']) {
			const out = html_identical(path);
			expect(out, out).toMatch(/^identical:/);
		}
		// Divi's Customizer CSS, written to et-cache on the first view after the save cleared it.
		const css: string[] = [];
		for (const base of [REF, OURS]) {
			const href = /id="et-divi-customizer-global-cached-inline-styles" href="([^"]+)"/.exec(await (await fetch(`${base}/`)).text())?.[1];
			expect(href, `${base}: the Customizer CSS link`).toBeTruthy();
			css.push(await (await fetch(href!)).text());
		}
		expect(css[1]).toBe(css[0]);
	} finally {
		for (const base of [REF, OURS]) {
			const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
			const page = await context.newPage();
			await customizer(page, base).then(() => set(page, ORIGINAL)).then(() => publish(page)).catch(e => console.log(`${base}: publishing the settings back failed: ${e}`));
			await context.close();
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
