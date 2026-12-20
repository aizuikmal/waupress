// Login part 2: registration ("Anyone can register" off and on).
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { lastMail, mailLink, normalizeMail, setOption } from './sites';

test.setTimeout(90_000);
const mask = ['.wp-login-logo'];
const settle = (page: Page) => page.waitForTimeout(400);

async function register(page: Page, base: string, login: string, email: string) {
	await page.goto(`${base}/wp-login.php?action=register`);
	await page.fill('#user_login', login);
	await page.fill('#user_email', email);
	await page.click('#wp-submit');
	await page.waitForLoadState('load');
	await settle(page);
}

test('registration disabled', async ({ browser }) => {
	await compare(browser, 'register-disabled', async (page, base) => {
		await page.goto(`${base}/wp-login.php?action=register`);
		await page.waitForURL(/registration=disabled/);
		await settle(page);
	}, { mask });
});

test.describe('anyone can register', () => {
	test.beforeAll(() => { for (const base of [REF, OURS]) setOption(base, 'users_can_register', '1'); });
	test.afterAll(() => { for (const base of [REF, OURS]) setOption(base, 'users_can_register', '0'); });

	test('login screen shows Register', async ({ browser }) => {
		await compare(browser, 'login-with-register', async (page, base) => { await page.goto(`${base}/wp-login.php`); await settle(page); }, { mask });
	});

	test('lost password shows Register', async ({ browser }) => {
		await compare(browser, 'lost-password-with-register', async (page, base) => { await page.goto(`${base}/wp-login.php?action=lostpassword`); await settle(page); }, { mask });
	});

	test('register form', async ({ browser }) => {
		await compare(browser, 'register-form', async (page, base) => { await page.goto(`${base}/wp-login.php?action=register`); await settle(page); }, { mask });
	});

	test('register: empty fields', async ({ browser }) => {
		await compare(browser, 'register-empty', (page, base) => register(page, base, '', ''), { mask });
	});

	test('register: illegal username, bad email', async ({ browser }) => {
		await compare(browser, 'register-invalid', (page, base) => register(page, base, 'bad <name>!', 'notanemail'), { mask });
	});

	test('register: taken username and email', async ({ browser }) => {
		await compare(browser, 'register-taken', (page, base) => register(page, base, 'admin', 'admin@example.com'), { mask });
	});

	test('register, get the email, set a password, log in', async ({ browser }) => {
		const mails: Record<string, unknown>[] = [];
		await compare(browser, 'register-done', async (page, base) => {
			const login = `reg${Date.now()}`, email = `${login}@example.com`, since = new Date();
			await register(page, base, login, email);
			await expect(page).toHaveURL(/checkemail=registered/);
			const admin = await lastMail('admin@example.com', login, since);
			const user = await lastMail(email, base, since);
			mails.push({ admin: normalizeMail(admin, base).text.replaceAll(login, 'USER'), subject: admin.Subject,
				user: normalizeMail(user, base).text.replaceAll(login, 'USER'), userSubject: user.Subject });

			// Set a password from the email and log in with it (in a second tab; the screenshot is the "Registration complete" screen).
			const tab = await page.context().newPage();
			await tab.goto(mailLink(user));
			await settle(tab); // user-profile.js fills in a generated password first
			await tab.fill('#pass1', 'Reg-Pass-12345');
			await tab.click('#wp-submit');
			await tab.waitForSelector('.reset-pass a');
			await tab.goto(`${base}/wp-login.php`);
			await tab.fill('#user_login', login);
			await tab.fill('#user_pass', 'Reg-Pass-12345');
			await tab.click('#wp-submit');
			await expect(tab).toHaveURL(`${base}/wp-admin/profile.php`);
			await tab.close();
		}, { mask });
		expect(mails[1]).toEqual(mails[0]);
	});
});
