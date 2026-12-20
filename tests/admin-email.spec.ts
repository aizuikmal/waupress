// Login part 2: the administration email check after login, and the interim (session expired) login.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { getOption, setOption } from './sites';

test.setTimeout(90_000);
const mask = ['.wp-login-logo'];
const settle = (page: Page) => page.waitForTimeout(400);
const now = () => Math.floor(Date.now() / 1000);

// Make the check due, then log in as the administrator: lands on the verification screen.
async function loginWithCheckDue(page: Page, base: string) {
	setOption(base, 'admin_email_lifespan', '1');
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/action=confirm_admin_email/);
	await settle(page);
}

test('admin email check screen', async ({ browser }) => {
	await compare(browser, 'admin-email-check', loginWithCheckDue, { mask });
});

for (const [name, base] of [['reference', REF], ['ours', OURS]] as const) {
	test(`"Remind me later" then "The email is correct" (${name})`, async ({ page }) => {
		await loginWithCheckDue(page, base);
		// Back to wp-admin with ?admin_email_remind_later=1 (WP's dashboard then strips it from the address bar).
		const [res] = await Promise.all([page.waitForResponse(r => r.url().includes('admin_email_remind_later=1')), page.click('text=Remind me later')]);
		expect(res.url()).toBe(`${base}/wp-admin/?admin_email_remind_later=1`);
		expect(Number(getOption(base, 'admin_email_lifespan'))).toBeGreaterThan(now() + 2 * 86400);

		await page.context().clearCookies();
		await loginWithCheckDue(page, base);
		await page.click('#correct-admin-email');
		await expect(page).toHaveURL(`${base}/wp-admin/`);
		expect(Number(getOption(base, 'admin_email_lifespan'))).toBeGreaterThan(now() + 170 * 86400);
	});
}

test('interim login form', async ({ browser }) => {
	await compare(browser, 'interim-login', async (page, base) => { await page.goto(`${base}/wp-login.php?interim-login=1`); await settle(page); }, { mask });
});

test('interim login: wrong password', async ({ browser }) => {
	await compare(browser, 'interim-login-error', async (page, base) => {
		await page.goto(`${base}/wp-login.php?interim-login=1`);
		await page.fill('#user_login', 'resetme');
		await page.fill('#user_pass', 'wrong');
		await page.click('#wp-submit');
		await page.waitForLoadState('load');
		await settle(page);
	}, { mask });
});

test('interim login: success', async ({ browser }) => {
	await compare(browser, 'interim-login-success', async (page, base) => {
		await page.goto(`${base}/wp-login.php?interim-login=1`);
		await page.fill('#user_login', 'resetme');
		await page.fill('#user_pass', 'resetme-Pass-1');
		await page.click('#wp-submit');
		await page.waitForSelector('body.interim-login-success');
		await settle(page);
	}, { mask });
});
