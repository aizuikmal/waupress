// Feature 10g1: Divi → Theme Options (ePanel, admin.php?page=et_divi_options) with Divi active, side by side with the
// reference: the page as it opens (General), then each main tab and each of its sub tabs, with the et_divi values of a
// fresh activation; and the page's HTML (tools/htmldiff.ts) identical. Ipsum is put back.
// Feature 13h: with the theme's branding on (BRAND_THEME=1) the Updates tab (the vendor account's Username and API Key) is
// left out: the list ours builds the page from, and, when this run has the branding on, the page itself.
// Feature 10g2: boxes of each kind changed and saved (ajax save_epanel), the page reloaded, then reset to the defaults (the
// reset dialog's no-JavaScript form): the screens, and the options the save writes byte-identical. Everything put back.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { BRAND_THEME, compare, OURS, REF } from './compare';
import { brand_theme_epanel_layout } from '../src/brand';
import EPANEL from '../src/wp-content/themes/Divi/epanel/epanel.json' with { type: 'json' };
import { d1, getRawOption, sql, wpcli } from './sites';
import { maybe_unserialize, type PhpValue } from '../src/php';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const PATH = '/wp-admin/admin.php?page=et_divi_options';
// Where WordPress names itself we print our brand.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// The page, once functions-init.js has built it (the yes/no switches, the tabs). #epanel keeps its et-onload class on both
// sites: Divi swaps WordPress's React 18 for its own React 16 on this page, and WordPress's command palette script then
// stops with "createRoot is not a function" before Divi's apps finish (the reference does the same).
async function open(page: Page, base: string) {
	await login(page, base);
	await page.goto(base + PATH);
	await page.waitForLoadState('networkidle');
	await page.waitForSelector('#epanel-mainmenu', { state: 'visible', timeout: 20_000 });
	await page.mouse.move(0, 790);
	await page.waitForTimeout(800);
}

test('Divi: Theme Options (ePanel)', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		// The tabs, as the reference lists them: [main tab href, its sub tab hrefs].
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, REF);
		const tabs: [string, string[]][] = [];
		for (const link of await page.locator('#epanel-mainmenu > li > a').all()) {
			const main = (await link.getAttribute('href')) ?? '';
			const subs = await Promise.all((await page.locator(`${main} .et-id-tabs a`).all()).map(async s => (await s.getAttribute('href')) ?? ''));
			tabs.push([main, subs]);
		}
		await context.close();
		expect(tabs.length).toBeGreaterThan(0);

		await compare(browser, 'divi-epanel', (page, base) => open(page, base), { mask });
		for (const [main, subs] of tabs) {
			const name = main.replace('#wrap-', '');
			await compare(browser, `divi-epanel-${name}`, async (page, base) => {
				await open(page, base);
				await page.click(`#epanel-mainmenu a[href="${main}"]`);
				await page.waitForTimeout(500);
			}, { mask });
			for (const sub of subs.slice(1)) { // the first sub tab is the one the main tab opens on
				await compare(browser, `divi-epanel-${name}-${sub.replace('#', '')}`, async (page, base) => {
					await open(page, base);
					await page.click(`#epanel-mainmenu a[href="${main}"]`);
					await page.click(`${main} .et-id-tabs a[href="${sub}"]`);
					await page.waitForTimeout(500);
				}, { mask });
			}
		}
		// The reset dialog and the import & export dialog, open.
		await compare(browser, 'divi-epanel-reset', async (page, base) => {
			await open(page, base);
			await page.click('#epanel-header .epanel-reset');
			await page.waitForTimeout(600);
		}, { mask });
		await compare(browser, 'divi-epanel-portability', async (page, base) => {
			await open(page, base);
			await page.click('#epanel-header .epanel-portability');
			await page.waitForTimeout(600);
		}, { mask });

		// The page's HTML (nonces, hosts and where WordPress names itself normalised by htmldiff).
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all'], { encoding: 'utf8' });
		expect(out.startsWith('identical:'), out).toBe(true);
	} finally {
		// The page's et_common_data makes the reference cache wordpress.org's translations list (a site transient the set-up
		// never has, which General Settings' language list then shows): removed, as this test's own trace.
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// ---- 10g2: save and reset ----

// The options a save or a reset writes (compared), and the ones it touches besides, all put back at the end: the theme's
// mods (the custom CSS post's id, et_pb_css_synced) and the update transients a changed et_automatic_updates_options
// deletes (ET_Core_Updates::force_update_requests).
const COMPARED = ['et_divi', 'et_google_api_settings', 'et_bfb_settings', 'et_automatic_updates_options'];
const TOUCHED = [...COMPARED, 'theme_mods_Divi',
	...['update_themes', 'update_plugins', 'et_update_themes', 'et_update_plugins'].flatMap(t => [`_site_transient_${t}`, `_site_transient_timeout_${t}`])];
type Row = { option_value: string; autoload: string } | null;
// Options' rows as they are, and putting them back as they were (removing the ones the test added). One wp-cli run each on
// the reference.
function getRows(base: string, names: string[]): Record<string, Row> {
	if (base === REF) {
		return JSON.parse(wpcli('eval', `global $wpdb; $out = []; foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify(names)).toString('base64')}')) as $n) $out[$n] = $wpdb->get_row($wpdb->prepare("SELECT option_value, autoload FROM $wpdb->options WHERE option_name = %s", $n), ARRAY_A); echo json_encode($out);`)) as Record<string, Row>;
	}
	return Object.fromEntries(names.map(name => {
		const row = d1(`SELECT option_value, autoload FROM wp_options WHERE option_name = '${name}'`)[0];
		return [name, row ? { option_value: String(row.option_value), autoload: String(row.autoload) } : null];
	}));
}
function putRows(base: string, rows: Record<string, Row>) {
	if (base === REF) {
		wpcli('eval', `global $wpdb; foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify(rows)).toString('base64')}'), true) as $n => $row) { $wpdb->delete($wpdb->options, ['option_name' => $n]); if ($row) $wpdb->insert($wpdb->options, ['option_name' => $n, 'option_value' => $row['option_value'], 'autoload' => $row['autoload']]); } wp_cache_flush();`);
		return;
	}
	for (const [name, row] of Object.entries(rows)) {
		d1(`DELETE FROM wp_options WHERE option_name = '${name}'`);
		if (row) d1(`INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('${name}', '${row.option_value.replace(/'/g, "''")}', '${row.autoload}')`);
	}
}
// The newest post's ID; the posts a save makes after it (wp_update_custom_css_post: the theme's custom_css post and its
// revision, when there is none yet), without their slugs (a revision's has its parent's ID, which is per site).
const maxPostId = (base: string) => Number(base === REF ? wpcli('eval', 'global $wpdb; echo (int) $wpdb->get_var("SELECT MAX(ID) FROM $wpdb->posts");') : d1('SELECT MAX(ID) AS id FROM wp_posts')[0]?.id ?? 0);
const newPosts = (base: string, after: number) => (base === REF
	? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results("SELECT post_type, post_title, post_content, post_status FROM $wpdb->posts WHERE ID > ${after} ORDER BY ID", ARRAY_A));`)) as unknown[]
	: d1(`SELECT post_type, post_title, post_content, post_status FROM wp_posts WHERE ID > ${after} ORDER BY ID`))
	.map(r => JSON.stringify(r));

// A yes/no switch (functions-init.js's .et_pb_yes_no_button next to the hidden checkbox) clicked.
const toggle = (page: Page, id: string) => page.locator('.et-box-content', { has: page.locator(`#${id}`) }).first().locator('.et_pb_yes_no_button').click();
// A code box (CodeMirror over the textarea, wp.codeEditor) given a value, as typing it would.
const setCode = (page: Page, id: string, value: string) => page.evaluate(`(() => {
	const textarea = document.getElementById(${JSON.stringify(id)});
	const cm = textarea.nextElementSibling && textarea.nextElementSibling.CodeMirror;
	if (cm) cm.setValue(${JSON.stringify(value)}); else textarea.value = ${JSON.stringify(value)};
})()`);
const tab = async (page: Page, main: string) => { await page.click(`#epanel-mainmenu a[href="${main}"]`); await page.waitForTimeout(500); };

// An option byte-identical on both sites; when it is not, the message names the keys that differ.
function same_option(name: string, when: string) {
	const [a, o] = [getRawOption(REF, name), getRawOption(OURS, name)];
	if (a === o) return;
	const [va, vo] = [maybe_unserialize(a), maybe_unserialize(o)] as Record<string, PhpValue>[];
	const keys = va && vo && typeof va === 'object' && typeof vo === 'object'
		? [...new Set([...Object.keys(va), ...Object.keys(vo)])].filter(k => JSON.stringify(va[k]) !== JSON.stringify(vo[k])).map(k => `${k}: ${JSON.stringify(va[k])} vs ${JSON.stringify(vo[k])}`).join(' | ') || 'the key order'
		: '';
	expect(o, `${name} ${when}${keys ? ` (reference vs ours: ${keys})` : ''}`).toBe(a);
}

// The admin page Divi lands on after an activation, loaded logged in (its one-time migrations run there).
async function migrated(base: string) {
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
}

test('Divi: Theme Options saved and reset (ePanel)', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base, TOUCHED), max: maxPostId(base) }]));
	try {
		// Divi's one-time migrations (on the first admin page after an activation, themes.php?activated=true) write et_divi on
		// both sites: checked (softly), then both start from the reference's values all the same (the save is what this checks).
		await migrated(REF);
		await migrated(OURS);
		expect.soft(getRawOption(OURS, 'et_divi'), "et_divi after the activation (Divi's one-time migrations)").toBe(getRawOption(REF, 'et_divi'));
		putRows(OURS, getRows(REF, COMPARED));

		// One box of each kind changed on General, SEO and Integration, then Save Changes (ajax: save_epanel answers 1).
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			await toggle(page, 'divi_fixed_nav'); // a yes/no switch: on -> off
			await toggle(page, 'divi_back_to_top'); // off -> on
			await toggle(page, 'et_use_google_fonts'); // a global setting: et_google_api_settings[use_google_fonts]
			await page.selectOption('#divi_sidebar', 'et_left_sidebar'); // a select (its values saved)
			await page.fill('#divi_catnum_posts', '12'); // a text box saved as a number
			// A color: the palette's first swatch, picked in its color picker (the hidden input follows).
			await page.click('.colorpalette-item-1');
			const picker = page.locator('.colorpalette-colorpicker[data-index="1"] input.input-colorpalette-colorpicker');
			await picker.fill('#123456');
			await picker.press('Enter');
			await picker.press('Tab');
			await expect(page.locator('#divi_color_palette'), `${base}: the palette follows its picker`).toHaveValue(/^#123456\|/);
			await tab(page, '#wrap-seo');
			await page.fill('#divi_seo_home_titletext', 'Tom & Jerry <b>Home</b>'); // a text box without HTML (wp_filter_nohtml_kses)
			await tab(page, '#wrap-integration');
			await setCode(page, 'divi_integration_head', '<!-- head -->\n<meta name="waupress" content="10g2">'); // a textarea, as typed
			const [response] = await Promise.all([
				page.waitForResponse(r => r.url().includes('/wp-admin/admin-ajax.php') && (r.request().postData() ?? '').includes('action=save_epanel')),
				page.click('#epanel-save'),
			]);
			expect([response.status(), await response.text()], `${base}: save_epanel's answer`).toEqual([200, '1']);
			await page.reload();
			await page.waitForSelector('#epanel-mainmenu', { state: 'visible' });
			await expect(page.locator('#divi_catnum_posts'), `${base}: saved`).toHaveValue('12');
			await expect(page.locator('#divi_sidebar'), `${base}: saved`).toHaveValue('et_left_sidebar');
			await context.close();
		}
		// The reloaded page: the tabs that changed.
		await compare(browser, 'divi-epanel-saved', (page, base) => open(page, base), { mask });
		await compare(browser, 'divi-epanel-saved-seo', async (page, base) => { await open(page, base); await tab(page, '#wrap-seo'); }, { mask });
		await compare(browser, 'divi-epanel-saved-integration', async (page, base) => { await open(page, base); await tab(page, '#wrap-integration'); }, { mask });
		for (const name of COMPARED) same_option(name, 'after the save');
		expect(newPosts(OURS, before[OURS].max), 'the posts the save made (the custom CSS)').toEqual(newPosts(REF, before[REF].max));

		// Reset to Defaults, Yes: the no-JavaScript reset form, back on the page with "settings reset." (et_divi's options
		// back to their std, et_google_api_settings emptied, the custom CSS emptied).
		await compare(browser, 'divi-epanel-reset-done', async (page, base) => {
			await open(page, base);
			await page.click('#epanel-header .epanel-reset');
			await page.waitForTimeout(600);
			await Promise.all([page.waitForURL(/reset=true/), page.click('#epanel-reset')]);
			await page.waitForLoadState('networkidle');
			await page.waitForSelector('#epanel-mainmenu', { state: 'visible', timeout: 20_000 });
			await page.mouse.move(0, 790);
			await page.waitForTimeout(800);
		}, { mask });
		for (const name of COMPARED) same_option(name, 'after the reset');
		expect(newPosts(OURS, before[OURS].max), 'the posts after the reset').toEqual(newPosts(REF, before[REF].max));
	} finally {
		for (const base of [REF, OURS]) {
			putRows(base, before[base].rows);
			sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${before[base].max}`);
			sql(base, `DELETE FROM wp_posts WHERE ID > ${before[base].max}`);
		}
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// ---- 13h: the Updates tab, with the theme's branding on ----

test("Divi: Theme Options without the Updates tab when BINA's branding is on", async ({ browser }) => {
	// The list et_load_core_options() gives et_build_epanel() and epanel_save_data() with the branding on: the reference's, less
	// the Updates tab (its main tab, its name, its boxes from wrap-updates' start to its end), the rest as it was.
	const dump = { options: EPANEL.options as unknown[], main_tabs: EPANEL.main_tabs, tabs: EPANEL.tabs as [string, string][] };
	const branded = brand_theme_epanel_layout(dump);
	const ids = (list: unknown[]) => list.map(o => (o && typeof o === 'object' ? `${(o as { type?: string }).type}:${(o as { id?: string; name?: string }).id ?? (o as { name?: string }).name ?? ''}` : String(o)));
	const start = ids(dump.options).indexOf('contenttab-wrapstart:wrap-updates'), end = ids(dump.options).indexOf('contenttab-wrapend:wrap-updates');
	expect(start, 'the reference has the Updates tab').toBeGreaterThan(0);
	expect(ids(dump.options).slice(start, end + 1).join(' '), 'its boxes').toContain('et_automatic_updates_options_api_key');
	expect(ids(branded.options)).toEqual([...ids(dump.options).slice(0, start), ...ids(dump.options).slice(end + 1)]);
	expect(branded.main_tabs).toEqual(dump.main_tabs.filter(t => t !== 'updates'));
	expect(branded.tabs).toEqual(dump.tabs.filter(([slug]) => slug !== 'updates'));
	expect(JSON.stringify(branded.options)).not.toContain('et_automatic_updates_options');
	if (!BRAND_THEME) return; // (ours prints the reference's page while the branding is off: the first test)
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		for (const [base, shown] of [[REF, 1], [OURS, 0]] as const) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			await expect(page.locator('#epanel-mainmenu a[href="#wrap-updates"]'), `${base}: the Updates tab`).toHaveCount(shown);
			await expect(page.locator('#et_automatic_updates_options_api_key'), `${base}: the API Key box`).toHaveCount(shown);
			await context.close();
		}
	} finally {
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
