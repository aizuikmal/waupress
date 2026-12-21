// Feature 8: Users (users.php, user-new.php, profile.php, user-edit.php). Both sites hold the same users
// (tests/global-setup.ts, plus the ones the login and register specs add); each test changes them alike.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { lastMail, normalizeMail } from './sites';

test.setTimeout(600_000);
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
	await page.waitForFunction('[...document.images].filter(i => i.loading !== "lazy" || i.getBoundingClientRect().top < innerHeight).every(i => i.complete)', null, { timeout: 5_000 }).catch(() => {});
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

test('Add User: the errors, then a new editor who can log in', async ({ browser }) => {
	const pwmask = [...mask, '#pass1', '#pass-strength-result'];
	await compare(browser, 'users-new', (page, base) => open(page, base, '/wp-admin/user-new.php'), { mask: pwmask });
	await compare(browser, 'users-new-errors', async (page, base) => {
		await open(page, base, '/wp-admin/user-new.php');
		await page.fill('#user_login', 'eddie');
		await page.fill('#email', 'admin@example.com');
		await Promise.all([page.waitForLoadState('load'), page.click('#createusersub')]);
		await page.waitForURL(/user-new\.php/);
		await settle(page);
	}, { mask: pwmask });
	const since = new Date();
	await compare(browser, 'users-new-created', async (page, base) => {
		await open(page, base, '/wp-admin/user-new.php');
		await page.fill('#user_login', 'newbie');
		await page.fill('#email', 'newbie@example.com');
		await page.fill('#first_name', 'Nora');
		await page.fill('#last_name', 'Newbie');
		await page.fill('#pass1', 'Newbie-Pass-123!');
		await page.selectOption('#role', 'editor');
		await Promise.all([page.waitForURL(/update=add/), page.click('#createusersub')]);
		await settle(page);
	}, { mask });
	const [ref, ours] = [await lastMail('newbie@example.com', REF, since), await lastMail('newbie@example.com', OURS, since)];
	expect(normalizeMail(ours, OURS)).toEqual(normalizeMail(ref, REF));
	// The new user logs in with that password.
	await compare(browser, 'users-new-logs-in', async (page, base) => {
		await page.goto(`${base}/wp-login.php`);
		await page.fill('#user_login', 'newbie');
		await page.fill('#user_pass', 'Newbie-Pass-123!');
		await page.click('#wp-submit');
		await page.waitForURL(/wp-admin/);
		await settle(page);
	}, { mask: [...mask, '#dashboard_site_health', '#dashboard_primary'] });
});

test('Profile: names, colour scheme', async ({ browser }) => {
	await compare(browser, 'users-profile', (page, base) => open(page, base, '/wp-admin/profile.php'), { mask: [...mask, '#pass1'] });
	await compare(browser, 'users-profile-updated', async (page, base) => {
		await open(page, base, '/wp-admin/profile.php');
		await page.fill('#first_name', 'Ada');
		await page.fill('#last_name', 'Admin');
		await page.fill('#description', 'Runs the site.');
		await Promise.all([page.waitForURL(/updated=1/), page.click('#submit')]);
		await page.selectOption('#display_name', 'Ada Admin');
		await Promise.all([page.waitForURL(/updated=1/), page.click('#submit')]);
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
	await compare(browser, 'users-colour-scheme', async (page, base) => {
		await open(page, base, '/wp-admin/profile.php');
		await Promise.all([page.waitForResponse(r => r.url().includes('admin-ajax.php')), page.click('label[for="admin_color_ocean"]')]);
		await page.reload();
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
	await compare(browser, 'users-colour-scheme-back', async (page, base) => {
		await open(page, base, '/wp-admin/profile.php');
		await Promise.all([page.waitForResponse(r => r.url().includes('admin-ajax.php')), page.click('label[for="admin_color_modern"]')]);
		await page.reload();
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
});

test('Profile: an email change waits for the link mailed to the new address', async ({ browser }) => {
	const since = new Date();
	await compare(browser, 'users-email-pending', async (page, base) => {
		await open(page, base, '/wp-admin/profile.php');
		await page.fill('#email', 'ada@example.com');
		await Promise.all([page.waitForURL(/updated=1/), page.click('#submit')]);
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
	const mails: Record<string, string> = {};
	for (const base of [REF, OURS]) {
		const mail = await lastMail('ada@example.com', base, since);
		mails[base] = mail.Text.match(/http\S+newuseremail=\w+/)![0];
		expect(normalizeMail(mail, base).text.replace(/newuseremail=\w+/, 'newuseremail=HASH')).toEqual(normalizeMail(await lastMail('ada@example.com', REF, since), REF).text.replace(/newuseremail=\w+/, 'newuseremail=HASH'));
	}
	await compare(browser, 'users-email-confirmed', async (page, base) => {
		await login(page, base);
		// It lands on profile.php?updated=true; the admin canonical script then drops "updated" from the address bar.
		await page.goto(mails[base]);
		await expect(page.locator('#message')).toContainText('Profile updated.');
		await expect(page.locator('#email')).toHaveValue('ada@example.com');
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
	// Back to admin@example.com: a second change and its link.
	const again = new Date();
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, base, '/wp-admin/profile.php');
		await page.fill('#email', 'admin@example.com');
		await Promise.all([page.waitForURL(/updated=1/), page.click('#submit')]);
		await page.goto((await lastMail('admin@example.com', base, again)).Text.match(/http\S+newuseremail=\w+/)![0]);
		await expect(page.locator('#email')).toHaveValue('admin@example.com');
		await context.close();
	}
});

test('Edit User: role and nickname, send a reset link, log them out', async ({ browser }) => {
	await compare(browser, 'users-edit', (page, base) => open(page, base, '/wp-admin/user-edit.php?user_id=2&wp_http_referer=%2Fwp-admin%2Fusers.php'), { mask: [...mask, '#pass1'] });
	await compare(browser, 'users-edit-updated', async (page, base) => {
		await open(page, base, '/wp-admin/user-edit.php?user_id=2&wp_http_referer=%2Fwp-admin%2Fusers.php');
		await page.selectOption('#role', 'contributor');
		await page.fill('#nickname', 'Reset Me');
		await Promise.all([page.waitForURL(/updated=1/), page.click('#submit')]);
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
	await compare(browser, 'users-edit-reset-link', async (page, base) => {
		await open(page, base, '/wp-admin/user-edit.php?user_id=2');
		await Promise.all([page.waitForResponse(r => r.url().includes('admin-ajax.php')), page.click('#generate-reset-link')]);
		await page.waitForTimeout(500);
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
	await compare(browser, 'users-edit-logged-out', async (page, base) => {
		await open(page, base, '/wp-admin/user-edit.php?user_id=4');
		const button = page.locator('#destroy-sessions');
		if (await button.count()) {
			await Promise.all([page.waitForResponse(r => r.url().includes('admin-ajax.php')), button.click()]);
			await page.waitForTimeout(500);
		}
		await settle(page);
	}, { mask: [...mask, '#pass1'] });
});
