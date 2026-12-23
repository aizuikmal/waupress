// Feature 10g3: Divi → Role Editor (admin.php?page=et_divi_role_editor) with Divi active, side by side with the reference:
// the page as it opens (Administrator), each other role's tab, the reset and import/export dialogs, and the page's HTML
// (tools/htmldiff.ts) identical. Then a save: switches of two roles flipped (one by a section's toggle-all), Save Divi Roles
// (ajax et_pb_save_role_settings), the page reloaded: the screens, and et_pb_role_settings and et_divi byte-identical.
// Everything put back.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, getRawOption, wpcli } from './sites';
import { maybe_unserialize, type PhpValue } from '../src/php';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const PATH = '/wp-admin/admin.php?page=et_divi_role_editor';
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
// The page, once roles_admin.js has set the switches (on document ready) and added its loading animations.
async function open(page: Page, base: string) {
	await login(page, base);
	await page.goto(base + PATH);
	await page.waitForLoadState('networkidle');
	await page.waitForSelector('.et_pb_roles_main_container', { state: 'visible', timeout: 20_000 });
	await page.waitForSelector('#et_pb_loading_animation', { state: 'attached', timeout: 10_000 }).catch(() => {}); // (the same on both sites either way)
	await page.mouse.move(0, 790);
	await page.waitForTimeout(800);
}
// A role's tab (the menu button's data-open_tab), opened: the old tab fades out, the new one in (300 ms each).
const roleTab = async (page: Page, tab: string) => { await page.click(`#et_pb_layout_controls a[data-open_tab="${tab}"]`); await page.waitForTimeout(900); };
// A role's yes/no switch (the slider next to its hidden select), clicked.
const toggle = (page: Page, role: string, name: string) => page.locator(`#et_pb_${role}_role .et_pb_yes_no_button_wrapper`, { has: page.locator(`select[name="${name}"]`) }).locator('.et_pb_yes_no_button').click();

// Options' rows as they are, and putting them back as they were (removing the ones the test added).
type Row = { option_value: string; autoload: string } | null;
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
// The admin page Divi lands on after an activation, loaded logged in (its one-time migrations run there, writing et_divi).
async function migrated(base: string) {
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
}

test('Divi: Role Editor', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		// The role tabs, as the reference lists them (the roles that can edit_posts).
		const context = await browser.newContext();
		const page = await context.newPage();
		await open(page, REF);
		const tabs = await Promise.all((await page.locator('#et_pb_layout_controls a[data-open_tab]').all()).map(async a => (await a.getAttribute('data-open_tab')) ?? ''));
		await context.close();
		expect(tabs.length).toBeGreaterThan(1);

		await compare(browser, 'divi-role-editor', (page, base) => open(page, base), { mask });
		for (const tab of tabs.slice(1)) { // the first (Administrator) is the one the page opens on
			await compare(browser, `divi-role-editor-${tab.replace(/^et_pb_role-|_options$/g, '')}`, async (page, base) => { await open(page, base); await roleTab(page, tab); }, { mask });
		}
		// The reset prompt and the import & export dialog, open.
		await compare(browser, 'divi-role-editor-reset', async (page, base) => {
			await open(page, base);
			await page.click('.et-pb-layout-buttons-reset');
			await page.waitForTimeout(600);
		}, { mask });
		await compare(browser, 'divi-role-editor-portability', async (page, base) => {
			await open(page, base);
			await page.click('.et-pb-portability-button');
			await page.waitForTimeout(600);
		}, { mask });

		// The page's HTML (nonces, hosts and where WordPress names itself normalised by htmldiff).
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all'], { encoding: 'utf8' });
		expect(out.startsWith('identical:'), out).toBe(true);
	} finally {
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// The options the save writes (compared), and the ajax cache transient it deletes (et_fb_delete_builder_assets), put back.
const COMPARED = ['et_pb_role_settings', 'et_divi'];
const TOUCHED = [...COMPARED, '_transient_et_builder_ajax_cache', '_transient_timeout_et_builder_ajax_cache'];

test('Divi: Role Editor saved', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, getRows(base, TOUCHED)]));
	try {
		// Both start from the reference's values, once it has run Divi's one-time migrations.
		await migrated(REF);
		putRows(OURS, getRows(REF, COMPARED));

		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			// Editor: two switches, a module, and the Library Settings section's toggle-all (all on: all turned off).
			await roleTab(page, 'et_pb_role-editor_options');
			await toggle(page, 'editor', 'ab_testing');
			await toggle(page, 'editor', 'add_module');
			await toggle(page, 'editor', 'et_pb_accordion');
			await page.locator('#et_pb_editor_role .et_pb_roles_section_container', { has: page.locator('h4', { hasText: 'Library Settings' }) }).locator('.et_pb_toggle_all').click();
			// Author: the Visual Builder, a settings tab and a settings type.
			await roleTab(page, 'et_pb_role-author_options');
			await toggle(page, 'author', 'use_visual_builder');
			await toggle(page, 'author', 'general_settings');
			await toggle(page, 'author', 'edit_colors');
			const [response] = await Promise.all([
				page.waitForResponse(r => r.url().includes('/wp-admin/admin-ajax.php') && (r.request().postData() ?? '').includes('action=et_pb_save_role_settings')),
				page.click('#et_pb_save_roles'),
			]);
			expect([response.status(), response.headers()['content-type'], await response.text()], `${base}: et_pb_save_role_settings's answer`)
				.toEqual([200, 'application/json; charset=UTF-8', '{"success":true}']);
			await page.reload();
			await page.waitForSelector('.et_pb_roles_main_container', { state: 'visible' });
			for (const [role, name] of [['editor', 'ab_testing'], ['editor', 'et_pb_accordion'], ['editor', 'save_library'], ['author', 'use_visual_builder'], ['author', 'edit_colors']]) {
				await expect(page.locator(`#et_pb_${role}_role select[name="${name}"]`), `${base}: ${role}'s ${name} saved`).toHaveValue('off');
			}
			await context.close();
		}
		// The reloaded page: the two roles' tabs.
		await compare(browser, 'divi-role-editor-saved-editor', async (page, base) => { await open(page, base); await roleTab(page, 'et_pb_role-editor_options'); }, { mask });
		await compare(browser, 'divi-role-editor-saved-author', async (page, base) => { await open(page, base); await roleTab(page, 'et_pb_role-author_options'); }, { mask });
		for (const name of COMPARED) same_option(name, 'after the save');
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all'], { encoding: 'utf8' });
		expect(out.startsWith('identical:'), `the page after the save: ${out}`).toBe(true);
	} finally {
		for (const base of [REF, OURS]) putRows(base, before[base]);
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
