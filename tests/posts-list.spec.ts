// Feature 3: the Posts list (edit.php). Both sites hold the same posts (tests/global-setup.ts),
// so screenshots compare without masking data.
import { expect, test, type Page } from '@playwright/test';
import { compare } from './compare';

test.setTimeout(120_000);
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou', '#tab-panel-overview'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function open(page: Page, base: string, query = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/edit.php${query}`);
	await settle(page);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.waitForTimeout(500);
}
const row = (page: Page, title: string) => page.locator('#the-list tr', { has: page.locator(`a.row-title:text-is("${title}"), strong > span:text-is("${title}")`) });

test('posts list', async ({ browser }) => {
	await compare(browser, 'posts-list', (page, base) => open(page, base), { mask });
});

for (const [name, query] of [
	['posts-drafts', '?post_status=draft&post_type=post'], ['posts-trash', '?post_status=trash&post_type=post'],
	['posts-sticky', '?post_type=post&show_sticky=1'], ['posts-mine', '?post_type=post&author=1'], ['posts-by-eddie', '?post_type=post&author=3'],
	['posts-tag', '?tag=travel'], ['posts-category', '?category_name=news'], ['posts-extended', '?mode=excerpt'], ['posts-compact', '?mode=list'],
]) {
	test(`view ${name}`, async ({ browser }) => {
		await compare(browser, name, (page, base) => open(page, base, query), { mask });
	});
}

test('search, then filter by month and category', async ({ browser }) => {
	await compare(browser, 'posts-search', async (page, base) => {
		await open(page, base);
		await page.fill('#post-search-input', 'morning notes');
		await page.click('#search-submit');
		await page.waitForURL(/s=morning/);
		await settle(page);
	}, { mask });
	await compare(browser, 'posts-filtered', async (page, base) => {
		await open(page, base);
		await page.selectOption('#filter-by-date', '202611');
		await page.selectOption('#cat', '2');
		await page.click('#post-query-submit');
		await page.waitForURL(/cat=2/);
		expect(page.url()).not.toContain('_wpnonce'); // WordPress drops the nonce fields from the URL
		await settle(page);
	}, { mask });
});

test('sort by title, page 2', async ({ browser }) => {
	await compare(browser, 'posts-sorted', async (page, base) => {
		await open(page, base);
		await page.click('#title a');
		await page.waitForURL(/orderby=title/);
		await settle(page);
	}, { mask });
	await compare(browser, 'posts-page-2', async (page, base) => {
		await open(page, base);
		await page.click('.tablenav.top .next-page');
		await page.waitForURL(/paged=2/);
		await settle(page);
	}, { mask });
});

test('Help, Screen Options, row actions on hover', async ({ browser }) => {
	await compare(browser, 'posts-help', async (page, base) => { await open(page, base); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
	await compare(browser, 'posts-screen-options', async (page, base) => { await open(page, base); await page.click('#show-settings-link'); await page.waitForTimeout(600); }, { mask });
	await compare(browser, 'posts-row-hover', async (page, base) => { await open(page, base); await row(page, 'Monsoon notes').hover(); await page.waitForTimeout(300); }, { mask });
});

test('Screen Options: hide a column, 5 per page, kept after reload', async ({ browser }) => {
	await compare(browser, 'posts-screen-options-saved', async (page, base) => {
		await open(page, base);
		await page.click('#show-settings-link');
		await page.uncheck('#tags-hide');
		await page.fill('#edit_post_per_page', '5');
		await Promise.all([page.waitForNavigation(), page.click('#screen-options-apply')]);
		await page.reload();
		await expect(page.locator('#the-list tr')).toHaveCount(5);
		await expect(page.locator('th#tags')).toBeHidden();
		await settle(page);
		// Back to the defaults for the next tests.
		await page.click('#show-settings-link');
		await page.check('#tags-hide');
		await page.fill('#edit_post_per_page', '20');
		await Promise.all([page.waitForNavigation(), page.click('#screen-options-apply')]);
		await page.waitForLoadState('load');
		await settle(page); // let the page's view transition finish
	}, { mask });
});

test('trash a post, Undo puts it back', async ({ browser }) => {
	await compare(browser, 'posts-trashed', async (page, base) => {
		await open(page, base);
		await row(page, 'Monsoon notes').hover();
		await row(page, 'Monsoon notes').locator('.trash a').click();
		await page.waitForURL(/trashed=1/);
		await settle(page);
	}, { mask });
	await compare(browser, 'posts-undo', async (page, base) => {
		await open(page, base);
		await row(page, 'Harbour lights').hover();
		await row(page, 'Harbour lights').locator('.trash a').click();
		await page.waitForURL(/trashed=1/);
		await page.click('#message a:text("Undo")');
		await page.waitForURL(/untrashed=1/);
		await expect(row(page, 'Harbour lights')).toBeVisible(); // published again, not a draft
		await settle(page);
	}, { mask });
});

test('bulk: trash two, restore one, delete one, empty the Trash', async ({ browser }) => {
	await compare(browser, 'posts-bulk-trashed', async (page, base) => {
		await open(page, base);
		for (const t of ['Old photographs', 'Lantern walk']) await row(page, t).locator('input[type=checkbox]').check();
		await page.selectOption('#bulk-action-selector-top', 'trash');
		await page.click('#doaction');
		await page.waitForURL(/trashed=2/);
		await settle(page);
	}, { mask });
	await compare(browser, 'posts-restored', async (page, base) => {
		await open(page, base, '?post_status=trash&post_type=post');
		await row(page, 'Old photographs').hover();
		await row(page, 'Old photographs').locator('.untrash a').click();
		await page.waitForURL(/untrashed=1/);
		await settle(page);
	}, { mask });
	await compare(browser, 'posts-deleted', async (page, base) => {
		await open(page, base, '?post_status=trash&post_type=post');
		page.once('dialog', d => d.accept());
		await row(page, 'Lantern walk').hover();
		await row(page, 'Lantern walk').locator('.delete a').click();
		await page.waitForURL(/deleted=1/);
		await settle(page);
	}, { mask });
	await compare(browser, 'posts-trash-emptied', async (page, base) => {
		await open(page, base, '?post_status=trash&post_type=post');
		await page.click('#delete_all');
		await page.waitForURL(/deleted=/);
		await settle(page);
	}, { mask });
});

test('Quick Edit: open, change title, slug, category, tags, status, save', async ({ browser }) => {
	// Opened on a search for the post: posts other specs leave behind would push it off the first page.
	await compare(browser, 'posts-quick-edit-open', async (page, base) => {
		await open(page, base, '?s=Garden+diary');
		await row(page, 'Garden diary').hover();
		await row(page, 'Garden diary').locator('button.editinline').click();
		await page.waitForSelector('tr.inline-editor');
		await page.waitForTimeout(400);
	}, { mask });
	await compare(browser, 'posts-quick-edit-saved', async (page, base) => {
		await open(page, base, '?s=Garden+diary');
		await row(page, 'Garden diary').hover();
		await row(page, 'Garden diary').locator('button.editinline').click();
		const editor = page.locator('tr.inline-editor');
		await editor.locator('input[name=post_title]').fill('Garden diary, revised');
		await editor.locator('input[name=post_name]').fill('garden-revised');
		await editor.locator('.cat-checklist input[value="3"]').check();
		await editor.locator('textarea[name="tax_input[post_tag]"]').fill('travel, garden');
		await editor.locator('select[name=_status]').selectOption('pending');
		await editor.locator('button.save').click();
		await expect(row(page, 'Garden diary, revised')).toBeVisible();
		await page.waitForTimeout(600);
		await settle(page);
	}, { mask });
	// The change is saved: after a reload the row still shows it.
	await compare(browser, 'posts-quick-edit-reloaded', async (page, base) => {
		await open(page, base, '?s=Garden+diary');
		await expect(row(page, 'Garden diary, revised')).toContainText('Pending');
	}, { mask });
});

test('Bulk Edit: two posts to Pending with comments closed', async ({ browser }) => {
	const pick = async (page: Page) => {
		for (const t of ['Tea at four', 'Kite festival']) await row(page, t).locator('input[type=checkbox]').check();
		await page.selectOption('#bulk-action-selector-top', 'edit');
		await page.click('#doaction');
		await page.waitForSelector('#bulk-edit.inline-editor');
		await page.waitForTimeout(400);
	};
	await compare(browser, 'posts-bulk-edit-open', async (page, base) => { await open(page, base); await pick(page); }, { mask });
	await compare(browser, 'posts-bulk-edited', async (page, base) => {
		await open(page, base);
		await pick(page);
		await page.selectOption('#bulk-edit select[name=_status]', 'pending');
		await page.selectOption('#bulk-edit select[name=comment_status]', 'closed');
		await page.click('#bulk_edit');
		await page.waitForURL(/updated=2/);
		await settle(page);
	}, { mask });
});
