// Feature 9: Appearance for a block theme: Themes, the Site Editor, the Customizer, and what they do to the site.
// Every test puts the theme and its styles back, so the specs after this one see the usual site.
import { test, type Page } from '@playwright/test';
import { compare, OURS, REF } from './compare';
import { login } from './login';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000 });
// The toolbar logo, the footer, and the auto-update estimate that moves with the clock.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou', '.auto-update-time'];

async function settle(page: Page) {
	await page.mouse.move(0, 790);
	// Lazy images below the fold load only once asked: load them all, then wait for every one.
	await page.evaluate(`document.querySelectorAll('img[loading="lazy"]').forEach(i => { i.loading = 'eager'; })`);
	await page.waitForFunction('[...document.images].every(i => i.complete && (i.naturalWidth > 0 || !i.currentSrc))', null, { timeout: 10_000 }).catch(() => {});
	// The full-page shot resizes the viewport, and a decoding="async" image may paint after it: decode them in step.
	await page.evaluate(`document.querySelectorAll('img').forEach(i => { i.decoding = 'sync'; })`);
	await page.evaluate('Promise.all([...document.images].map(i => i.decode().catch(() => {})))');
	await page.waitForTimeout(500);
}
async function open(page: Page, base: string, screen: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/${screen}`);
	await settle(page);
}
// Activate a theme from the Themes screen on both sites (no screenshot).
async function activate(browser: import('@playwright/test').Browser, slug: string) {
	for (const base of [REF, OURS]) {
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, base, 'themes.php');
		await page.goto(await page.locator(`.theme:has(#${slug}-name) a.activate`).getAttribute('href') ?? '');
		await page.waitForSelector('#message2'); // the canonical script strips activated=true from the URL
		await context.close();
	}
}

test('Themes: the grid, Theme Details, help', async ({ browser }) => {
	await compare(browser, 'themes', (page, base) => open(page, base, 'themes.php'), { mask });
	await compare(browser, 'themes-details', async (page, base) => {
		await open(page, base, 'themes.php');
		await page.click('#twentytwentyfive-action');
		await page.waitForSelector('.theme-overlay .theme-wrap');
		await settle(page);
	}, { mask });
	await compare(browser, 'themes-details-active', async (page, base) => {
		await open(page, base, 'themes.php?theme=ipsum');
		await page.waitForSelector('.theme-overlay .theme-wrap');
		await settle(page);
	}, { mask });
	// A classic theme from a vendor zip (Divi): Live Preview opens the Customizer; no auto-updates.
	await compare(browser, 'themes-details-classic', async (page, base) => {
		await open(page, base, 'themes.php?theme=Divi');
		await page.waitForSelector('.theme-overlay .theme-wrap');
		await settle(page);
	}, { mask });
	await compare(browser, 'themes-help', async (page, base) => { await open(page, base, 'themes.php'); await page.click('#contextual-help-link'); await page.waitForTimeout(600); }, { mask });
});

test('Themes: Activate, the notice, and back', async ({ browser }) => {
	try {
		await compare(browser, 'themes-activated', async (page, base) => {
			await open(page, base, 'themes.php');
			await page.click('.theme:has(#twentytwentyfive-name) a.activate', { force: true });
			await page.waitForSelector('#message2');
			await settle(page);
		}, { mask });
	} finally {
		await activate(browser, 'ipsum');
	}
});

test('Twenty Twenty-Five on the public site, then back to Ipsum', async ({ browser }) => {
	await activate(browser, 'twentytwentyfive');
	try {
		for (const [name, path] of [['tt5-home', '/'], ['tt5-single', '/2026/10/04/a-walk-in-the-park/'], ['tt5-page', '/about/'], ['tt5-category', '/category/news/'], ['tt5-search', '/?s=coffee'], ['tt5-404', '/missing/']]) {
			await compare(browser, name, async (page, base) => { await page.goto(base + path); await page.waitForLoadState('load'); await settle(page); });
		}
		await compare(browser, 'tt5-home-phone', async (page, base) => { await page.goto(base + '/'); await page.waitForLoadState('load'); await settle(page); }, { width: 375 });
	} finally {
		await activate(browser, 'ipsum');
	}
});

// The Site Editor at one of its screens (p=…), once its React app and the canvas have loaded.
async function site_editor(page: Page, base: string, p: string) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/site-editor.php?p=${encodeURIComponent(p)}`);
	// (now and then, in full runs only, the editor has not rendered after 60s; not reproduced: where the page was goes in the error)
	await page.locator('.edit-site-layout').waitFor({ timeout: 60_000 }).catch(async (e: Error) => {
		throw new Error(`${base}: the Site Editor did not render in 60s, at ${page.url()} ("${await page.title().catch(() => '?')}"): ${e.message.split('\n')[0]}`);
	});
	await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); // the editor keeps polling: as quiet as it gets
	// The canvas renders in an iframe: wait for its blocks too.
	const canvas = page.frameLocator('iframe[name="editor-canvas"]');
	if (await page.locator('iframe[name="editor-canvas"]').count()) await canvas.locator('.is-root-container').first().waitFor({ timeout: 30_000 }).catch(() => {});
	await page.waitForTimeout(1500);
}

test('Site Editor: its screens', async ({ browser }) => {
	for (const [name, p] of [['site-editor-home', '/'], ['site-editor-styles', '/styles'], ['site-editor-navigation', '/navigation'], ['site-editor-templates', '/template'], ['site-editor-patterns', '/pattern'], ['site-editor-pages', '/page']]) {
		await compare(browser, name, (page, base) => site_editor(page, base, p), { mask });
	}
});

// A test's clean-up in the Site Editor on both sites, each in a fresh window, once more when it fails: a clean-up that stops
// half-way leaves one site edited, and every comparison after it fails too (a styles reset that timed out failed the menu
// test and both Customizer tests after it).
async function on_both_sites(browser: import('@playwright/test').Browser, steps: (page: Page, base: string) => Promise<void>) {
	for (const base of [REF, OURS]) {
		for (let attempt = 1; ; attempt++) {
			const context = await browser.newContext();
			try { await steps(await context.newPage(), base); break; } catch (e) {
				if (attempt === 2) throw e;
				console.log(`${base}: clean-up failed, once more: ${(e as Error).message.split('\n')[0]}`);
			} finally { await context.close(); }
		}
	}
}

// An edit made the way the Site Editor makes it: its data store edits the record and saves it (its REST calls).
async function save_in_editor(page: Page, script: string) {
	await page.evaluate(`(async () => { const { dispatch, select, resolveSelect } = wp.data; ${script} })()`);
	await page.waitForTimeout(800);
}
async function front(page: Page, base: string, path = '/') {
	await page.goto(base + path);
	await page.waitForLoadState('load');
	// The home page's third featured image (Hill station) sits ~3500px down, outside the 800px viewport, and is
	// decoding="async": Chrome decodes it only when the full-page shot resizes the viewport, and the capture can land
	// before it paints (a blank space where the image goes). Decode every image first, as the other public-site shots do.
	await settle(page);
}

test('Site Editor: edit the footer, then reset it', async ({ browser }) => {
	const footer = '<!-- wp:group {"layout":{"type":"constrained"}} -->\n<div class="wp-block-group"><!-- wp:paragraph {"align":"center"} -->\n<p class="has-text-align-center">Made by the harbour.</p>\n<!-- /wp:paragraph --></div>\n<!-- /wp:group -->';
	const edit = `const id = 'ipsum//footer'; await resolveSelect('core').getEntityRecord('postType', 'wp_template_part', id);
		dispatch('core').editEntityRecord('postType', 'wp_template_part', id, { content: ${JSON.stringify(footer)} });
		await dispatch('core').saveEditedEntityRecord('postType', 'wp_template_part', id);`;
	try {
		await compare(browser, 'site-editor-footer-saved', async (page, base) => {
			await site_editor(page, base, '/wp_template_part/ipsum//footer');
			await save_in_editor(page, edit);
			await site_editor(page, base, '/pattern');
		}, { mask });
		await compare(browser, 'site-editor-footer-front', (page, base) => front(page, base), { mask });
	} finally {
		// Reset: back to the theme's file (the template's "Reset" action).
		await on_both_sites(browser, async (page, base) => {
			await site_editor(page, base, '/pattern');
			await save_in_editor(page, `await wp.apiFetch({ path: '/wp/v2/template-parts/ipsum//footer?source=theme', method: 'POST', data: {} });`);
		});
	}
	await compare(browser, 'site-editor-footer-reset', (page, base) => front(page, base), { mask });
});

test('Site Editor: change the styles, then put them back', async ({ browser }) => {
	const styles = { color: { background: '#f3ede2', text: '#1d3b53' }, elements: { link: { color: { text: '#b04a2f' } } }, typography: { lineHeight: '1.8' } };
	const set = (value: unknown) => `const id = select('core').__experimentalGetCurrentGlobalStylesId() || await resolveSelect('core').__experimentalGetCurrentGlobalStylesId();
		await resolveSelect('core').getEntityRecord('root', 'globalStyles', id);
		dispatch('core').editEntityRecord('root', 'globalStyles', id, { styles: ${JSON.stringify(value)}, settings: {} });
		await dispatch('core').saveEditedEntityRecord('root', 'globalStyles', id);`;
	try {
		await compare(browser, 'site-editor-styles-saved', async (page, base) => {
			await site_editor(page, base, '/styles');
			await save_in_editor(page, set(styles));
			await site_editor(page, base, '/styles');
		}, { mask });
		await compare(browser, 'site-editor-styles-front', (page, base) => front(page, base, '/2026/10/04/a-walk-in-the-park/'), { mask });
	} finally {
		await on_both_sites(browser, async (page, base) => {
			await site_editor(page, base, '/styles');
			await save_in_editor(page, set({}));
		});
	}
});

test('Site Editor: a menu with a new link and name, then as before', async ({ browser }) => {
	// The site's menu (the newest wp_navigation post: the Navigation block's fallback).
	const menu = `const [nav] = await resolveSelect('core').getEntityRecords('postType', 'wp_navigation', { per_page: 1, status: 'publish', orderby: 'date', order: 'desc' });`;
	const edit = (title: string, content: string) => `${menu}
		dispatch('core').editEntityRecord('postType', 'wp_navigation', nav.id, { title: ${JSON.stringify(title)}, content: ${JSON.stringify(content)} });
		await dispatch('core').saveEditedEntityRecord('postType', 'wp_navigation', nav.id);`;
	const content = '<!-- wp:page-list /-->\n\n<!-- wp:navigation-link {"label":"Harbour tours","url":"https://example.com/tours","kind":"custom"} /-->';
	try {
		await compare(browser, 'site-editor-menu-saved', async (page, base) => {
			await site_editor(page, base, '/navigation');
			await save_in_editor(page, edit('Main menu', content));
			await site_editor(page, base, '/navigation');
		}, { mask });
		await compare(browser, 'site-editor-menu-front', (page, base) => front(page, base), { mask });
	} finally {
		await on_both_sites(browser, async (page, base) => {
			await site_editor(page, base, '/navigation');
			await save_in_editor(page, edit('Main', '<!-- wp:page-list /-->'));
		});
	}
});

// The Customizer, once its controls and the preview frame have loaded.
async function customizer(page: Page, base: string, query = '') {
	await login(page, base);
	await page.goto(`${base}/wp-admin/customize.php${query}`);
	await page.locator('#accordion-section-title_tagline').waitFor({ timeout: 60_000 });
	const frame = page.frameLocator('#customize-preview iframe');
	await frame.locator('body').waitFor({ timeout: 60_000 });
	await page.waitForFunction("wp.customize.previewer.preview && wp.customize.previewer.preview.deferred.active.state() === 'resolved'", null, { timeout: 60_000 }).catch(() => {});
	await page.waitForTimeout(1500);
}
async function open_section(page: Page, id: string) {
	await page.click(`#accordion-section-${id} > .accordion-section-title`);
	await page.waitForTimeout(800);
}
// The preview frame has refreshed with the settings being edited.
async function preview_settled(page: Page) {
	await page.waitForTimeout(800);
	await page.waitForFunction("document.querySelectorAll('#customize-preview iframe').length === 1 && !document.body.classList.contains('saving')", null, { timeout: 30_000 }).catch(() => {});
	await page.frameLocator('#customize-preview iframe').locator('body:not(.wp-customizer-unloading)').waitFor({ timeout: 30_000 });
	await page.waitForTimeout(1500);
}
async function publish(page: Page) {
	if (await page.locator('#save').isDisabled()) return; // nothing changed: "Published"
	await Promise.all([page.waitForResponse(r => r.url().includes('admin-ajax.php') && (r.request().postData() ?? '').includes('action=customize_save')), page.click('#save')]);
	await page.waitForTimeout(1000);
}

test('Customizer: its sections', async ({ browser }) => {
	await compare(browser, 'customize', (page, base) => customizer(page, base), { mask });
	for (const section of ['title_tagline', 'static_front_page', 'custom_css']) {
		await compare(browser, `customize-${section}`, async (page, base) => { await customizer(page, base); await open_section(page, section); }, { mask });
	}
});

test('Customizer: a tagline, Additional CSS and a static homepage, published, then as before', async ({ browser }) => {
	const css = 'body { outline: 6px solid #b04a2f; outline-offset: -6px; }';
	try {
		await compare(browser, 'customize-edited-preview', async (page, base) => {
			await customizer(page, base);
			await open_section(page, 'title_tagline');
			await page.fill('#_customize-input-blogdescription', 'Notes from the harbour');
			await preview_settled(page);
			await page.click('#sub-accordion-section-title_tagline .customize-section-back');
			await open_section(page, 'custom_css');
			await page.evaluate(`wp.customize('custom_css[ipsum]').set(${JSON.stringify(css)})`);
			await page.waitForTimeout(1500);
			await page.click('#sub-accordion-section-custom_css .customize-section-back');
			await open_section(page, 'static_front_page');
			await page.check('#_customize-input-show_on_front-radio-page');
			await page.selectOption('#_customize-input-page_on_front', { label: 'Sample Page' });
			await preview_settled(page);
			await publish(page);
		}, { mask });
		await compare(browser, 'customize-edited-front', async (page, base) => { await page.goto(base + '/'); await page.waitForTimeout(500); }, { mask });
	} finally {
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await customizer(page, base);
			await page.evaluate("const api = wp.customize; api('blogdescription').set(''); api('custom_css[ipsum]').set(''); api('show_on_front').set('posts'); api('page_on_front').set('0');");
			await page.waitForTimeout(1000);
			await publish(page);
			await context.close();
		}
	}
	await compare(browser, 'customize-restored-front', async (page, base) => { await page.goto(base + '/'); await page.waitForTimeout(500); }, { mask });
});
