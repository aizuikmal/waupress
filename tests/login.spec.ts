// Feature 1: Login. Same steps on the reference and on ours; screenshots must match.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';

const mask = ['.wp-login-logo']; // brand logo differs on purpose
const settle = (page: Page) => page.waitForTimeout(400); // wp_attempt_focus runs after 200 ms

async function submit(page: Page, base: string, log: string, pwd: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', log);
	await page.fill('#user_pass', pwd);
	await Promise.all([page.waitForLoadState('load'), page.click('#wp-submit')]);
	await page.waitForURL(/wp-login\.php|wp-admin/);
	await settle(page);
}

test('login screen', async ({ browser }) => {
	await compare(browser, 'login-screen', async (page, base) => { await page.goto(`${base}/wp-login.php`); await settle(page); }, { mask });
});

test('wrong password', async ({ browser }) => {
	await compare(browser, 'login-wrong-password', (page, base) => submit(page, base, 'admin', 'bad'), { mask });
});

test('unknown user', async ({ browser }) => {
	await compare(browser, 'login-unknown-user', (page, base) => submit(page, base, 'nobody', 'x'), { mask });
});

test('wrong password by email', async ({ browser }) => {
	await compare(browser, 'login-wrong-email', (page, base) => submit(page, base, 'admin@example.com', 'bad'), { mask });
});

test('show password toggle', async ({ browser }) => {
	await compare(browser, 'login-show-password', async (page, base) => {
		await page.goto(`${base}/wp-login.php`);
		await page.fill('#user_pass', 'secret');
		await page.click('.wp-hide-pw');
		await settle(page);
	}, { mask });
});

test('lost password screen', async ({ browser }) => {
	await compare(browser, 'lost-password', async (page, base) => { await page.goto(`${base}/wp-login.php?action=lostpassword`); await settle(page); }, { mask });
});

test('logged out notice', async ({ browser }) => {
	await compare(browser, 'logged-out', async (page, base) => { await page.goto(`${base}/wp-login.php?loggedout=true`); await settle(page); }, { mask });
});

// Behaviour, not pixels: the dashboard itself is Feature 2.
for (const [name, base] of [['reference', REF], ['ours', OURS]] as const) {
	test(`log in, reach wp-admin, log out (${name})`, async ({ page }) => {
		await page.goto(`${base}/wp-admin/`);
		await expect(page).toHaveURL(/wp-login\.php\?redirect_to=.*reauth=1/);
		await page.fill('#user_login', 'admin');
		await page.fill('#user_pass', 'admin');
		await page.click('#wp-submit');
		await expect(page).toHaveURL(`${base}/wp-admin/`);
		const logout = await page.locator('a[href*="action=logout"]').first().getAttribute('href');
		await page.goto(logout!);
		await expect(page).toHaveURL(/loggedout=true/);
		await expect(page.locator('#login-message')).toHaveText('You are now logged out.');
		await page.goto(`${base}/wp-admin/`);
		await expect(page).toHaveURL(/wp-login\.php/);
	});
}
