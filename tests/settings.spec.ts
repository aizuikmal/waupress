// Feature 8: the Settings screens (options-*.php, options.php) and what saving them does to the site.
// Every test puts the defaults back, so the specs after this one see the usual site.
import { expect, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { lastMail, normalizeMail } from './sites';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000 });
// Times and dates that move while the test runs, and the random strings Writing suggests.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou', '#utc-time', '#local-time', '.format-i18n', '.example', '.timezone-info', 'kbd', '#permalink-day-name', '#permalink-month-name'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function open(page: Page, base: string, screen: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/${screen}`);
	await settle(page);
}
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.waitForFunction('[...document.images].filter(i => i.loading !== "lazy" || i.getBoundingClientRect().top < innerHeight).every(i => i.complete)', null, { timeout: 5_000 }).catch(() => {});
	await page.waitForTimeout(500);
}
async function save(page: Page) {
	await Promise.all([page.waitForURL(/settings-updated=true/), page.click('#submit')]);
	await settle(page);
}
// Set options through the screen itself on both sites (no screenshot): used to put defaults back.
async function set(browser: import('@playwright/test').Browser, screen: string, fill: (page: Page) => Promise<void>) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, base, screen);
		await fill(page);
		await save(page);
		await context.close();
	}
}

test('every Settings screen', async ({ browser }) => {
	for (const screen of ['general', 'writing', 'reading', 'discussion', 'media', 'permalink', 'privacy']) {
		await compare(browser, `settings-${screen}`, (page, base) => open(page, base, `options-${screen}.php`), { mask });
	}
	await compare(browser, 'settings-help', async (page, base) => { await open(page, base, 'options-permalink.php'); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
});

test('General: save, a bad URL, a city timezone', async ({ browser }) => {
	await compare(browser, 'settings-general-saved', async (page, base) => {
		await open(page, base, 'options-general.php');
		await page.fill('#blogdescription', 'Notes from the harbour');
		await page.check('#date_format_custom_radio');
		await page.fill('#date_format_custom', 'j F Y');
		await page.selectOption('#timezone_string', 'UTC+8');
		await page.selectOption('#start_of_week', '0');
		await save(page);
	}, { mask });
	// The new tagline and date format on the site.
	await compare(browser, 'settings-general-on-site', async (page, base) => {
		await page.goto(`${base}/2026/10/04/a-walk-in-the-park/`);
		await page.waitForLoadState('load');
	});
	await compare(browser, 'settings-general-bad-url', async (page, base) => {
		await open(page, base, 'options-general.php');
		await page.fill('#home', 'not-a-url');
		await save(page);
	}, { mask });
	await compare(browser, 'settings-general-city', async (page, base) => {
		await open(page, base, 'options-general.php');
		await page.selectOption('#timezone_string', 'Asia/Kuala_Lumpur');
		await save(page);
	}, { mask });
	await set(browser, 'options-general.php', async page => {
		await page.fill('#blogdescription', '');
		await page.check('input[name="date_format"][value="F j, Y"]');
		await page.selectOption('#timezone_string', 'UTC+0');
		await page.selectOption('#start_of_week', '1');
	});
});

test('General: a new admin email waits for its confirmation link', async ({ browser }) => {
	const since = new Date();
	await compare(browser, 'settings-admin-email-pending', async (page, base) => {
		await open(page, base, 'options-general.php');
		await page.fill('#new_admin_email', 'owner@example.com');
		await save(page);
	}, { mask });
	const links: Record<string, string> = {};
	for (const base of [REF, OURS]) {
		const mail = await lastMail('owner@example.com', base, since);
		links[base] = mail.Text.match(/http\S+adminhash=\w+/)![0];
		expect(normalizeMail(mail, base).text.replace(/adminhash=\w+/, 'adminhash=HASH')).toEqual(normalizeMail(await lastMail('owner@example.com', REF, since), REF).text.replace(/adminhash=\w+/, 'adminhash=HASH'));
	}
	await compare(browser, 'settings-admin-email-confirmed', async (page, base) => {
		await login(page, base);
		await page.goto(links[base]);
		await expect(page.locator('#new_admin_email')).toHaveValue('owner@example.com');
		await settle(page);
	}, { mask });
	// Back to admin@example.com, confirmed the same way.
	const again = new Date();
	await set(browser, 'options-general.php', async page => { await page.fill('#new_admin_email', 'admin@example.com'); });
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await login(page, base);
		await page.goto((await lastMail('admin@example.com', base, again)).Text.match(/http\S+adminhash=\w+/)![0]);
		await expect(page.locator('#new_admin_email')).toHaveValue('admin@example.com');
		await context.close();
	}
});

test('Reading: a static front page and a posts page, fewer posts per page', async ({ browser }) => {
	await compare(browser, 'settings-reading-static', async (page, base) => {
		await open(page, base, 'options-reading.php');
		await page.check('input[name="show_on_front"][value="page"]');
		await page.selectOption('#page_on_front', { label: 'About' });
		await page.selectOption('#page_for_posts', { label: 'Contact' });
		await page.fill('#posts_per_page', '3');
		await save(page);
	}, { mask });
	await compare(browser, 'settings-front-page', async (page, base) => { await page.goto(`${base}/`); await page.waitForLoadState('load'); });
	await compare(browser, 'settings-posts-page', async (page, base) => { await page.goto(`${base}/contact/`); await page.waitForLoadState('load'); });
	await compare(browser, 'settings-pages-labels', (page, base) => open(page, base, 'edit.php?post_type=page'), { mask });
	await set(browser, 'options-reading.php', async page => {
		await page.selectOption('#page_on_front', '0');
		await page.selectOption('#page_for_posts', '0');
		await page.check('input[name="show_on_front"][value="posts"]'); // this disables the two dropdowns
		await page.fill('#posts_per_page', '10');
	});
});

test('Discussion and Media: save and see the change', async ({ browser }) => {
	await compare(browser, 'settings-discussion-saved', async (page, base) => {
		await open(page, base, 'options-discussion.php');
		await page.check('#avatar_identicon');
		await page.check('#comment_moderation');
		await page.fill('#moderation_keys', 'casino\nloans');
		await save(page);
	}, { mask });
	await set(browser, 'options-discussion.php', async page => {
		await page.check('#avatar_mystery');
		await page.uncheck('#comment_moderation');
		await page.fill('#moderation_keys', '');
	});
	await compare(browser, 'settings-media-saved', async (page, base) => {
		await open(page, base, 'options-media.php');
		await page.fill('#thumbnail_size_w', '120');
		await page.fill('#thumbnail_size_h', '120');
		await page.uncheck('#uploads_use_yearmonth_folders');
		await save(page);
	}, { mask });
	await set(browser, 'options-media.php', async page => {
		await page.fill('#thumbnail_size_w', '150');
		await page.fill('#thumbnail_size_h', '150');
		await page.check('#uploads_use_yearmonth_folders');
	});
});

test('Permalinks: post name and a category base move the URLs', async ({ browser }) => {
	await compare(browser, 'settings-permalink-saved', async (page, base) => {
		await open(page, base, 'options-permalink.php');
		await page.check('#permalink-input-post-name');
		await page.fill('#category_base', 'topics');
		await save(page);
	}, { mask });
	await compare(browser, 'settings-permalink-post', async (page, base) => { await page.goto(`${base}/a-walk-in-the-park/`); await page.waitForLoadState('load'); });
	await compare(browser, 'settings-permalink-category', async (page, base) => { await page.goto(`${base}/topics/news/`); await page.waitForLoadState('load'); });
	await compare(browser, 'settings-permalink-bad', async (page, base) => {
		await open(page, base, 'options-permalink.php');
		await page.check('#custom_selection');
		await page.fill('#permalink_structure', '/no-tags-here/');
		await save(page);
	}, { mask });
	await set(browser, 'options-permalink.php', async page => {
		await page.check('#permalink-input-day-name');
		await page.fill('#category_base', '');
	});
});

test('Privacy: choose another page, then back', async ({ browser }) => {
	await compare(browser, 'settings-privacy-set', async (page, base) => {
		await open(page, base, 'options-privacy.php');
		await page.selectOption('#page_for_privacy_policy', { label: 'Sample Page' });
		await Promise.all([page.waitForLoadState('load'), page.click('#set-page')]);
		await settle(page);
	}, { mask });
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, base, 'options-privacy.php');
		await page.selectOption('#page_for_privacy_policy', { label: 'Privacy Policy' });
		await Promise.all([page.waitForLoadState('load'), page.click('#set-page')]);
		await context.close();
	}
});

test('Site Icon: choose an image, crop it, save; the site and the toolbar show it', async ({ browser }) => {
	await compare(browser, 'settings-site-icon-crop', async (page, base) => {
		await open(page, base, 'options-general.php');
		await page.click('#choose-from-library-button');
		await page.getByRole('tab', { name: 'Media Library' }).click();
		await page.locator('.media-modal .attachment[data-id="32"]').click();
		await page.getByRole('button', { name: 'Set as Site Icon' }).click();
		await page.locator('.media-modal .crop-content img').first().waitFor();
		await page.waitForTimeout(800);
		await settle(page);
	}, { mask });
	await compare(browser, 'settings-site-icon-saved', async (page, base) => {
		await open(page, base, 'options-general.php');
		await page.click('#choose-from-library-button');
		await page.getByRole('tab', { name: 'Media Library' }).click();
		await page.locator('.media-modal .attachment[data-id="32"]').click();
		await page.getByRole('button', { name: 'Set as Site Icon' }).click();
		await page.locator('.media-modal .crop-content img').first().waitFor();
		await Promise.all([page.waitForResponse(r => r.url().includes('admin-ajax.php') && r.request().postData()?.includes('crop-image') === true), page.getByRole('button', { name: 'Crop image' }).click()]);
		await expect(page.locator('#site-icon-preview')).not.toHaveClass(/hidden/);
		await save(page);
	}, { mask });
	await compare(browser, 'settings-site-icon-on-site', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/`);
		await page.waitForLoadState('load');
		await expect(page.locator('link[rel="icon"][sizes="32x32"]')).toHaveCount(1);
	}, { mask: ['#wp-admin-bar-wp-logo'] });
	// The same icon tags in the site's head, the admin's and the login screen's, and the toolbar's icon.
	const tags: Record<string, string[]> = {};
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		const head = async () => (await page.locator('link[rel="icon"], link[rel="apple-touch-icon"], meta[name="msapplication-TileImage"]').evaluateAll(els => els.map(e => e.outerHTML))).map(t => t.replaceAll(base, 'SITE'));
		await page.goto(`${base}/wp-login.php`);
		const login_tags = await head();
		await login(page, base);
		const admin = [...await head(), (await page.locator('#wp-admin-bar-site-name img.site-icon').evaluate(e => e.outerHTML)).replaceAll(base, 'SITE')];
		await page.goto(`${base}/`);
		tags[base] = [...login_tags, ...admin, ...await head()];
		await context.close();
	}
	expect(tags[OURS]).toEqual(tags[REF]);
	expect(tags[REF].length).toBe(13);
	// Remove it again.
	await set(browser, 'options-general.php', async page => { await page.click('#js-remove-site-icon'); });
});
