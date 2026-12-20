// Login part 2: lost and reset password. Same steps on the reference and on ours.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { d1, lastMail, mailLink, normalizeMail, sql, wpcli } from './sites';

test.setTimeout(90_000);
const mask = ['.wp-login-logo'];
const settle = (page: Page) => page.waitForTimeout(400);
const EMAIL = 'resetme@example.com', PASS = 'resetme-Pass-1';

async function requestReset(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php?action=lostpassword`);
	await page.fill('#user_login', 'resetme');
	await page.click('#wp-submit');
	await page.waitForURL(/checkemail=confirm/);
}

// Ask for a reset and open the link from the email: lands on the "Reset Password" form.
async function openResetForm(page: Page, base: string) {
	const since = new Date();
	await requestReset(page, base);
	await page.goto(mailLink(await lastMail(EMAIL, base, since)));
	await page.waitForURL(/action=rp/);
	await settle(page);
}

test('lost password: unknown user', async ({ browser }) => {
	await compare(browser, 'lost-password-unknown', async (page, base) => {
		await page.goto(`${base}/wp-login.php?action=lostpassword`);
		await page.fill('#user_login', 'nobody');
		await page.click('#wp-submit');
		await settle(page);
	}, { mask });
});

test('lost password: check your email', async ({ browser }) => {
	await compare(browser, 'lost-password-sent', async (page, base) => { await requestReset(page, base); await settle(page); }, { mask });
});

test('reset form', async ({ browser }) => {
	await compare(browser, 'reset-form', openResetForm, { mask: [...mask, '#pass1'] });
});

test('reset form: weak password', async ({ browser }) => {
	await compare(browser, 'reset-form-weak', async (page, base) => {
		await openResetForm(page, base);
		await page.fill('#pass1', 'abc');
		await settle(page);
	}, { mask });
});

test('password reset done, then log in with it', async ({ browser }) => {
	await compare(browser, 'reset-done', async (page, base) => {
		await openResetForm(page, base);
		const since = new Date();
		await page.fill('#pass1', PASS);
		await page.click('#wp-submit');
		await page.waitForSelector('.reset-pass a');
		await settle(page);
		expect((await lastMail('admin@example.com', 'resetme', since)).Subject).toBe('[WauPress Dev] Password Changed');
	}, { mask });
	for (const base of [REF, OURS]) {
		const page = await browser.newPage();
		await page.goto(`${base}/wp-login.php`);
		await page.fill('#user_login', 'resetme');
		await page.fill('#user_pass', PASS);
		await page.click('#wp-submit');
		await expect(page).toHaveURL(`${base}/wp-admin/profile.php`); // subscribers land on their profile
		await page.close();
	}
});

test('invalid reset link', async ({ browser }) => {
	await compare(browser, 'reset-invalid-key', async (page, base) => {
		await page.goto(`${base}/wp-login.php?action=rp&key=wrongkey&login=resetme`);
		await page.waitForURL(/error=invalidkey/);
		await settle(page);
	}, { mask });
});

test('expired reset link', async ({ browser }) => {
	await compare(browser, 'reset-expired-key', async (page, base) => {
		const since = new Date();
		await requestReset(page, base);
		const link = mailLink(await lastMail(EMAIL, base, since));
		// Make the key two days old (keys last one day).
		sql(base, base === REF
			? "UPDATE wp_users SET user_activation_key = CONCAT('1000:', SUBSTRING_INDEX(user_activation_key, ':', -1)) WHERE user_login = 'resetme'"
			: "UPDATE wp_users SET user_activation_key = '1000:' || substr(user_activation_key, instr(user_activation_key, ':') + 1) WHERE user_login = 'resetme'");
		await page.goto(link);
		await page.waitForURL(/error=expiredkey/);
		await settle(page);
	}, { mask });
});

test('reset emails read the same', async ({ page }) => {
	const mails = [];
	for (const base of [REF, OURS]) {
		const since = new Date();
		await requestReset(page, base);
		mails.push(normalizeMail(await lastMail(EMAIL, base, since), base));
	}
	expect(mails[1]).toEqual(mails[0]);
});

test('a reset key from either site works on the other', async ({ page }) => {
	// Ours makes the key, PHP checks it.
	let since = new Date();
	await requestReset(page, OURS);
	const ourKey = mailLink(await lastMail(EMAIL, OURS, since)).match(/key=(\w+)/)![1];
	const ourHash = String(d1("SELECT user_activation_key FROM wp_users WHERE user_login = 'resetme'")[0].user_activation_key);
	sql(REF, `UPDATE wp_users SET user_activation_key = '${ourHash}' WHERE user_login = 'resetme'`);
	wpcli('cache', 'flush');
	expect(wpcli('eval', `$u = check_password_reset_key('${ourKey}', 'resetme'); echo is_wp_error($u) ? $u->get_error_code() : $u->user_login;`)).toBe('resetme');

	// PHP makes the key, ours checks it: the link opens the form instead of bouncing to "invalid".
	since = new Date();
	await requestReset(page, REF);
	const refLink = mailLink(await lastMail(EMAIL, REF, since));
	const refHash = wpcli('eval', "echo get_user_by('login', 'resetme')->user_activation_key;");
	d1(`UPDATE wp_users SET user_activation_key = '${refHash}' WHERE user_login = 'resetme'`);
	await page.goto(refLink.replace(REF, OURS));
	await expect(page).toHaveURL(/action=rp&wp_lang=en_US$/);
	await expect(page.locator('#resetpassform')).toBeVisible();
});
