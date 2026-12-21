// Feature 6: Media. Both sites hold the same uploads (tests/global-setup.ts imports tests/fixtures into the
// reference; tools/clone-ref.ts copies its files into our R2), so screenshots compare without masking data.
import { test, type Page } from '@playwright/test';
import { compare } from './compare';

test.setTimeout(120_000);
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`, { waitUntil: 'load' });
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.waitForTimeout(500);
}
const imagesLoaded = (page: Page, selector: string) =>
	page.waitForFunction(`[...document.querySelectorAll(${JSON.stringify(selector)})].every(i => i.complete)`);
// The grid fills itself from admin-ajax (query-attachments); wait for the thumbnails to load.
async function grid(page: Page, base: string, query = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/upload.php?mode=grid${query}`);
	await page.locator('.attachments-browser .attachment').first().waitFor();
	await imagesLoaded(page, '.attachment img');
	await settle(page);
}

test('media library grid', async ({ browser }) => {
	await compare(browser, 'media-grid', (page, base) => grid(page, base), { mask });
});

test('attachment details modal', async ({ browser }) => {
	await compare(browser, 'media-details', async (page, base) => {
		await grid(page, base);
		await page.locator('.attachment[data-id] .thumbnail').nth(1).click();
		await page.locator('.attachment-details .thumbnail img').waitFor();
		await imagesLoaded(page, '.attachment-details .thumbnail img');
		await settle(page);
	}, { mask });
});

test('media library list', async ({ browser }) => {
	await compare(browser, 'media-list', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/upload.php?mode=list`);
		await imagesLoaded(page, '.media-icon img');
		await settle(page);
	}, { mask });
});

test('add media file', async ({ browser }) => {
	await compare(browser, 'media-new', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/media-new.php`);
		await settle(page);
	}, { mask });
});

for (const [name, id] of [['media-edit-image', 32], ['media-edit-pdf', 35]] as const) {
	test(`edit media ${name}`, async ({ browser }) => {
		await compare(browser, name, async (page, base) => {
			await login(page, base);
			await page.goto(`${base}/wp-admin/post.php?post=${id}&action=edit`);
			await imagesLoaded(page, '.wp_attachment_image img');
			await settle(page);
		}, { mask });
	});
}
