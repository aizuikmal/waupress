// Feature 10c: Divi's public site (no builder content yet), side by side with Divi on the reference: the blog, a post
// with its comments, a page, the archives, search, 404 and a protected post, logged out and in. Ipsum is put back.
import { test, type Browser, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
// The toolbar logo (our brand).
const mask = ['#wp-admin-bar-wp-logo'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// Activate a theme from the Themes screen on both sites, unless it is active (no screenshot).
async function activate(browser: Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await login(page, base);
		await page.goto(`${base}/wp-admin/themes.php`);
		const link = page.locator(`.theme:has(#${slug}-name) a.activate`);
		if (await link.count()) { // none when it is the active theme already
			await page.goto(await link.getAttribute('href') ?? '');
			// Divi sends the reference on to its onboarding screen (not ported: Feature 10 leaves onboarding out).
			await page.waitForURL(/themes\.php|page=et_onboarding/);
		}
		await context.close();
	}
}
async function view(page: Page, url: string) {
	await page.goto(url);
	await page.waitForLoadState('load');
	await page.waitForFunction('[...document.images].every(i => i.complete)', null, { timeout: 5_000 }).catch(() => {});
	await page.waitForTimeout(500);
}

const PAGES: [string, string][] = [
	['divi-home', '/'], ['divi-home-page-2', '/page/2/'], ['divi-single', '/2026/10/04/a-walk-in-the-park/'], ['divi-single-hello', '/2026/12/21/hello-world/'],
	['divi-protected', '/2026/12/14/members-only/'], ['divi-page', '/about/'], ['divi-child-page', '/about/team/'], ['divi-category', '/category/uncategorized/'],
	['divi-tag', '/tag/travel/'], ['divi-author', '/author/admin/'], ['divi-month', '/2026/11/'], ['divi-search', '/?s=coffee'], ['divi-search-none', '/?s=zzzz'],
	['divi-404', '/missing/'],
];

test('Divi: the public site, logged out and logged in', async ({ browser }) => {
	// Divi empties et-cache when another theme takes over, so both sites start from none; its first view after that
	// only makes the folder (it generates nothing), so each site is viewed once before the comparisons.
	await activate(browser, 'Divi');
	await activate(browser, 'ipsum');
	await activate(browser, 'Divi');
	try {
		for (const base of [REF, OURS]) await fetch(`${base}/`);
		for (const [name, path] of PAGES) await compare(browser, name, (page, base) => view(page, base + path));
		await compare(browser, 'divi-home-phone', (page, base) => view(page, `${base}/`), { width: 375 });
		await compare(browser, 'divi-single-phone', (page, base) => view(page, `${base}/2026/10/04/a-walk-in-the-park/`), { width: 375 });
		for (const [name, path] of [['divi-home-admin', '/'], ['divi-single-admin', '/2026/10/04/a-walk-in-the-park/'], ['divi-page-admin', '/about/']]) {
			await compare(browser, name, async (page, base) => { await login(page, base); await view(page, base + path); }, { mask });
		}
	} finally {
		await activate(browser, 'ipsum');
	}
});
