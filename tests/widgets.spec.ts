// Feature 10d4: Appearance → Widgets with Divi active, side by side with the reference: the block widgets editor as first
// opened (its Welcome Guide), the guide closed, a Paragraph and a Search block added to Divi's Sidebar and saved (through
// /batch/v1 and /wp/v2/sidebars), the screen reloaded, and the Sidebar on a post. Same steps on both sites; the widgets
// and the admin's editor preferences are put back after.
import { test, type Browser, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { getRawOption, putRawOption, setUserMeta } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];
const OPTIONS = ['sidebars_widgets', 'widget_block'];
const PREFERENCES = { 'core/edit-post': { welcomeGuide: false }, _modified: '2026-12-20T00:00:00.000Z' }; // as global-setup leaves them

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function activate(browser: Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await login(page, base);
		await page.goto(`${base}/wp-admin/themes.php`);
		const link = page.locator(`.theme:has(#${slug}-name) a.activate`);
		if (await link.count()) {
			await page.goto(await link.getAttribute('href') ?? '');
			await page.waitForURL(/themes\.php|page=et_onboarding/);
		}
		await context.close();
	}
}
// The editor is up once its widget areas show their blocks.
async function widgets(page: Page, base: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/widgets.php`);
	await page.waitForSelector('.edit-widgets-block-editor .wp-block-widget-area', { timeout: 60_000 });
	// The server-rendered blocks (Archives, Latest Comments, …) have come back; no spinner left.
	await page.waitForFunction("document.querySelectorAll('.wp-block-latest-posts__list li').length > 0 && !document.querySelector('.edit-widgets-block-editor .components-spinner')", undefined, { timeout: 60_000 });
	await page.evaluate('document.fonts.ready');
	await page.mouse.move(0, 790);
	await page.waitForTimeout(1500);
}
async function closeGuide(page: Page) {
	const guide = page.locator('.edit-widgets-welcome-guide');
	if (await guide.count()) {
		await guide.locator('button[aria-label="Close"]').click();
		await guide.waitFor({ state: 'detached' });
	}
}

test('Widgets: the block widgets editor, adding and saving widgets; Divi shows them', async ({ browser }) => {
	await activate(browser, 'Divi');
	const saved = Object.fromEntries([REF, OURS].map(base => [base, OPTIONS.map(name => [name, getRawOption(base, name)] as const)]));
	for (const base of [REF, OURS]) setUserMeta(base, 1, 'wp_persisted_preferences', PREFERENCES);
	try {
		// First visit: the Welcome Guide over the editor.
		await compare(browser, 'widgets-welcome', async (page, base) => {
			await widgets(page, base);
			await page.waitForSelector('.edit-widgets-welcome-guide');
			await page.waitForTimeout(800);
		}, { mask });
		// The guide closed (a preference saved through the REST API): the widget areas, Sidebar open.
		await compare(browser, 'widgets-editor', async (page, base) => {
			await widgets(page, base);
			await closeGuide(page);
			await page.waitForTimeout(800);
		}, { mask });
		// A Paragraph and a Search block at the end of the Sidebar, then Update.
		await compare(browser, 'widgets-saved', async (page, base) => {
			await widgets(page, base);
			await closeGuide(page);
			await page.evaluate(`(() => {
				const { select, dispatch } = wp.data, { createBlock } = wp.blocks;
				const area = select('core/block-editor').getBlocks().find(b => b.attributes.id === 'sidebar-1');
				dispatch('core/block-editor').insertBlocks([
					createBlock('core/paragraph', { content: 'Opening hours: 9am to 5pm, Monday to Friday.' }),
					createBlock('core/search', { label: 'Search', buttonText: 'Search' }),
				], select('core/block-editor').getBlockOrder(area.clientId).length, area.clientId);
			})()`);
			await page.click('.edit-widgets-header__actions button:has-text("Update")');
			await page.waitForSelector('.components-snackbar:has-text("Widgets saved.")');
			await page.locator('.components-snackbar').click(); // dismissed, so both screenshots are without it
			await page.waitForSelector('.components-snackbar', { state: 'detached' });
			await page.waitForTimeout(800);
		}, { mask });
		// The screen again: the new widgets come back from the REST API.
		await compare(browser, 'widgets-reloaded', async (page, base) => { await widgets(page, base); }, { mask });
		// Divi's Sidebar on a post, with them (its second view: Divi's page caches are made on the first).
		await compare(browser, 'widgets-divi-post', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/?p=1`); await page.waitForLoadState('load'); }
			await page.evaluate('document.fonts.ready');
			await page.waitForTimeout(600);
		});
	} finally {
		// KEEP_WIDGETS=1 leaves the new widgets and Divi active, for tools/htmldiff.ts and tools/restdiff.ts.
		if (!process.env.KEEP_WIDGETS) {
			for (const base of [REF, OURS]) {
				for (const [name, raw] of saved[base]) if (raw !== null) putRawOption(base, name, raw);
				setUserMeta(base, 1, 'wp_persisted_preferences', PREFERENCES);
			}
			await activate(browser, 'ipsum');
		}
	}
});
