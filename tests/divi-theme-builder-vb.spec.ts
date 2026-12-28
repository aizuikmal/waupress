// Feature 10h7b: Divi → the Visual Builder inside the Theme Builder (`?et_tb=1`): a header layout opened for editing at the URL
// the Theme Builder's app asks for (et_theme_builder_api_get_layout_url), side by side with the reference. The Default Website
// Template with a header layout (a section with a Text module) is made on both sites through the Theme Builder's own ajax
// actions, as in divi-theme-builder-site.spec.ts. Then: the layout's builder page (HTML identical: tools/htmldiff.ts --login
// --brand, per-request values normalised as in divi-visual-builder.spec.ts, the layout's id numbered), the screen once the app
// has mounted in the Theme Builder's modal (its Edit button), and the layout saved as the app saves it (et_fb_ajax_save with the builder data; ETBuilderBackend.layoutType is ''): the
// answer and the layout's post_content identical. Afterwards the template is saved without its header and the test's posts,
// meta, layout term and options are put back; ipsum is put back.
// 13h: the same for a body layout (a Text and a Post Content module) and a footer layout, all three in the Default Website
// Template, each opened from its Edit button; then the Visual Builder on a page under that template (/<page>/?et_fb=1: the
// page.php template, the header and footer layouts rendered empty for the app, its unified styles named after the layouts:
// et-core-unified-vb-tb-<header>-tb-<body>-tb-<footer>-<page>): HTML identical, the screen, and its save. The body layout has
// custom CSS of its own (made but never printed in the builder). Then the same builder page on the site, logged out (its unified
// styles with the layouts': the first view writes them, the next prints them): HTML identical both times, and the screen.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { compare, OURS, REF } from './compare';
import { d1, getRawOption, putRawOption, sql, wpcli } from './sites';

test.setTimeout(1_200_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 90_000 });
const TB_TYPES_SQL = ['et_theme_builder', 'et_template', 'et_header_layout', 'et_body_layout', 'et_footer_layout'].map(t => `'${t}'`).join(', ');
const V = '_builder_version="4.27.6" _module_preset="default" global_colors_info="{}"';
const HEADER = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Hello from the header</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;
const BODY = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Hello from the body</p>[/et_pb_text][et_pb_post_content ${V}][/et_pb_post_content][/et_pb_column][/et_pb_row][/et_pb_section]`;
const FOOTER = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Hello from the footer</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;
const PAGE_SLUG = 'bina-tb-vb-page';
const PAGE = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Hello from the page</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;
const DATE = '2026-12-01 10:00:00';
const BODY_CSS = '.et-l--body .et_pb_text_inner { letter-spacing: 1px; }';
const B = { _builder_version: '4.27.6', _module_preset: 'default', global_colors_info: '{}' };
// The layout's builder data as the app sends it back: the Text module's new content.
const EDITED = [{ type: 'et_pb_section', attrs: { ...B }, content: [{ type: 'et_pb_row', attrs: { ...B }, content: [
	{ type: 'et_pb_column', attrs: { ...B, type: '4_4' }, content: [{ type: 'et_pb_text', attrs: { ...B }, content: '<p>Edited <em>in the Theme Builder</em>.</p>' }] },
] }] }];

async function fetch_retry(url: string, init?: RequestInit): Promise<Response> {
	try { return await fetch(url, init); } catch { await new Promise(r => setTimeout(r, 2000)); return fetch(url, init); }
}
async function cookie(base: string): Promise<string> {
	const login = () => fetch_retry(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const c = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch_retry(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie: c } }); // Divi's one-time migrations
	return c;
}
async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}

function rows(base: string, query: string): Record<string, string>[] {
	const list = base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
		: d1(query);
	return list.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? 'NULL' : String(v)])));
}
const one = (base: string, query: string) => Number(Object.values(rows(base, query)[0] ?? {})[0] ?? 0);
const hasLayoutTerm = (base: string) => one(base, "SELECT COUNT(*) AS n FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'layout_type' AND t.slug = 'layout'") > 0;

type Row = { option_value: string; autoload: string } | null;
const OPTIONS = ['_et_builder_gf_feature_cache', '_et_builder_da_feature_cache', '_site_transient_available_translations', '_site_transient_timeout_available_translations'];
const getRows = (base: string): Record<string, Row> => Object.fromEntries(OPTIONS.map(name => [name, rows(base, `SELECT option_value, autoload FROM wp_options WHERE option_name = '${name}'`)[0] as Row ?? null]));
function putRows(base: string, saved: Record<string, Row>) {
	if (base === REF) {
		wpcli('eval', `global $wpdb; foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify(saved)).toString('base64')}'), true) as $n => $row) { $wpdb->delete($wpdb->options, ['option_name' => $n]); if ($row) $wpdb->insert($wpdb->options, ['option_name' => $n, 'option_value' => $row['option_value'], 'autoload' => $row['autoload']]); } wp_cache_flush();`);
		return;
	}
	for (const [name, row] of Object.entries(saved)) {
		d1(`DELETE FROM wp_options WHERE option_name = '${name}'`);
		if (row) d1(`INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('${name}', '${row.option_value.replace(/'/g, "''")}', '${row.autoload}')`);
	}
}

// The Theme Builder's ajax actions on one site (as in divi-theme-builder-site.spec.ts). `header`: '' makes a header layout and
// saves it in the Default Website Template, '0' saves the template without one. Returns the layout's id and builder URL.
async function saveTemplate(page: Page, base: string, header: string): Promise<{ id: string; url: string }> {
	return (await saveTemplateLayouts(page, base, header === '' ? ['header'] : [])).header ?? { id: header, url: '' };
}

// The same with a new layout for each area in `make` (in the Default Website Template; the other areas off). Returns each
// layout's id and builder URL.
async function saveTemplateLayouts(page: Page, base: string, make: string[]): Promise<Record<string, { id: string; url: string }>> {
	await login(page, base);
	await page.goto(`${base}/wp-admin/admin.php?page=et_theme_builder`);
	await page.waitForFunction('!!window.et_theme_builder_bundle');
	return page.evaluate(async (make: string[]) => {
		const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { post(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
		const { api, nonces } = w.et_theme_builder_bundle.config;
		const post = (action: string, data: Record<string, unknown>) => new Promise<{ success: boolean; data?: Record<string, unknown> }>((resolve, reject) =>
			w.jQuery.post(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r as { success: boolean })).fail(x => reject(new Error(`${action}: ${x.status} ${x.responseText}`))));
		const made: Record<string, { id: string; url: string }> = {};
		for (const area of make) {
			const id = String((await post('et_theme_builder_api_create_layout', { layout_type: area })).data?.id);
			made[area] = { id, url: String((await post('et_theme_builder_api_get_layout_url', { layout_id: id })).data?.editUrl) };
		}
		const off = { id: '0', enabled: '1' };
		const layout = (area: string) => (made[area] ? { id: made[area].id, enabled: '1' } : off);
		await post('et_theme_builder_api_save', {
			live: '1', first_request: '1', last_request: '1', hasDefault: '0',
			templates: [{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: layout('header'), body: layout('body'), footer: layout('footer') } }],
		});
		return made;
	}, make);
}

// What differs between the two sites' pages and is not a difference (as divi-visual-builder.spec.ts): the cached files' names,
// nonces, the modules cache id, the layout's modified time, the Countdown Timer's default, utils' time, the layout's id.
function normalise(line: string, ids: string[]): string {
	return line.replace(/(\/et-cache\/[\w-]+\/(?:helpers|definitions)-[\w-]+-)\d+(\.js)/g, '$1TIME$2')
		.replace(/("[A-Za-z_]+":")[0-9a-f]{10}"/g, '$1NONCE"')
		.replace(/(_wpnonce=|_wp_unfiltered_html_comment_disabled\\" value=\\")[0-9a-f]{10}/g, '$1NONCE') // (in the Comments module's preview)
		.replace(/("module_cache_filename_id":")[^"]*"/g, '$1ID"')
		.replace(/("post_modified(?:_gmt)?":")[^"]*"/g, '$1TIME"')
		.replace(/("date_time":")\d{4}-\d\d-\d\d \d\d:\d\d"/g, '$1TIME"')
		.replace(/("time":")\d+"/g, '$1TIME"')
		.replace(new RegExp(`(?<![\\w.])(?:${ids.join('|')})(?![\\w]|\\.\\d)`, 'g'), 'LAYOUT_ID');
}

// The layout opened as the Theme Builder opens it: its Edit button makes a modal with the builder URL in an app frame; the app
// removes its preloader once it has mounted.
async function open(page: Page, base: string, area = 0) {
	await login(page, base);
	await page.goto(`${base}/wp-admin/admin.php?page=et_theme_builder`);
	await page.waitForSelector('.et-tb-template', { timeout: 30_000 });
	await page.locator('.et-tb-layout--global button[data-tip="Edit"]').nth(area).click();
	await page.waitForSelector('iframe.et-fb-app-frame--theme-builder', { timeout: 30_000 });
	await page.frameLocator('iframe.et-fb-app-frame--theme-builder').locator('#et-fb-app:not(.et-fb-page-preloading)').waitFor({ timeout: 90_000 });
	await page.waitForLoadState('networkidle');
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(2500);
}

const post_content = (base: string, id: string) => (base === REF
	? JSON.parse(wpcli('eval', `echo json_encode(get_post_field('post_content', ${Number(id)}, 'raw'));`)) as string
	: String(d1(`SELECT post_content FROM wp_posts WHERE ID = ${Number(id)}`)[0]?.post_content ?? ''));

type Before = Record<string, { rows: Record<string, Row>; max: number; layout_term: boolean; et_divi: string | null }>;
const KEPT = 'tests/out/divi-tb-vb-kept.json';
// The template saved without its header (the save clears the pages' dynamic assets files), then the test's rows put back.
async function cleanup(browser: Browser, before: Before, made: Map<string, { id: string; url: string }>) {
	for (const base of [REF, OURS]) {
		if (made.has(base)) {
			const context = await browser.newContext();
			await saveTemplate(await context.newPage(), base, '0');
			await context.close();
		}
		const after = before[base].max;
		sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${after}`);
		sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${after}`);
		sql(base, `DELETE FROM wp_posts WHERE ID > ${after}`);
		if (!before[base].layout_term) {
			sql(base, "DELETE FROM wp_term_taxonomy WHERE taxonomy = 'layout_type' AND term_id IN (SELECT term_id FROM wp_terms WHERE slug = 'layout')");
			sql(base, "DELETE FROM wp_terms WHERE slug = 'layout' AND term_id NOT IN (SELECT term_id FROM wp_term_taxonomy)");
		}
		if (base === REF) wpcli('cache', 'flush');
		putRows(base, before[base].rows);
		if (before[base].et_divi !== null) putRawOption(base, 'et_divi', before[base].et_divi!);
	}
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
}

test('Divi: a header layout in the Visual Builder of the Theme Builder', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	if (existsSync(KEPT)) { // a KEEP=1 run's rows, put back first
		const kept = JSON.parse(readFileSync(KEPT, 'utf8')) as { before: Before; made: [string, { id: string; url: string }][] };
		await cleanup(browser, kept.before, new Map(kept.made));
		renameSync(KEPT, `${KEPT}.done`);
		if (process.env.CLEANUP) return;
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	}
	const before: Before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), layout_term: hasLayoutTerm(base), et_divi: getRawOption(base, 'et_divi') }]));
	const made = new Map<string, { id: string; url: string }>();
	const cookies: Record<string, string> = {};
	try {
		for (const base of [REF, OURS]) {
			cookies[base] = await cookie(base);
			expect(one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const layout = await saveTemplate(await context.newPage(), base, '');
			await context.close();
			made.set(base, layout);
			sql(base, `UPDATE wp_posts SET post_content = '${HEADER.replace(/'/g, "''")}' WHERE ID = ${Number(layout.id)}`);
			// (the same dates on both sites: the builder data prints them)
			sql(base, `UPDATE wp_posts SET post_date = '${DATE}', post_date_gmt = '${DATE}', post_modified = '${DATE}', post_modified_gmt = '${DATE}' WHERE ID = ${Number(layout.id)}`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const paths = Object.fromEntries([REF, OURS].map(base => { const u = new URL(made.get(base)!.url.replaceAll('&amp;', '&')); return [base, u.pathname + u.search]; }));
		expect(paths[OURS].replaceAll(made.get(OURS)!.id, 'ID'), 'the layout\'s builder URL').toBe(paths[REF].replaceAll(made.get(REF)!.id, 'ID'));
		// The first view writes the cached files (and turns the product tour off for the user).
		for (const base of [REF, OURS]) expect((await fetch_retry(base + paths[base], { headers: { cookie: cookies[base] } })).status, `${base}: the first view`).toBe(200);
		const ids = [made.get(REF)!.id, made.get(OURS)!.id];
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', paths[REF], '--login', '--brand', '--all'], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, OURS_PATH: paths[OURS] } });
		if (!out.startsWith('identical:')) {
			const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1), ids));
			expect(lines('+'), out.slice(0, 20_000)).toEqual(lines('-'));
		}
		await compare(browser, 'divi-tb-vb-header', (page, base) => open(page, base), {});
		// The save, as the app posts it (ETBuilderBackendDynamic.nonces.renderSave).
		const answers: Record<string, unknown> = {};
		for (const base of [REF, OURS]) {
			const html = await (await fetch_retry(base + paths[base], { headers: { cookie: cookies[base] } })).text();
			const nonce = html.match(/"renderSave":"([0-9a-f]{10})"/)?.[1];
			expect(nonce, `${base}: the save nonce`).toBeTruthy();
			const body = new URLSearchParams({ action: 'et_fb_ajax_save', et_fb_save_nonce: nonce!, post_id: made.get(base)!.id, 'options[status]': 'publish', modules: JSON.stringify(EDITED), layout_type: '' });
			answers[base] = await (await fetch_retry(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: cookies[base] } })).json();
		}
		expect(answers[OURS], 'the save answer').toEqual(answers[REF]);
		expect((answers[REF] as { success: boolean }).success, 'the reference saved').toBe(true);
		expect(post_content(OURS, made.get(OURS)!.id), 'the saved post_content').toBe(post_content(REF, made.get(REF)!.id));
	} finally {
		// (KEEP=1, while porting: the rows stay for tools/htmldiff.ts; the next run with CLEANUP=1 puts them back)
		if (process.env.KEEP) writeFileSync(KEPT, JSON.stringify({ before, made: [...made] }));
		else await cleanup(browser, before, made);
	}
});

// The page opened in the Visual Builder from the toolbar (as divi-visual-builder.spec.ts): boot.js makes the app's frame.
async function open_page(page: Page, base: string, path: string) {
	await login(page, base);
	await page.goto(base + path);
	await page.waitForSelector('iframe#et-fb-app-frame', { timeout: 90_000 });
	// (the app mounts one #et-fb-app per area: the page's is the main one)
	await page.frameLocator('iframe#et-fb-app-frame').locator('#et-fb-app.et-fb-app--main:not(.et-fb-page-preloading)').waitFor({ timeout: 90_000 });
	await page.waitForLoadState('networkidle');
	await page.evaluate('document.fonts.ready');
	await page.waitForTimeout(2500);
}

// One builder page on both sites: HTML identical (normalised, the test's post ids numbered), then the save as the app posts it.
async function builder_page(paths: Record<string, string>, ids: string[]) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', paths[REF], '--login', '--brand', '--all'], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, OURS_PATH: paths[OURS] } });
	if (!out.startsWith('identical:')) {
		writeFileSync(`tests/out/divi-tb-vb-${paths[REF].split('/')[1]}.diff`, out); // (the whole diff, while porting)
		const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1), ids));
		expect(lines('+'), `${paths[REF]}\n${out.slice(0, 20_000)}`).toEqual(lines('-'));
	}
}
async function save(paths: Record<string, string>, post_ids: Record<string, string>, cookies: Record<string, string>) {
	const answers: Record<string, unknown> = {};
	for (const base of [REF, OURS]) {
		const html = await (await fetch_retry(base + paths[base], { headers: { cookie: cookies[base] } })).text();
		const nonce = html.match(/"renderSave":"([0-9a-f]{10})"/)?.[1];
		expect(nonce, `${base}: the save nonce`).toBeTruthy();
		const body = new URLSearchParams({ action: 'et_fb_ajax_save', et_fb_save_nonce: nonce!, post_id: post_ids[base], 'options[status]': 'publish', modules: JSON.stringify(EDITED), layout_type: '' });
		answers[base] = await (await fetch_retry(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: cookies[base] } })).json();
	}
	expect(answers[OURS], `${paths[REF]}: the save answer`).toEqual(answers[REF]);
	expect((answers[REF] as { success: boolean }).success, 'the reference saved').toBe(true);
	expect(post_content(OURS, post_ids[OURS]), `${paths[REF]}: the saved post_content`).toBe(post_content(REF, post_ids[REF]));
}

test('Divi: body and footer layouts in the Visual Builder of the Theme Builder, and a page under their template', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	if (existsSync(KEPT)) { // a KEEP=1 run's rows, put back first
		const kept = JSON.parse(readFileSync(KEPT, 'utf8')) as { before: Before; made: [string, { id: string; url: string }][] };
		await cleanup(browser, kept.before, new Map(kept.made));
		renameSync(KEPT, `${KEPT}.done`);
		if (process.env.CLEANUP) return;
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	}
	const before: Before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), layout_term: hasLayoutTerm(base), et_divi: getRawOption(base, 'et_divi') }]));
	const made = new Map<string, { id: string; url: string }>(); // (cleanup: the sites whose template was saved)
	const layouts: Record<string, Record<string, { id: string; url: string }>> = {};
	const cookies: Record<string, string> = {};
	const pages: Record<string, string> = {};
	try {
		for (const base of [REF, OURS]) {
			cookies[base] = await cookie(base);
			expect(one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			layouts[base] = await saveTemplateLayouts(await context.newPage(), base, ['header', 'body', 'footer']);
			await context.close();
			made.set(base, layouts[base].header);
			for (const [area, content] of [['header', HEADER], ['body', BODY], ['footer', FOOTER]]) {
				const id = Number(layouts[base][area].id);
				sql(base, `UPDATE wp_posts SET post_content = '${content.replace(/'/g, "''")}', post_date = '${DATE}', post_date_gmt = '${DATE}', post_modified = '${DATE}', post_modified_gmt = '${DATE}' WHERE ID = ${id}`);
			}
			// The body layout's own custom CSS (in its builder, and in the page's styles on the site).
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${Number(layouts[base].body.id)}, '_et_pb_custom_css', '${BODY_CSS}')`);
			// The page under the template (a builder page, as divi-visual-builder.spec.ts makes it).
			const nonce = await (await fetch_retry(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie: cookies[base] } })).text();
			const res = await fetch_retry(`${base}/wp-json/wp/v2/pages`, {
				method: 'POST', headers: { cookie: cookies[base], 'X-WP-Nonce': nonce, 'Content-Type': 'application/json' },
				body: JSON.stringify({ title: PAGE_SLUG, slug: PAGE_SLUG, content: PAGE, status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
			});
			pages[base] = String(((await res.json()) as { id: number }).id);
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${pages[base]}, '_et_pb_use_builder', 'on')`);
			// (no page creation picker: the app opens on the areas)
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${pages[base]}, '_et_pb_show_page_creation', 'off')`);
			sql(base, `UPDATE wp_posts SET post_modified = '${DATE}', post_modified_gmt = '${DATE}' WHERE ID = ${pages[base]}`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const ids = [REF, OURS].flatMap(base => [...['header', 'body', 'footer'].map(a => layouts[base][a].id), pages[base]]);
		for (const [i, area] of ['body', 'footer'].entries()) {
			const paths = Object.fromEntries([REF, OURS].map(base => { const u = new URL(layouts[base][area].url.replaceAll('&amp;', '&')); return [base, u.pathname + u.search]; }));
			expect(paths[OURS].replaceAll(layouts[OURS][area].id, 'ID'), `the ${area} layout's builder URL`).toBe(paths[REF].replaceAll(layouts[REF][area].id, 'ID'));
			// The first view writes the cached files (and turns the product tour off for the user).
			for (const base of [REF, OURS]) expect((await fetch_retry(base + paths[base], { headers: { cookie: cookies[base] } })).status, `${base}: the ${area} layout's first view`).toBe(200);
			const post_ids = Object.fromEntries([REF, OURS].map(base => [base, layouts[base][area].id]));
			await builder_page(paths, ids);
			await compare(browser, `divi-tb-vb-${area}`, (page, base) => open(page, base, i + 1), {});
			await save(paths, post_ids, cookies);
		}
		// The page under the template, in the Visual Builder (the body layout's Post Content module back: the save above took it out).
		for (const base of [REF, OURS]) {
			sql(base, `UPDATE wp_posts SET post_content = '${BODY.replace(/'/g, "''")}', post_modified = '${DATE}', post_modified_gmt = '${DATE}' WHERE ID = ${Number(layouts[base].body.id)}`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const paths = Object.fromEntries([REF, OURS].map(base => [base, `/${PAGE_SLUG}/?et_fb=1&PageSpeed=off`]));
		for (const base of [REF, OURS]) expect((await fetch_retry(base + paths[base], { headers: { cookie: cookies[base] } })).status, `${base}: the page's first view`).toBe(200);
		await builder_page(paths, ids);
		await compare(browser, 'divi-tb-vb-page', (page, base) => open_page(page, base, paths[base]), { mask: ['#wp-admin-bar-wp-logo'] });
		await save(paths, pages, cookies);
		// The builder page on the site, logged out, under the template: its unified styles (the Customizer's CSS, the layouts' and
		// its own) in et-core-unified-tb-<header>-tb-<body>-tb-<footer>-<page>; the first view writes the files, the next one prints them.
		const site_ids = `--ids=${[REF, OURS].map(base => [...['header', 'body', 'footer'].map(a => layouts[base][a].id), pages[base]].join(',')).join(':')}`;
		for (const when of ['the first view', 'a later view']) {
			const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', `/${PAGE_SLUG}/`, '--all', '--brand', site_ids], { encoding: 'utf8', maxBuffer: 1 << 28 });
			expect(out.startsWith('identical:'), `/${PAGE_SLUG}/ on the site, ${when}: ${out.slice(0, 20_000)}`).toBe(true);
		}
		await compare(browser, 'divi-tb-vb-page-site', async (page, base) => {
			await page.goto(`${base}/${PAGE_SLUG}/`);
			await page.waitForLoadState('load');
			await page.evaluate('document.fonts.ready');
			await page.waitForTimeout(600);
		});
	} finally {
		if (process.env.KEEP) writeFileSync(KEPT, JSON.stringify({ before, made: [...made] }));
		else await cleanup(browser, before, made);
	}
});
