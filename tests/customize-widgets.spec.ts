// Feature 10e4: the Customizer's Widgets panel with Divi active, side by side with the reference: a Paragraph added to
// Divi's Sidebar in its block editor (the preview re-renders the new widget: selective refresh), published, the panel again,
// and Divi's post page with the Sidebar; the widgets REST routes and the post's HTML after. The widget options and the
// admin's editor preferences are put back after, as widgets.spec does.
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { getRawOption, putRawOption, setUserMeta } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 60_000 });
const mask = ['#wp-admin-bar-wp-logo'];
const OPTIONS = ['sidebars_widgets', 'widget_block'];
const PREFERENCES = { 'core/edit-post': { welcomeGuide: false }, _modified: '2026-12-20T00:00:00.000Z' }; // as global-setup leaves them
const TEXT = 'Opening hours: 9am to 5pm, Monday to Friday.';

async function login(page: Page, base: string) {
	for (let i = 0; i < 2; i++) {
		await page.goto(`${base}/wp-login.php`);
		await page.fill('#user_login', 'admin');
		await page.fill('#user_pass', 'admin');
		await page.click('#wp-submit');
		if (await page.waitForURL(/wp-admin/, { timeout: 20_000 }).then(() => true, () => false)) return;
	}
	throw new Error(`${base}: the login did not go through`);
}
// The Customizer with the Sidebar's block editor open (its Welcome Guide closed).
async function sidebar(page: Page, base: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/themes.php?activated=true`); // Divi's one-time migrations here (see divi-customizer.spec)
	await page.goto(`${base}/wp-admin/customize.php`);
	await page.locator('#accordion-panel-widgets').waitFor({ timeout: 60_000 });
	await page.waitForFunction("wp.customize.previewer.preview && wp.customize.previewer.preview.deferred.active.state() === 'resolved'", null, { timeout: 60_000 }).catch(() => {});
	await page.click('#accordion-panel-widgets > .accordion-section-title');
	await page.waitForTimeout(900);
	await page.click('#accordion-section-sidebar-widgets-sidebar-1 > .accordion-section-title');
	await page.waitForTimeout(2500);
	// The Welcome Guide on the first visit (then a preference): closed.
	const got_it = page.locator('#sub-accordion-section-sidebar-widgets-sidebar-1 button:has-text("Got it")');
	await page.locator('#sub-accordion-section-sidebar-widgets-sidebar-1 button:has-text("Got it"), #sub-accordion-section-sidebar-widgets-sidebar-1 .block-editor-block-list__layout').first().waitFor({ timeout: 30_000 });
	if (await got_it.count()) { await got_it.click(); await page.waitForTimeout(1200); }
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(1000);
}
// A Paragraph at the end of the Sidebar, typed in; the preview shows it once the widget's partial is re-rendered.
async function add_paragraph(page: Page) {
	const section = page.locator('#sub-accordion-section-sidebar-widgets-sidebar-1');
	await section.locator('.block-editor-button-block-appender').last().click();
	await page.keyboard.type('Paragraph');
	await page.waitForTimeout(800);
	await page.locator('.block-editor-block-types-list__item:has-text("Paragraph"):visible').first().click();
	await page.waitForTimeout(500);
	await page.keyboard.type(TEXT);
	await page.frameLocator('#customize-preview iframe').locator(`text=${TEXT}`).waitFor({ timeout: 60_000 });
	await page.waitForTimeout(2000);
}
async function publish(page: Page) {
	await page.click('#save');
	await page.waitForFunction("wp.customize.state('saved').get() && !wp.customize.state('processing').get()", null, { timeout: 60_000 });
	await page.waitForTimeout(2500);
}

test('Customizer widgets: a Paragraph in the Sidebar, previewed, published, on the site', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const saved = Object.fromEntries([REF, OURS].map(base => [base, OPTIONS.map(name => [name, getRawOption(base, name)] as const)]));
	for (const base of [REF, OURS]) setUserMeta(base, 1, 'wp_persisted_preferences', PREFERENCES);
	try {
		await compare(browser, 'customize-widgets-sidebar', async (page, base) => { await sidebar(page, base); }, { mask }); // the guide closed
		await compare(browser, 'customize-widgets-added', async (page, base) => { await sidebar(page, base); await add_paragraph(page); }, { mask });
		await compare(browser, 'customize-widgets-published', async (page, base) => { await sidebar(page, base); await add_paragraph(page); await publish(page); }, { mask });
		await compare(browser, 'customize-widgets-again', async (page, base) => { await sidebar(page, base); }, { mask });
		await compare(browser, 'customize-widgets-post', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/?p=1`); await page.waitForLoadState('load'); } // Divi's page caches: the second view
			await page.evaluate('document.fonts.ready');
			await page.waitForTimeout(600);
		});
		for (const path of ['/wp/v2/sidebars', '/wp/v2/widgets']) {
			const out = execFileSync('npx', ['tsx', 'tools/restdiff.ts', path], { encoding: 'utf8' });
			expect(out, out).toMatch(/^identical:/);
		}
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', '/2026/12/13/a-walk-in-the-park/'], { encoding: 'utf8' });
		expect(out, out).toMatch(/^identical:/);
	} finally {
		for (const base of [REF, OURS]) {
			for (const [name, raw] of saved[base]) if (raw !== null) putRawOption(base, name, raw);
			setUserMeta(base, 1, 'wp_persisted_preferences', PREFERENCES);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
