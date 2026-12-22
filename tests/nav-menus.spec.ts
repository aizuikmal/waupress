// Feature 10d3: Appearance → Menus with Divi active, side by side with the reference: the empty state, creating a menu
// for Divi's Primary location, adding pages, a custom link and a category (nav-menu.js and its ajax), a sub-item, the
// Manage Locations tab, removing an item; then Divi's header with that menu; then deleting the menu. Same steps on
// both sites, in the same order (the new posts and terms get the same IDs). Ipsum is put back.
import { test, type Browser, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { sql } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];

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
async function settle(page: Page) {
	await page.waitForLoadState('load');
	await page.mouse.move(0, 790);
	await page.waitForTimeout(600);
}
async function menus(page: Page, base: string, path = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/nav-menus.php${path}`);
	await settle(page);
}
// Adds what is checked in a box with its Add to Menu button, and waits for the items to show.
async function addChecked(page: Page, box: string, labels: string[]) {
	const count = await page.locator('#menu-to-edit > li').count();
	for (const label of labels) await page.locator(`${box} .tabs-panel-active label.menu-item-title:has-text("${label}") input`).check();
	await page.click(`${box} .submit-add-to-menu`);
	await page.waitForFunction(`document.querySelectorAll('#menu-to-edit > li').length >= ${count + labels.length}`);
}
async function save(page: Page) {
	await page.click('#save_menu_footer');
	await settle(page);
}

test('Menus: create, fill, arrange and assign a menu; Divi shows it', async ({ browser }) => {
	await activate(browser, 'Divi');
	// As if the admin had never opened the screen: no menus, the first-visit box and column defaults to come.
	for (const base of [REF, OURS]) {
		sql(base, "DELETE FROM wp_usermeta WHERE meta_key IN ('metaboxhidden_nav-menus', 'closedpostboxes_nav-menus', 'managenav-menuscolumnshidden', 'nav_menu_recently_edited')");
	}
	try {
		// No menus: the screen sends the admin to the new menu form.
		await compare(browser, 'menus-empty', (page, base) => menus(page, base), { mask });
		// Create "Main" for the Primary Menu location.
		await compare(browser, 'menus-created', async (page, base) => {
			await menus(page, base);
			await page.fill('#menu-name', 'Main');
			await page.check('#locations-primary-menu');
			await page.click('#save_menu_footer');
			await page.waitForURL(/nav-menus\.php\?menu=\d+/);
			await settle(page);
		}, { mask });
		// Pages (Most Recent), a custom link and a category, then Save Menu.
		await compare(browser, 'menus-items', async (page, base) => {
			await menus(page, base);
			await addChecked(page, '#posttype-page', ['About', 'Contact']);
			await page.click('#add-custom-links .accordion-trigger');
			await page.fill('#custom-menu-item-url', 'https://example.com/docs/');
			await page.fill('#custom-menu-item-name', 'Docs');
			const count = await page.locator('#menu-to-edit > li').count();
			await page.click('#submit-customlinkdiv');
			await page.waitForFunction(`document.querySelectorAll('#menu-to-edit > li').length > ${count}`);
			await page.click('#add-category .accordion-trigger');
			await addChecked(page, '#taxonomy-category', ['News']);
			await save(page);
		}, { mask });
		// About becomes a sub-item of Contact (its settings' "Under Contact" move), and one item is opened.
		await compare(browser, 'menus-sub-item', async (page, base) => {
			await menus(page, base);
			const about = page.locator('#menu-to-edit > li:has(.menu-item-title:text-is("About"))');
			await about.locator('.item-edit').click();
			await about.locator('.menus-move-right').click();
			await save(page);
			await page.locator('#menu-to-edit > li:has(.menu-item-title:text-is("Docs")) .item-edit').click();
			await page.waitForTimeout(500);
		}, { mask });
		await compare(browser, 'menus-locations', (page, base) => menus(page, base, '?action=locations'), { mask });
		// Remove the category item.
		await compare(browser, 'menus-removed', async (page, base) => {
			await menus(page, base);
			const news = page.locator('#menu-to-edit > li:has(.menu-item-title:text-is("News"))');
			await news.locator('.item-edit').click();
			await news.locator('.item-delete').click();
			await page.waitForFunction("!document.querySelector('#menu-to-edit .menu-item-category')");
			await save(page);
		}, { mask });
		// Divi's header and phone menu with "Main".
		await compare(browser, 'menus-divi-home', async (page, base) => { await page.goto(`${base}/`); await settle(page); });
		await compare(browser, 'menus-divi-phone', async (page, base) => {
			await page.goto(`${base}/`);
			await settle(page);
			await page.click('.mobile_menu_bar_toggle');
			await page.waitForTimeout(800);
		}, { width: 375 });
	} finally {
		// Delete the menu (Delete Menu asks to confirm). KEEP_MENUS=1 leaves it, Divi active, for tools/htmldiff.ts.
		if (process.env.KEEP_MENUS) return;
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			page.on('dialog', d => d.accept());
			await menus(page, base);
			if (await page.locator('.menu-delete').count()) { await page.click('.menu-delete'); await settle(page); }
			await context.close();
		}
		await activate(browser, 'ipsum');
	}
});
