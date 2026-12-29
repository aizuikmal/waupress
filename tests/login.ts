// Logging in through wp-login.php's form, the way the specs do before a screen: one helper for all of them.
import type { Page } from '@playwright/test';

// wp-login.php ends with wp_attempt_focus(): 200ms after its inline script runs, it focuses and selects #user_login (and
// empties #user_pass when the form comes back with a username). page.fill() focuses a field, selects it and then types into
// whatever has the focus: when that timer fires between the two (a busy machine: the 200ms drifts past 'load'), "admin" lands
// in #user_login, #user_pass stays empty, the browser's `required` check stops the submit, and the wait for wp-admin times out.
// So: wait until the timer has moved the focus, fill, check both values, then submit. A page that drops under load
// (chrome-error) gets one more try. Where it should land is matched on the path: a bare /wp-admin/ would also match the login
// screen itself when it comes back with ?redirect_to=…%2Fwp-admin%2F.
export async function login(page: Page, base: string, user = 'admin', pass = 'admin', to: RegExp | ((url: URL) => boolean) = url => url.pathname.includes('/wp-admin/')) {
	for (let attempt = 0; ; attempt++) {
		await page.goto(`${base}/wp-login.php`, { waitUntil: 'load' }).catch(() => {});
		await page.waitForFunction("document.activeElement && document.activeElement.id === 'user_login'", null, { timeout: 5_000 }).catch(() => {});
		for (let i = 0; i < 3; i++) {
			await page.fill('#user_login', user);
			await page.fill('#user_pass', pass);
			if ((await page.inputValue('#user_login')) === user && (await page.inputValue('#user_pass')) === pass) break;
		}
		await page.click('#wp-submit');
		if (await page.waitForURL(to, { timeout: 60_000 }).then(() => true, () => false)) return;
		if (attempt === 1) throw new Error(`${base}: the login as ${user} did not reach ${to} (at ${page.url()})`);
	}
}
