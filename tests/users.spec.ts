// Feature 8: Users (users.php, user-new.php, profile.php, user-edit.php). Both sites hold the same users
// (tests/global-setup.ts, plus the ones the login and register specs add); each test changes them alike.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { lastMail, normalizeMail } from './sites';

test.setTimeout(240_000);
test.use({ actionTimeout: 30_000 });
// The register spec's user is named after the time it ran, so it differs per site.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou', 'tr#user-4 .column-username strong', 'tr#user-4 .column-email', '.reg-user'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function open(page: Page, base: string, path = '/wp-admin/users.php') {
	await login(page, base);
	await page.goto(base + path);
	await settle(page);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	// Avatars come from Gravatar: wait until they are in.
	await page.waitForFunction('[...document.images].filter(i => i.loading !== "lazy" || i.getBoundingClientRect().top < innerHeight).every(i => i.complete)', null, { timeout: 15_000 }).catch(() => {});
	await page.waitForTimeout(500);
}
const row = (page: Page, login: string) => page.locator('#the-list tr', { has: page.locator(`.column-username strong a:text-is("${login}")`) });

test('users list: views, search, sort, Help, hover', async ({ browser }) => {
	await compare(browser, 'users-list', (page, base) => open(page, base), { mask });
	await compare(browser, 'users-subscribers', (page, base) => open(page, base, '/wp-admin/users.php?role=subscriber'), { mask });
	await compare(browser, 'users-by-email', (page, base) => open(page, base, '/wp-admin/users.php?orderby=email&order=desc'), { mask });
	await compare(browser, 'users-search', async (page, base) => {
		await open(page, base);
		await page.fill('#user-search-input', 'edd');
		await page.click('#search-submit');
		await page.waitForURL(/s=edd/);
		await settle(page);
	}, { mask });
	await compare(browser, 'users-help', async (page, base) => { await open(page, base); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
	await compare(browser, 'users-row-hover', async (page, base) => { await open(page, base); await row(page, 'eddie').hover(); await page.waitForTimeout(300); }, { mask });
});

test('change a role, then send a password reset', async ({ browser }) => {
	await compare(browser, 'users-role-changed', async (page, base) => {
		await open(page, base);
		await row(page, 'resetme').locator('input[type=checkbox]').check();
		await page.selectOption('#new_role', 'author');
		await Promise.all([page.waitForURL(/update=promote/), page.click('#changeit')]);
		await settle(page);
	}, { mask });
	const since = new Date();
	await compare(browser, 'users-reset-sent', async (page, base) => {
		await open(page, base);
		await row(page, 'resetme').hover();
		await Promise.all([page.waitForURL(/update=resetpassword/), row(page, 'resetme').locator('.resetpassword a').click()]);
		await settle(page);
	}, { mask });
	const [ref, ours] = [await lastMail('resetme@example.com', REF, since), await lastMail('resetme@example.com', OURS, since)];
	expect(normalizeMail(ours, OURS)).toEqual(normalizeMail(ref, REF));
});

test('delete a user: their posts go to another user', async ({ browser }) => {
	await compare(browser, 'users-delete-confirm', async (page, base) => {
		await open(page, base);
		await row(page, 'eddie').hover();
		await row(page, 'eddie').locator('.delete a').click();
		await page.waitForURL(/action=delete/);
		await settle(page);
	}, { mask });
	await compare(browser, 'users-delete-many', async (page, base) => {
		await open(page, base);
		for (const login of ['admin', 'eddie', 'resetme']) await row(page, login).locator('input[type=checkbox]').check();
		await page.selectOption('#bulk-action-selector-top', 'delete');
		await page.click('#doaction');
		await page.waitForURL(/action=delete/);
		await settle(page);
	}, { mask });
	await compare(browser, 'users-deleted', async (page, base) => {
		await open(page, base);
		await row(page, 'eddie').hover();
		await row(page, 'eddie').locator('.delete a').click();
		await page.waitForURL(/action=delete/);
		await page.check('#reassign_option_3');
		await page.selectOption('#reassign_user_3', '1');
		await Promise.all([page.waitForURL(/update=del/), page.click('#submit')]);
		await settle(page);
	}, { mask });
	// Eddie's posts are admin's now.
	await compare(browser, 'users-posts-reassigned', (page, base) => open(page, base, '/wp-admin/edit.php?author=1'), { mask });
});
