// Feature 7: the Pages list (edit.php?post_type=page), the page editor's parent, order and template, and
// child pages on the site. Both sites hold the same page tree (tests/global-setup.ts, PAGES).
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { compare } from './compare';

test.setTimeout(240_000);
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
async function open(page: Page, base: string, query = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/edit.php?post_type=page${query}`);
	await settle(page);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.waitForTimeout(500);
}
const row = (page: Page, title: string) => page.locator('#the-list tr', { has: page.locator(`a.row-title:text-is("${title}"), strong > span:text-is("${title}")`) });
const canvas = (page: Page): FrameLocator => page.frameLocator('iframe[name="editor-canvas"]');

test('pages list: the tree, its views', async ({ browser }) => {
	await compare(browser, 'pages-list', (page, base) => open(page, base), { mask });
	for (const [name, query] of [['pages-drafts', '&post_status=draft'], ['pages-private', '&post_status=private'], ['pages-mine', '&author=1'], ['pages-by-title', '&orderby=title&order=asc']]) {
		await compare(browser, name, (page, base) => open(page, base, query), { mask });
	}
});

test('pages list: search shows each parent, Help, Screen Options', async ({ browser }) => {
	await compare(browser, 'pages-search', async (page, base) => {
		await open(page, base);
		await page.fill('#post-search-input', 'team');
		await page.click('#search-submit');
		await page.waitForURL(/s=team/);
		await settle(page);
	}, { mask });
	await compare(browser, 'pages-help', async (page, base) => { await open(page, base); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
	await compare(browser, 'pages-screen-options', async (page, base) => { await open(page, base); await page.click('#show-settings-link'); await page.waitForTimeout(600); }, { mask });
});

test('Quick Edit: move a page under another, with an order', async ({ browser }) => {
	await compare(browser, 'pages-quick-edit-open', async (page, base) => {
		await open(page, base);
		await row(page, 'Contact').hover();
		await row(page, 'Contact').locator('button.editinline').click();
		await page.locator('#the-list tr.inline-editor').waitFor();
		await settle(page);
	}, { mask });
	await compare(browser, 'pages-quick-edited', async (page, base) => {
		await open(page, base);
		await row(page, 'Contact').hover();
		await row(page, 'Contact').locator('button.editinline').click();
		const editor = page.locator('#the-list tr.inline-editor');
		await editor.locator('select[name="post_parent"]').selectOption({ label: 'About' });
		await editor.locator('input[name="menu_order"]').fill('3');
		await editor.locator('button.save').click();
		await expect(page.locator('#the-list tr.inline-editor')).toHaveCount(0);
		await page.waitForTimeout(800);
		await settle(page);
	}, { mask });
	// After a reload, Contact sits under About, after Team.
	await compare(browser, 'pages-quick-edited-reloaded', (page, base) => open(page, base), { mask });
});

test('Bulk Edit: a parent and a template for two pages', async ({ browser }) => {
	await compare(browser, 'pages-bulk-edited', async (page, base) => {
		await open(page, base);
		for (const t of ['Sample Page', 'Welcome']) await row(page, t).locator('input[type=checkbox]').check();
		await page.selectOption('#bulk-action-selector-top', 'edit');
		await page.click('#doaction');
		const bulk = page.locator('#bulk-edit');
		await bulk.waitFor();
		await bulk.locator('select[name="post_parent"]').selectOption({ label: 'Contact' });
		await bulk.locator('select[name="page_template"]').selectOption('page-no-title');
		await Promise.all([page.waitForURL(/updated=2/), bulk.locator('#bulk_edit').click()]);
		await settle(page);
	}, { mask });
});

test('trash a page, then restore it', async ({ browser }) => {
	await compare(browser, 'pages-trashed', async (page, base) => {
		await open(page, base);
		await row(page, 'Staff notes').hover();
		await row(page, 'Staff notes').locator('.trash a').click();
		await page.waitForURL(/trashed=1/);
		await settle(page);
	}, { mask });
	await compare(browser, 'pages-untrashed', async (page, base) => {
		await open(page, base, '&post_status=trash');
		await row(page, 'Staff notes').hover();
		await row(page, 'Staff notes').locator('.untrash a').click();
		await page.waitForURL(/untrashed=1/);
		await settle(page);
	}, { mask });
});

test('the page editor: parent and template, then the child page on the site', async ({ browser }) => {
	await compare(browser, 'pages-editor', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/post.php?post=41&action=edit`);
		await canvas(page).locator('.editor-post-title').waitFor();
		await page.getByRole('tab', { name: 'Page' }).click();
		await settle(page);
	}, { mask });
	for (const width of [1280, 375]) {
		await compare(browser, `pages-child-${width}`, async (page, base) => {
			await page.goto(`${base}/about/team/alumni/`);
			await page.waitForLoadState('load');
		}, { width });
	}
	await compare(browser, 'pages-no-title-template', async (page, base) => {
		await page.goto(`${base}/about/contact/welcome/`);
		await page.waitForLoadState('load');
	});
});

test('a new page with a parent, published from the editor', async ({ browser }) => {
	// A new page first offers the theme's page patterns.
	await compare(browser, 'pages-editor-patterns', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/post-new.php?post_type=page`);
		await page.locator('.editor-start-page-options__modal').waitFor();
		await page.waitForTimeout(2000);
	}, { mask });
	await compare(browser, 'pages-editor-new-child', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/post-new.php?post_type=page`);
		await page.locator('.editor-start-page-options__modal').waitFor();
		await page.getByRole('button', { name: 'Close' }).click();
		await canvas(page).locator('.editor-post-title').click();
		await page.keyboard.type('Board');
		await page.getByRole('tab', { name: 'Page' }).click();
		await page.getByRole('button', { name: 'Edit Parent' }).click();
		await page.getByRole('combobox', { name: 'Parent' }).fill('About');
		await page.getByRole('option', { name: 'About' }).click();
		await page.keyboard.press('Escape');
		await page.locator('button.editor-post-publish-panel__toggle').click();
		await page.locator('.editor-post-publish-panel__header-publish-button button').click();
		await page.locator('.post-publish-panel__postpublish').waitFor();
		await page.waitForTimeout(800);
	}, { mask: [...mask, '.post-publish-panel__postpublish-post-address input'] });
	await compare(browser, 'pages-new-child-on-site', async (page, base) => {
		await page.goto(`${base}/about/board/`);
		await page.waitForLoadState('load');
		await expect(page.locator('h1, h2').filter({ hasText: 'Board' }).first()).toBeVisible();
	});
});
