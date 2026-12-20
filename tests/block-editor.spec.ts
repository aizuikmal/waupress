// Feature 4: the block editor (post-new.php, post.php?action=edit) and the REST API behind it.
// Both sites start with the same posts (tests/global-setup.ts) and do the same steps in the same
// order, so new posts get the same IDs and the screens compare without masking data.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { compare, REF } from './compare';
import { setUserMeta } from './sites';

test.setTimeout(240_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// Open the editor and wait until the post is in the canvas.
async function edit(page: Page, base: string, path = '/wp-admin/post-new.php') {
	await login(page, base);
	await page.goto(base + path);
	await canvas(page).locator('.editor-post-title').waitFor();
	await settle(page);
}
const canvas = (page: Page): FrameLocator => page.frameLocator('iframe[name="editor-canvas"]');
async function settle(page: Page) {
	await page.mouse.move(0, 790);
	await page.waitForTimeout(800);
}
async function write(page: Page, title: string, text: string) {
	await canvas(page).locator('.editor-post-title').click();
	await page.keyboard.type(title);
	await page.keyboard.press('Enter');
	await page.keyboard.type(text);
}
// Admin's editor preferences as global-setup leaves them (Welcome Guide closed, visual editor).
const resetPreferences = () => {
	for (const base of [REF, 'http://localhost:8084']) setUserMeta(base, 1, 'wp_persisted_preferences', { 'core/edit-post': { welcomeGuide: false }, _modified: '2026-12-20T00:00:00.000Z' });
};
const option = (page: Page, name: string) => page.getByRole('menuitem', { name }).or(page.getByRole('menuitemcheckbox', { name })).or(page.getByRole('menuitemradio', { name }));

test('Welcome Guide on the first visit, then never again', async ({ browser }) => {
	for (const base of [REF, 'http://localhost:8084']) setUserMeta(base, 1, 'wp_persisted_preferences', '');
	await compare(browser, 'editor-welcome-guide', async (page, base) => {
		await edit(page, base);
		await page.locator('.edit-post-welcome-guide').waitFor();
		await page.waitForTimeout(500);
	}, { mask });
	// Closing it is saved to the user's preferences: a new browser does not see it.
	await compare(browser, 'editor-welcome-guide-closed', async (page, base) => {
		await edit(page, base);
		await page.locator('.edit-post-welcome-guide').waitFor();
		await page.getByRole('button', { name: 'Close' }).click();
		await page.waitForResponse(r => r.url().includes('/users/me') && r.request().method() === 'POST');
		await page.goto(`${base}/wp-admin/post-new.php`);
		await canvas(page).locator('.editor-post-title').waitFor();
		await settle(page);
		await expect(page.locator('.edit-post-welcome-guide')).toHaveCount(0);
	}, { mask });
});

test('new post, an existing post', async ({ browser }) => {
	await compare(browser, 'editor-new', (page, base) => edit(page, base), { mask });
	await compare(browser, 'editor-existing', (page, base) => edit(page, base, '/wp-admin/post.php?post=1&action=edit'), { mask });
});

test('type a title and a paragraph, open the inserter, select a block', async ({ browser }) => {
	await compare(browser, 'editor-typed', async (page, base) => {
		await edit(page, base);
		await write(page, 'A day at the lake', 'The water was still and green.');
		await settle(page);
	}, { mask });
	await compare(browser, 'editor-inserter', async (page, base) => {
		await edit(page, base);
		await page.locator('button.editor-document-tools__inserter-toggle').click();
		await page.locator('.block-editor-inserter__block-list').waitFor();
		await page.waitForTimeout(800);
	}, { mask });
	await compare(browser, 'editor-block-tab', async (page, base) => {
		await edit(page, base);
		await write(page, 'Block settings', 'Select me.');
		await page.getByRole('tab', { name: 'Block' }).click();
		await page.waitForTimeout(600);
	}, { mask });
});

test('save a draft, see the pre-publish checks', async ({ browser }) => {
	await compare(browser, 'editor-draft-saved', async (page, base) => {
		await edit(page, base);
		await write(page, 'Draft from the editor', 'Saved as a draft.');
		await page.locator('button.editor-post-save-draft').click();
		await page.locator('.editor-post-saved-state.is-saved').waitFor();
		await settle(page);
	}, { mask });
	await compare(browser, 'editor-prepublish', async (page, base) => {
		await edit(page, base);
		await write(page, 'Ready to publish', 'Almost there.');
		await page.locator('button.editor-post-publish-panel__toggle').click();
		await page.locator('.editor-post-publish-panel__prepublish').waitFor();
		await page.waitForTimeout(800);
	}, { mask });
});

test('publish, then find it in the Posts list', async ({ browser }) => {
	await compare(browser, 'editor-published', async (page, base) => {
		await edit(page, base);
		await write(page, 'Published from the editor', 'Hello, readers.');
		await page.locator('button.editor-post-publish-panel__toggle').click();
		await page.locator('.editor-post-publish-panel__header-publish-button button').click();
		await page.locator('.post-publish-panel__postpublish').waitFor();
		await page.waitForTimeout(800);
	}, { mask: [...mask, '.post-publish-panel__postpublish-post-address input'] });
	// It is in the Posts list, published, and its content is saved.
	await compare(browser, 'editor-published-in-list', async (page, base) => {
		await login(page, base);
		await page.goto(`${base}/wp-admin/edit.php`);
		await expect(page.locator('#the-list a.row-title', { hasText: 'Published from the editor' })).toBeVisible();
		await page.mouse.move(0, 790);
	}, { mask: [...mask, '#footer-thankyou'] });
});

test('update an existing post', async ({ browser }) => {
	await compare(browser, 'editor-updated', async (page, base) => {
		await edit(page, base, '/wp-admin/post.php?post=1&action=edit');
		await canvas(page).locator('p.wp-block-paragraph, p[data-type="core/paragraph"], .wp-block-paragraph').first().click();
		await page.keyboard.press('End');
		await page.keyboard.type(' Edited today.');
		await page.locator('button.editor-post-publish-button').click();
		await page.locator('.components-snackbar').waitFor();
		await settle(page);
	}, { mask });
	await compare(browser, 'editor-updated-reloaded', async (page, base) => {
		await edit(page, base, '/wp-admin/post.php?post=1&action=edit');
		await expect(canvas(page).getByText('Edited today.')).toBeVisible();
	}, { mask });
});

test('categories and tags', async ({ browser }) => {
	await compare(browser, 'editor-terms', async (page, base) => {
		await edit(page, base);
		await write(page, 'Filed under news', 'With a tag.');
		await page.getByRole('tab', { name: 'Post' }).click();
		await page.getByRole('button', { name: 'Categories' }).click();
		await page.getByRole('checkbox', { name: 'News' }).check();
		await page.getByRole('button', { name: 'Tags' }).click();
		await page.getByRole('combobox', { name: 'Add Tag' }).fill('lake');
		await page.keyboard.press('Enter');
		await page.locator('button.editor-post-save-draft').click();
		await page.locator('.editor-post-saved-state.is-saved').waitFor();
		await settle(page);
	}, { mask });
});

test('List View', async ({ browser }) => {
	await compare(browser, 'editor-list-view', async (page, base) => {
		await edit(page, base, '/wp-admin/post.php?post=1&action=edit');
		await page.locator('button.editor-document-tools__document-overview-toggle').click();
		await page.locator('.editor-list-view-sidebar').waitFor();
		await settle(page);
	}, { mask });
});

test('the Options menu, Preferences', async ({ browser }) => {
	await compare(browser, 'editor-options', async (page, base) => {
		await edit(page, base);
		await page.getByRole('button', { name: 'Options' }).click();
		await page.waitForTimeout(600);
	}, { mask });
	await compare(browser, 'editor-preferences', async (page, base) => {
		await edit(page, base);
		await page.getByRole('button', { name: 'Options' }).click();
		await option(page, 'Preferences').click();
		await page.locator('.preferences-modal, .editor-preferences-modal').first().waitFor();
		await page.waitForTimeout(600);
	}, { mask });
});

test('the code editor, keyboard shortcuts', async ({ browser }) => {
	await compare(browser, 'editor-code', async (page, base) => {
		await edit(page, base, '/wp-admin/post.php?post=1&action=edit');
		await page.getByRole('button', { name: 'Options' }).click();
		await option(page, 'Code editor').click();
		await page.locator('.editor-post-text-editor').waitFor();
		await settle(page);
	}, { mask });
	resetPreferences(); // the code editor is a saved preference: back to the visual editor
	await compare(browser, 'editor-shortcuts', async (page, base) => {
		await edit(page, base);
		await page.getByRole('button', { name: 'Options' }).click();
		await option(page, 'Keyboard shortcuts').click();
		await page.locator('.editor-keyboard-shortcut-help-modal').waitFor();
		await page.waitForTimeout(600);
	}, { mask });
});

test('move to trash from the editor', async ({ browser }) => {
	await compare(browser, 'editor-trashed', async (page, base) => {
		await edit(page, base, '/wp-admin/post.php?post=1&action=edit');
		await page.locator('button.editor-post-trash').click();
		await page.getByRole('dialog').getByRole('button', { name: /trash/i }).click();
		await page.waitForURL(/edit\.php.*trashed=1/);
		await page.mouse.move(0, 790);
		await page.waitForTimeout(500);
	}, { mask: [...mask, '#footer-thankyou'] });
});
