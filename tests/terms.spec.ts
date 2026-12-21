// Feature 7: Categories and Tags (edit-tags.php, term.php) and their ajax actions. Both sites hold the same
// terms (tests/global-setup.ts); each test changes them the same way on both.
import { expect, test, type Page } from '@playwright/test';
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
async function open(page: Page, base: string, taxonomy = 'category', query = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/edit-tags.php?taxonomy=${taxonomy}${query}`);
	await settle(page);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.evaluate('document.activeElement && document.activeElement.blur()');
	await page.waitForTimeout(500);
}
const row = (page: Page, name: string) => page.locator('#the-list tr', { has: page.locator(`.hidden .name:text-is("${name}")`) });

test('Categories and Tags', async ({ browser }) => {
	await compare(browser, 'terms-categories', (page, base) => open(page, base), { mask });
	await compare(browser, 'terms-tags', (page, base) => open(page, base, 'post_tag'), { mask });
	await compare(browser, 'terms-help', async (page, base) => { await open(page, base); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
	await compare(browser, 'terms-row-hover', async (page, base) => { await open(page, base); await row(page, 'Uncategorized').hover(); await page.waitForTimeout(300); }, { mask });
});

test('search, sort by count', async ({ browser }) => {
	await compare(browser, 'terms-search', async (page, base) => {
		await open(page, base);
		await page.fill('#tag-search-input', 'up');
		await page.click('#search-submit');
		await page.waitForURL(/s=up/);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-by-count', async (page, base) => {
		await open(page, base);
		await page.click('#posts a');
		await page.waitForURL(/orderby=count/);
		await settle(page);
	}, { mask });
});

test('add a category without a reload, then a duplicate', async ({ browser }) => {
	await compare(browser, 'terms-added', async (page, base) => {
		await open(page, base);
		await page.fill('#tag-name', 'Local news');
		await page.selectOption('#parent', { label: 'News' });
		await page.fill('#tag-description', 'Stories from town.');
		await page.click('#submit');
		await expect(row(page, 'Local news')).toBeVisible();
		await page.waitForTimeout(600);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-added-reloaded', (page, base) => open(page, base), { mask });
	await compare(browser, 'terms-add-error', async (page, base) => {
		await open(page, base);
		await page.fill('#tag-name', 'Reviews');
		await page.click('#submit');
		await page.locator('#ajax-response .notice-error, #ajax-response .error').waitFor();
		await settle(page);
	}, { mask });
});

test('add a tag', async ({ browser }) => {
	await compare(browser, 'terms-tag-added', async (page, base) => {
		await open(page, base, 'post_tag');
		await page.fill('#tag-name', 'Night sky');
		await page.click('#submit');
		await expect(row(page, 'Night sky')).toBeVisible();
		await page.waitForTimeout(600);
		await settle(page);
	}, { mask });
});

test('Quick Edit a name and slug', async ({ browser }) => {
	await compare(browser, 'terms-quick-edit-open', async (page, base) => {
		await open(page, base);
		await row(page, 'Events').hover();
		await row(page, 'Events').locator('button.editinline').click();
		await page.locator('#the-list tr.inline-editor').waitFor();
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-quick-edited', async (page, base) => {
		await open(page, base);
		await row(page, 'Events').hover();
		await row(page, 'Events').locator('button.editinline').click();
		const editor = page.locator('#the-list tr.inline-editor');
		await editor.locator('input[name="name"]').fill('Happenings');
		await editor.locator('input[name="slug"]').fill('happenings');
		await editor.locator('button.save').click();
		await expect(row(page, 'Happenings')).toBeVisible();
		await page.waitForTimeout(600);
		await settle(page);
	}, { mask });
});

test('Edit Category: update, then the notice links back', async ({ browser }) => {
	await compare(browser, 'terms-edit-category', async (page, base) => {
		await open(page, base);
		await row(page, 'Reviews').locator('a.row-title').click();
		await page.waitForURL(/term\.php/);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-edit-tag', async (page, base) => {
		await open(page, base, 'post_tag');
		await row(page, 'coffee').locator('a.row-title').click();
		await page.waitForURL(/term\.php/);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-category-updated', async (page, base) => {
		await open(page, base);
		await row(page, 'Reviews').locator('a.row-title').click();
		await page.waitForURL(/term\.php/);
		await page.fill('#name', 'Reviews and notes');
		await page.fill('#description', 'What we thought.');
		await page.selectOption('#parent', { label: 'Happenings' });
		await Promise.all([page.waitForURL(/message=3/), page.click('.edit-tag-actions input[type=submit]')]);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-back-to-list', async (page, base) => {
		await open(page, base);
		await row(page, 'Reviews and notes').locator('a.row-title').click();
		await page.waitForURL(/term\.php/);
		await Promise.all([page.waitForURL(/message=3/), page.click('.edit-tag-actions input[type=submit]')]);
		await page.click('#message a');
		await page.waitForURL(/edit-tags\.php/);
		await settle(page);
	}, { mask });
});

test('delete: one row, from Edit Tag, then in bulk', async ({ browser }) => {
	await compare(browser, 'terms-row-deleted', async (page, base) => {
		await open(page, base, 'post_tag');
		page.once('dialog', d => d.accept());
		await row(page, 'sunrise').hover();
		await row(page, 'sunrise').locator('.delete a').click();
		await expect(row(page, 'sunrise')).toHaveCount(0);
		await page.waitForTimeout(600);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-deleted-from-edit', async (page, base) => {
		await open(page, base, 'post_tag');
		await row(page, 'Night sky').locator('a.row-title').click();
		await page.waitForURL(/term\.php/);
		page.once('dialog', d => d.accept());
		// It goes back to term.php without a tag_ID, which sends it on to the list (the notice is lost on the way).
		await Promise.all([page.waitForURL(/edit-tags\.php\?taxonomy=post_tag$/), page.click('#delete-link a')]);
		await settle(page);
	}, { mask });
	await compare(browser, 'terms-bulk-deleted', async (page, base) => {
		await open(page, base);
		for (const n of ['Happenings', 'Local news']) await row(page, n).locator('input[type=checkbox]').check();
		await page.selectOption('#bulk-action-selector-top', 'delete');
		await Promise.all([page.waitForURL(/message=6/), page.click('#doaction')]);
		await settle(page);
	}, { mask });
	// Posts only in a deleted category went to Uncategorized; the counts show it.
	await compare(browser, 'terms-after-deletes', (page, base) => open(page, base), { mask });
});
