// Feature 5: the public site (the Ipsum block theme) next to WordPress's, page by page.
// Both sites start with the same posts, comments and navigation menu (tests/global-setup.ts).
import { expect, test, type Page } from '@playwright/test';
import { compare } from './compare';

test.setTimeout(180_000);
const PAGES: [string, string][] = [
	['front-home', '/'], ['front-page-2', '/page/2/'], ['front-single', '/2026/10/04/a-walk-in-the-park/'], ['front-page', '/sample-page/'],
	['front-category', '/category/news/'], ['front-tag', '/tag/coffee/'], ['front-author', '/author/admin/'], ['front-month', '/2026/12/'],
	['front-search', '/?s=coffee'], ['front-search-none', '/?s=zzzz'], ['front-404', '/missing/'], ['front-password', '/2026/12/14/members-only/'],
];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}

// After load: the web fonts, then the text measured again with them. Fit-text headings size themselves on a resize
// (ResizeObserver) and may have measured before the fonts came: a 1px nudge of the window makes them measure again.
async function view(page: Page, url: string) {
	await page.goto(url);
	await page.evaluate('document.fonts.ready');
	// (twice: under load the first re-measure can still land 1px short, on either site — 91px for 92px on the 404 heading)
	const size = page.viewportSize()!;
	for (let i = 0; i < 2; i++) {
		await page.setViewportSize({ width: size.width + 1, height: size.height });
		await page.setViewportSize(size);
		await page.waitForTimeout(500);
	}
}

test('every kind of page', async ({ browser }) => {
	for (const [name, path] of PAGES) await compare(browser, name, (page, base) => view(page, base + path));
});

test('at phone width, and the navigation overlay', async ({ browser }) => {
	await compare(browser, 'front-home-phone', async (page, base) => { await page.goto(base + '/'); }, { width: 375 });
	await compare(browser, 'front-single-phone', async (page, base) => { await page.goto(base + '/2026/10/04/a-walk-in-the-park/'); }, { width: 375 });
	await compare(browser, 'front-menu-open', async (page, base) => {
		await page.goto(base + '/');
		await page.getByRole('button', { name: 'Open menu' }).first().click();
		await page.locator('.wp-block-navigation__responsive-container.is-menu-open').first().waitFor();
		await page.waitForTimeout(400);
	}, { width: 375 });
});

test('unlock a password-protected post', async ({ browser }) => {
	await compare(browser, 'front-password-unlocked', async (page, base) => {
		await page.goto(base + '/2026/12/14/members-only/');
		await page.locator('input[name="post_password"]').fill('secret');
		await page.locator('.post-password-form input[type="submit"]').click();
		await expect(page.locator('.post-password-form')).toHaveCount(0);
		await page.waitForLoadState('load');
		await page.waitForTimeout(500); // let the page's view transition finish
	});
});

test('post a comment: the error page, then awaiting moderation', async ({ browser }) => {
	await compare(browser, 'front-comment-error', async (page, base) => {
		await page.goto(base + '/2026/10/04/a-walk-in-the-park/');
		await page.locator('#comment').fill('No name given.');
		await page.locator('#commentform').evaluate(f => { (f as unknown as { noValidate: boolean }).noValidate = true; }); // let the server check the fields
		await page.locator('#submit').click();
		await page.waitForLoadState();
	});
	await compare(browser, 'front-comment-posted', async (page, base) => {
		await page.goto(base + '/2026/10/04/a-walk-in-the-park/');
		await page.locator('#comment').fill('Hello from a visitor.');
		await page.locator('#author').fill('Dana');
		await page.locator('#email').fill('dana@example.com');
		await page.locator('#submit').click();
		await page.locator('.comment-awaiting-moderation').waitFor();
		await page.waitForLoadState('load');
		await page.waitForTimeout(500); // let the page's view transition finish
	});
});

test('logged in: the toolbar, a draft preview', async ({ browser }) => {
	await compare(browser, 'front-logged-in', async (page, base) => { await login(page, base); await page.goto(base + '/'); }, { mask: ['#wp-admin-bar-wp-logo'] });
	await compare(browser, 'front-preview', async (page, base) => {
		await login(page, base);
		await page.goto(base + '/wp-admin/edit.php?post_status=draft');
		const href = await page.locator('#the-list tr', { hasText: 'Draft about kites' }).locator('.view a').getAttribute('href');
		await page.goto(href!);
	}, { mask: ['#wp-admin-bar-wp-logo'] });
});
