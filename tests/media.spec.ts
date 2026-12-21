// Feature 6: Media. Both sites hold the same uploads (tests/global-setup.ts imports tests/fixtures into the
// reference; tools/clone-ref.ts copies its files into our R2), so screenshots compare without masking data.
import { expect, firefox, test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';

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

// An upload, then the grid with the new file first. Chromium resizes in the browser (WordPress 7.2's
// client-side media processing: REST create, sideload, finalize); Firefox sends the file to
// async-upload.php and the server makes the sizes (Imagick on the reference, Cloudflare Images on ours).
async function upload_in_grid(page: Page, base: string, file: string) {
	await grid(page, base);
	await page.click('.page-title-action');
	await page.setInputFiles('.uploader-inline input[type=file], .moxie-shim input[type=file]', `tests/fixtures/${file}`);
	const name = file.replace(/\.[^.]+$/, '');
	await page.locator(`.attachments-browser .attachment.save-ready[aria-label="${name}"]`).waitFor({ timeout: 60_000 });
	await page.waitForFunction('!document.querySelector(".attachments-browser .uploading")');
	await imagesLoaded(page, '.attachment img');
	await page.click('.uploader-inline .close');
	await settle(page);
}

test('upload in the grid (browser makes the sizes)', async ({ browser }) => {
	await compare(browser, 'media-upload-grid', (page, base) => upload_in_grid(page, base, 'sunset.jpg'), { mask });
});

test('upload in the grid (server makes the sizes)', async () => {
	const browser = await firefox.launch();
	await compare(browser, 'media-upload-grid-server', (page, base) => upload_in_grid(page, base, 'harbour.jpg'), { mask, maxRatio: 0.01 });
	await browser.close();
});

test('edit details in the modal, then reopen', async ({ browser }) => {
	await compare(browser, 'media-details-saved', async (page, base) => {
		await grid(page, base);
		await page.locator('.attachment[aria-label="Site logo"] .thumbnail').click();
		const saved = () => page.waitForResponse(r => r.url().includes('admin-ajax.php') && (r.request().postData() ?? '').includes('action=save-attachment'));
		for (const [field, value] of [['#attachment-details-two-column-alt-text', 'A blue ring'], ['#attachment-details-two-column-title', 'Logo, blue'], ['#attachment-details-two-column-caption', 'Our mark']]) {
			const done = saved();
			await page.fill(field, value);
			await page.locator(field).blur();
			await done;
		}
		// upload.php?item=N opens the details of one file (the URL the modal sets).
		await page.goto(`${base}/wp-admin/upload.php?item=36`);
		await page.locator('.attachment-details .thumbnail img').waitFor();
		await imagesLoaded(page, '.attachment-details .thumbnail img');
		await settle(page);
	}, { mask });
});

test('filter the grid by type and date, then search', async ({ browser }) => {
	await compare(browser, 'media-grid-images-november', async (page, base) => {
		await grid(page, base);
		await page.selectOption('#media-attachment-filters', 'image');
		await page.selectOption('#media-attachment-date-filters', { label: 'November 2026' });
		await page.waitForFunction('document.querySelectorAll(".attachments-browser .attachment").length === 2');
		await imagesLoaded(page, '.attachment img');
		await settle(page);
	}, { mask });
	await compare(browser, 'media-grid-search', async (page, base) => {
		await grid(page, base);
		await page.fill('#media-search-input', 'harbour');
		await page.waitForFunction('document.querySelectorAll(".attachments-browser .attachment").length === 2');
		await imagesLoaded(page, '.attachment img');
		await settle(page);
	}, { mask });
});

test('edit media: update', async ({ browser }) => {
	await compare(browser, 'media-edit-updated', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/post.php?post=32&action=edit`);
		await page.fill('#title', 'Harbour at night');
		await page.fill('#attachment_caption', 'Lights on.');
		await page.click('#publish');
		await page.waitForURL(/message=1/);
		await imagesLoaded(page, '.wp_attachment_image img');
		await settle(page);
	}, { mask });
});

test('list: detach, then attach with the find-posts dialog', async ({ browser }) => {
	await compare(browser, 'media-list-detached', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/upload.php?mode=list`);
		await page.locator('#post-35 .detach-from-parent').click();
		await page.waitForURL(/detach=1/);
		await imagesLoaded(page, '.media-icon img');
		await settle(page);
	}, { mask });
	await compare(browser, 'media-list-attach-dialog', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/upload.php?mode=list`);
		await page.locator('#post-35 .column-parent a', { hasText: 'Attach' }).click();
		await page.fill('#find-posts-input', 'market');
		await page.click('#find-posts-search');
		await page.locator('#find-posts-response input[type=radio]').first().waitFor();
		await settle(page);
	}, { mask });
	await compare(browser, 'media-list-attached', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/upload.php?mode=list`);
		await page.locator('#post-35 .column-parent a', { hasText: 'Attach' }).click();
		await page.fill('#find-posts-input', 'market');
		await page.click('#find-posts-search');
		await page.locator('#find-posts-response input[type=radio]').first().check();
		await page.click('#find-posts-submit');
		await page.waitForURL(/attached=1/);
		await imagesLoaded(page, '.media-icon img');
		await settle(page);
	}, { mask });
});

test('upload errors: too big, then a type that is not allowed', async ({ browser }) => {
	await compare(browser, 'media-upload-errors', async (page, base) => {
		await grid(page, base);
		await page.click('.page-title-action');
		const input = page.locator('.uploader-inline input[type=file], .moxie-shim input[type=file]');
		await input.setInputFiles({ name: 'huge.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(3 * 1024 * 1024, 1) });
		await input.setInputFiles({ name: 'tool.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ not allowed') });
		await page.locator('.upload-errors .upload-error').nth(1).waitFor();
		await settle(page);
	}, { mask });
});

test('bulk select and delete in the grid; delete a row in the list', async ({ browser }) => {
	await compare(browser, 'media-grid-bulk-deleted', async (page, base) => {
		page.on('dialog', d => d.accept());
		await grid(page, base);
		await page.click('.select-mode-toggle-button');
		await page.locator('.attachment[aria-label="sunset"]').click();
		await page.click('.delete-selected-button');
		await page.waitForFunction('!document.querySelector(\'.attachment[aria-label="sunset"]\')');
		await page.click('.select-mode-toggle-button');
		await imagesLoaded(page, '.attachment img');
		await settle(page);
	}, { mask });
	await compare(browser, 'media-list-deleted', async (page, base) => {
		page.on('dialog', d => d.accept());
		await login(page, base);
		await page.goto(`${base}/wp-admin/upload.php?mode=list`);
		await page.locator('#post-36').hover();
		await page.locator('#post-36 .row-actions .delete a').click();
		await page.waitForURL(/deleted=1/);
		await imagesLoaded(page, '.media-icon img');
		await settle(page);
	}, { mask });
});

// The Edit Image tool on Edit Media: open, then edits saved. The pixels come from Imagick on the reference and
// Cloudflare Images on ours (in local dev, crop and flip from LOCAL_IMAGE_OPS), so the images may differ a little.
async function open_editor(page: Page, base: string, id: number) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/post.php?post=${id}&action=edit`);
	await page.click(`#imgedit-open-btn-${id}`);
	await page.locator(`#image-preview-${id}`).waitFor();
	await imagesLoaded(page, `#image-preview-${id}`);
	await page.waitForFunction(`!document.querySelector('#imgedit-wait-${id}')?.checkVisibility()`);
}
// The Image Rotation menu (rotate and flip), once the editor has settled.
async function rotation_menu(page: Page, id: number, button: string) {
	await page.waitForTimeout(1000); // image-edit.js wires the menu once the preview has loaded
	await page.click(`#image-editor-${id} .imgedit-rotate`);
	const preview = page.waitForResponse(r => r.url().includes('imgedit-preview'));
	await page.click(`#image-editor-${id} ${button}`);
	await preview;
	await imagesLoaded(page, `#image-preview-${id}`);
}
async function save_edits(page: Page, id: number) {
	const saved = page.waitForResponse(r => r.url().includes('admin-ajax.php') && (r.request().postData() ?? '').includes('do=save'));
	await page.click(`#image-editor-${id} .imgedit-submit-btn`);
	await saved;
	await page.locator(`#media-head-${id}`).waitFor();
	await imagesLoaded(page, `#thumbnail-head-${id} img`);
	await page.evaluate('window.scrollTo(0, 0)');
	await settle(page);
}

test('image editor: open, rotate and save', async ({ browser }) => {
	await compare(browser, 'media-editor-open', async (page, base) => { await open_editor(page, base, 34); await settle(page); }, { mask });
	await compare(browser, 'media-editor-rotated', async (page, base) => {
		await open_editor(page, base, 34);
		await rotation_menu(page, 34, '.imgedit-rleft');
		await save_edits(page, 34);
	}, { mask, maxRatio: 0.02 });
});

test('image editor: flip, crop, save, then restore', async ({ browser }) => {
	test.setTimeout(240_000);
	await compare(browser, 'media-editor-cropped', async (page, base) => {
		await open_editor(page, base, 32);
		await rotation_menu(page, 32, '.imgedit-fliph');
		// Drag a selection on the preview, then Apply Crop.
		await page.waitForTimeout(1000);
		const box = (await page.locator('#image-preview-32').boundingBox())!;
		await page.mouse.move(box.x + 60, box.y + 40);
		await page.mouse.down();
		await page.mouse.move(box.x + 300, box.y + 220, { steps: 8 });
		await page.mouse.up();
		const preview = page.waitForResponse(r => r.url().includes('imgedit-preview'));
		await page.locator('#image-editor-32').getByRole('button', { name: 'Apply Crop' }).click();
		await preview;
		await imagesLoaded(page, '#image-preview-32');
		await save_edits(page, 32);
	}, { mask, maxRatio: 0.02 });
	await compare(browser, 'media-editor-restored', async (page, base) => {
		await open_editor(page, base, 32);
		await page.locator('#image-editor-32 .imgedit-group-top h2 button', { hasText: 'Restore original image' }).click();
		const done = page.waitForResponse(r => r.url().includes('admin-ajax.php') && (r.request().postData() ?? '').includes('do=restore'));
		await page.locator('#image-editor-32 input[value="Restore image"]').click();
		await done;
		await imagesLoaded(page, '#image-preview-32');
		await page.evaluate('window.scrollTo(0, 0)');
		await settle(page);
	}, { mask, maxRatio: 0.02 });
});

test('image editor: scale', async ({ browser }) => {
	await compare(browser, 'media-editor-scaled', async (page, base) => {
		await open_editor(page, base, 34);
		await page.waitForTimeout(1000);
		await page.click('#image-editor-34 .imgedit-scale');
		await page.fill('#imgedit-scale-width-34', '1200');
		await page.locator('#imgedit-scale-width-34').blur();
		const done = page.waitForResponse(r => r.url().includes('admin-ajax.php') && (r.request().postData() ?? '').includes('do=scale'));
		await page.click('#imgedit-scale-button');
		await done;
		await imagesLoaded(page, '#image-preview-34');
		await page.evaluate('window.scrollTo(0, 0)');
		await settle(page);
	}, { mask, maxRatio: 0.02 });
});

// The block editor's media: the Featured image panel, the media modal, uploads into an Image block.
const canvas = (page: Page) => page.frameLocator('iframe[name="editor-canvas"]');
async function edit(page: Page, base: string, path = '/wp-admin/post-new.php') {
	await login(page, base);
	await page.goto(base + path);
	await canvas(page).locator('.editor-post-title').waitFor();
	await page.waitForTimeout(800);
}
async function image_block(page: Page) {
	await canvas(page).locator('.editor-post-title').click();
	await page.keyboard.type('Photos');
	await page.keyboard.press('Enter');
	await page.keyboard.type('/image');
	await page.locator('.components-autocomplete__result', { hasText: /^Image$/ }).first().waitFor();
	await page.keyboard.press('Enter');
	await canvas(page).locator('.wp-block-image .components-placeholder').waitFor();
}

test('block editor: featured image panel', async ({ browser }) => {
	await compare(browser, 'media-editor-featured', async (page, base) => {
		await edit(page, base, '/wp-admin/post.php?post=24&action=edit');
		await page.locator('img.media-edit__thumbnail').waitFor(); // 7.2's Post panel shows it at the top
		await imagesLoaded(page, 'img.media-edit__thumbnail');
		await canvas(page).locator('.wp-block-image img').waitFor();
		await page.waitForFunction(`[...document.querySelector('iframe[name="editor-canvas"]').contentDocument.querySelectorAll('.wp-block-image img')].every(i => i.complete && i.naturalWidth)`);
		await settle(page);
	}, { mask });
});

test('block editor: an image from the media library, then an upload', async ({ browser }) => {
	test.setTimeout(240_000);
	await compare(browser, 'media-editor-modal', async (page, base) => {
		await edit(page, base);
		await image_block(page);
		await canvas(page).getByRole('button', { name: 'Media Library' }).click();
		await page.locator('.media-modal .attachments-browser .attachment').first().waitFor();
		await imagesLoaded(page, '.media-modal .attachment img');
		await settle(page);
	}, { mask });
	await compare(browser, 'media-editor-inserted', async (page, base) => {
		await edit(page, base);
		await image_block(page);
		await canvas(page).getByRole('button', { name: 'Media Library' }).click();
		await page.locator('.media-modal .attachment[aria-label="Hill station morning"]').click();
		await page.locator('.media-modal .media-button-select').click();
		await canvas(page).locator('.wp-block-image img').waitFor();
		await page.waitForFunction(`[...document.querySelector('iframe[name="editor-canvas"]').contentDocument.querySelectorAll('.wp-block-image img')].every(i => i.complete && i.naturalWidth)`);
		await settle(page);
	}, { mask });
	await compare(browser, 'media-editor-uploaded', async (page, base) => {
		await edit(page, base);
		await image_block(page);
		await canvas(page).locator('.wp-block-image input[type=file]').setInputFiles('tests/fixtures/sunset.jpg');
		await page.waitForResponse(r => r.url().includes('/finalize'), { timeout: 60_000 });
		await canvas(page).locator('.wp-block-image img[src*="sunset"]').waitFor();
		await page.waitForFunction(`[...document.querySelector('iframe[name="editor-canvas"]').contentDocument.querySelectorAll('.wp-block-image img')].every(i => i.complete && i.naturalWidth)`);
		await settle(page);
	}, { mask, maxRatio: 0.01 });
});

// Every image loaded and decoded (the public site's images are decoding="async", some loading="lazy").
async function imagesDecoded(page: Page) {
	await page.evaluate(`Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); }))`);
	await page.waitForTimeout(300);
}
// The public site: featured images in the loop, an image block in a post (srcset, sizes, loading).
for (const width of [1280, 375]) {
	test(`front end with images at ${width}`, async ({ browser }) => {
		await compare(browser, `media-front-home-${width}`, async (page, base) => {
			await page.goto(`${base}/`);
			await imagesDecoded(page);
			await settle(page);
		}, { width });
		await compare(browser, `media-front-post-${width}`, async (page, base) => {
			await page.goto(`${base}/2026/12/01/harbour-lights/`);
			await imagesDecoded(page);
			await settle(page);
		}, { width });
	});
}

// Attachment pages are off by default: their URLs redirect to the file, as in WordPress.
test('attachment URLs redirect to the file', async ({ request }) => {
	for (const path of ['/2026/12/01/harbour-lights/harbour-at-dusk/', '/site-logo/', '/?attachment_id=35']) {
		const [ref, ours] = await Promise.all([REF, OURS].map(base => request.get(base + path, { maxRedirects: 0 })));
		expect(ours.status(), path).toBe(ref.status());
		// An edited image's file name carries the time it was saved (-e<13 digits>).
		const where = (r: typeof ours, base: string) => r.headers().location?.replace(base, '').replace(/-e\d{13}/, '-e…');
		expect(where(ours, OURS), path).toBe(where(ref, REF));
	}
});
