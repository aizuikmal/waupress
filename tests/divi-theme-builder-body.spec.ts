// Feature 13h: Theme Builder templates on the public site with a body layout and conditions, Divi active, side by side with the
// reference. Made on both sites through the Theme Builder's own ajax actions (as divi-theme-builder-site.spec.ts does): the
// Default Website Template with a header, a body and a footer layout (the body: a Post Content module, then a Text module with
// non-default settings, and the layout's custom CSS), and a second template used on the News category's archive and on all
// posts, excluded from one post, with a header layout of its own (a Text module with a background). The layouts' content (and
// the body's custom CSS) is written to both sites' rows the same way. Then the home page, a post (the second template), the
// excluded post (the default template's body around the post), a page, the News category (the second template), another
// category and the 404, logged out and in: each opened twice (the first view writes Divi's et-cache files: the layouts' module
// styles among them), the screens and the HTML identical (the layouts' ids numbered), and the HTML of the first view too.
// Afterwards the templates are saved as one Default Website Template without layouts (Divi clears the pages' dynamic assets
// files then) and the test's posts, meta, layout term and options are put back. KEEP=1 leaves the rows for tools/htmldiff.ts;
// the next run puts them back first (CLEANUP=1 only that).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { compare, OURS, REF } from './compare';
import { login } from './login';
import { bump_post_ids, d1, restore_post_ids, sql, wpcli } from './sites';

test.setTimeout(3_600_000);
test.use({ actionTimeout: 30_000 });
// POST is Hello world (the second template), EXCLUDED a post the second template is excluded from: their permalinks as the
// reference gives them.
const PAGES = ['/', 'POST', 'EXCLUDED', '/sample-page/', '/category/news/', '/category/reviews/', '/wauh7-no-such-page/'];
const EXCLUDED_ID = 5;
const NEWS_ID = 2; // the News category's term id (the same on both sites: ours is cloned from the reference)
const mask = ['#wp-admin-bar-wp-logo'];
const TB_TYPES_SQL = ['et_theme_builder', 'et_template', 'et_header_layout', 'et_body_layout', 'et_footer_layout'].map(t => `'${t}'`).join(', ');
const DEFAULTS = '_builder_version="4.27.6" _module_preset="default" global_colors_info="{}"';
const section = (modules: string) => `[et_pb_section fb_built="1" ${DEFAULTS}][et_pb_row ${DEFAULTS}][et_pb_column type="4_4" ${DEFAULTS}]${modules}[/et_pb_column][/et_pb_row][/et_pb_section]`;
// The layouts' content: the default template's header, body and footer; the second template's header.
const CONTENT = {
	header: section(`[et_pb_text ${DEFAULTS}]<p>Hello from the header</p>[/et_pb_text]`),
	body: section(`[et_pb_post_content ${DEFAULTS}][/et_pb_post_content]`)
		+ section(`[et_pb_text background_color="#e8f0ff" custom_padding="20px|20px|20px|20px|false|false" ${DEFAULTS}]<p>Hello from the body</p>[/et_pb_text]`),
	footer: section(`[et_pb_text ${DEFAULTS}]<p>Hello from the footer</p>[/et_pb_text]`),
	news: section(`[et_pb_text background_color="#fdf0d5" ${DEFAULTS}]<p>Hello from the news header</p>[/et_pb_text]`),
};
const BODY_CSS = '.et-l--body .et_pb_text_inner { letter-spacing: 1px; }';
type Area = keyof typeof CONTENT;

// The admin page Divi lands on after an activation, loaded logged in (its one-time migrations and onboarding redirect).
async function migrated(base: string) {
	// (a socket the test process kept alive from an earlier spec can be closed by the server as it is reused: tried once more)
	const fetch = (url: string, init?: RequestInit) => globalThis.fetch(url, init).catch((e: Error) => {
		console.log(`${base}: ${String(e.cause ?? e)}, tried again`);
		return globalThis.fetch(url, init);
	});
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
}

// SQL rows from either site (everything as strings).
function rows(base: string, query: string): Record<string, string>[] {
	const list = base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
		: d1(query);
	return list.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? 'NULL' : String(v)])));
}
const one = (base: string, query: string) => Number(Object.values(rows(base, query)[0] ?? {})[0] ?? 0);
const hasLayoutTerm = (base: string) => one(base, "SELECT COUNT(*) AS n FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'layout_type' AND t.slug = 'layout'") > 0;

// Options the Theme Builder's save clears or the pages' views write, as they are, and putting them back.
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

// The Theme Builder's ajax actions on one site, with the nonces of its page's data blob (as the app posts them, jQuery.post).
// With `make`, the four layouts are made first and the two templates saved live; without, one Default Website Template with
// no layouts is saved (what the cleanup leaves). Returns the layouts' ids.
async function saveTemplates(page: Page, base: string, make: boolean): Promise<Record<Area, string>> {
	await login(page, base);
	await page.goto(`${base}/wp-admin/admin.php?page=et_theme_builder`);
	await page.waitForFunction('!!window.et_theme_builder_bundle');
	return page.evaluate(async ({ make, news, excluded }) => {
		const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { post(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
		const { api, nonces } = w.et_theme_builder_bundle.config;
		const post = (action: string, data: Record<string, unknown>) => new Promise<{ success: boolean; data?: Record<string, unknown> }>((resolve, reject) =>
			w.jQuery.post(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r as { success: boolean })).fail(x => reject(new Error(`${action}: ${x.status} ${x.responseText}`))));
		const off = { id: '0', enabled: '1' };
		if (!make) {
			await post('et_theme_builder_api_save', {
				live: '1', first_request: '1', last_request: '1', hasDefault: '0',
				templates: [{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: off, body: off, footer: off } }],
			});
			return { header: '', body: '', footer: '', news: '' };
		}
		const ids: Record<string, string> = {};
		for (const [area, type] of [['header', 'header'], ['body', 'body'], ['footer', 'footer'], ['news', 'header']]) {
			ids[area] = String((await post('et_theme_builder_api_create_layout', { layout_type: type })).data?.id);
		}
		const on = (id: string) => ({ id, enabled: '1' });
		await post('et_theme_builder_api_save', {
			live: '1', first_request: '1', last_request: '1', hasDefault: '0',
			templates: [
				{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: on(ids.header), body: on(ids.body), footer: on(ids.footer) } },
				{
					id: 'unsaved_news', title: 'News', autogenerated_title: '0', default: '0', enabled: '1',
					use_on: [`archive:taxonomy:category:term:id:${news}`, 'singular:post_type:post:all'], exclude_from: [`singular:post_type:post:id:${excluded}`],
					layouts: { header: on(ids.news), body: off, footer: off },
				},
			],
		});
		return ids as Record<Area, string>;
	}, { make, news: NEWS_ID, excluded: EXCLUDED_ID });
}

type Before = Record<string, { rows: Record<string, Row>; max: number; layout_term: boolean; seq?: number }>;
// The test's posts get ids from FIRST on (numbered in the pages: smaller ids could be other numbers there).
const FIRST = 7800000;
const KEPT = 'tests/out/divi-tb-body-kept.json';

async function cleanup(browser: Browser, before: Before, made: Map<string, Record<Area, string>>) {
	for (const base of [REF, OURS]) {
		if (made.has(base)) {
			// The templates without layouts: the save clears the pages' dynamic assets files (remove_static_resources).
			const context = await browser.newContext();
			await saveTemplates(await context.newPage(), base, false);
			await context.close();
		}
		const after = before[base].max;
		sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${after}`);
		sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${after}`);
		sql(base, `DELETE FROM wp_posts WHERE ID > ${after}`);
		if (before[base].seq !== undefined) restore_post_ids(base, after, before[base].seq!);
		if (!before[base].layout_term) {
			sql(base, "DELETE FROM wp_term_taxonomy WHERE taxonomy = 'layout_type' AND term_id IN (SELECT term_id FROM wp_terms WHERE slug = 'layout')");
			sql(base, "DELETE FROM wp_terms WHERE slug = 'layout' AND term_id NOT IN (SELECT term_id FROM wp_term_taxonomy)");
		}
		if (base === REF) wpcli('cache', 'flush');
		putRows(base, before[base].rows);
	}
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
}

test('Divi: Theme Builder body layouts and template conditions on the site', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	if (existsSync(KEPT)) { // a KEEP=1 run's rows, put back first
		const kept = JSON.parse(readFileSync(KEPT, 'utf8')) as { before: Before; made: [string, Record<Area, string>][] };
		await cleanup(browser, kept.before, new Map(kept.made));
		renameSync(KEPT, `${KEPT}.done`);
		if (process.env.CLEANUP) return;
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	}
	const before: Before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), layout_term: hasLayoutTerm(base), seq: bump_post_ids(base, FIRST) }]));
	const made = new Map<string, Record<Area, string>>(); // each site's layout ids
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const ids = await saveTemplates(await context.newPage(), base, true);
			await context.close();
			made.set(base, ids);
			for (const area of Object.keys(CONTENT) as Area[]) sql(base, `UPDATE wp_posts SET post_content = '${CONTENT[area].replace(/'/g, "''")}' WHERE ID = ${Number(ids[area])}`);
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${Number(ids.body)}, '_et_pb_custom_css', '${BODY_CSS}')`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const link = async (id: number) => new URL(((await (await fetch(`${REF}/wp-json/wp/v2/posts/${id}?_fields=link`)).json()) as { link: string }).link).pathname;
		const links: Record<string, string> = { POST: await link(1), EXCLUDED: await link(EXCLUDED_ID) };
		// (each site's layout ids, in their et-cache files' names and the layouts' classes, numbered: htmldiff --ids)
		const areas = Object.keys(CONTENT) as Area[];
		const ids = `--ids=${areas.map(a => made.get(REF)![a]).join(',')}:${areas.map(a => made.get(OURS)![a]).join(',')}`;
		for (const path of PAGES.map(p => links[p] ?? p)) {
			for (const logged_in of [false, true]) {
				const name = `divi-tb-body${path.replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}${logged_in ? '-in' : ''}`;
				const htmldiff = (when: string) => {
					const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all', '--brand', ids, ...(logged_in ? ['--login'] : [])], { encoding: 'utf8' });
					expect(out.startsWith('identical:'), `${path}${logged_in ? ' (logged in)' : ''}, ${when}: ${out}`).toBe(true);
				};
				// The first view (logged out): the files it writes, the styles it prints inline in the footer.
				if (!logged_in) htmldiff('the first view');
				await compare(browser, name, async (page, base) => {
					if (logged_in) await login(page, base);
					for (let i = 0; i < 2; i++) { await page.goto(base + path); await page.waitForLoadState('load'); }
					await page.evaluate('document.fonts.ready');
					await page.waitForTimeout(600);
				}, { mask });
				htmldiff('a later view');
			}
		}
	} finally {
		// (KEEP=1, while porting: the rows stay for tools/htmldiff.ts; the next run with CLEANUP=1 puts them back)
		if (process.env.KEEP) writeFileSync(KEPT, JSON.stringify({ before, made: [...made] }));
		else await cleanup(browser, before, made);
	}
});

// 13h: the same templates with the builder's styles forced inline (the module design resource: no et-cache files, the styles
// printed in the footer): Divi's "Static CSS File Generation" off, then "Output Styles Inline" (styles in the footer) on; and a
// password protected page (its unified resource forced inline). A post (the second template), the protected page, the News
// category (each layout's own resource) and the 404, logged out: HTML identical (layout ids numbered), a post's screen.
test('Divi: Theme Builder layouts with the builder styles inline', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const { getRawOption, putRawOption } = await import('./sites');
	const before: Before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), layout_term: hasLayoutTerm(base), seq: bump_post_ids(base, FIRST) }]));
	const et_divi = Object.fromEntries([REF, OURS].map(base => [base, getRawOption(base, 'et_divi')]));
	const PROTECTED_ID = 2; // the Sample Page
	const made = new Map<string, Record<Area, string>>();
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const ids = await saveTemplates(await context.newPage(), base, true);
			await context.close();
			made.set(base, ids);
			for (const area of Object.keys(CONTENT) as Area[]) sql(base, `UPDATE wp_posts SET post_content = '${CONTENT[area].replace(/'/g, "''")}' WHERE ID = ${Number(ids[area])}`);
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${Number(ids.body)}, '_et_pb_custom_css', '${BODY_CSS}')`);
			sql(base, `UPDATE wp_posts SET post_password = 'bina' WHERE ID = ${PROTECTED_ID}`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const link = async (id: number) => new URL(((await (await fetch(`${REF}/wp-json/wp/v2/posts/${id}?_fields=link`)).json()) as { link: string }).link).pathname;
		const post_path = await link(1);
		const areas = Object.keys(CONTENT) as Area[];
		const ids = `--ids=${areas.map(a => made.get(REF)![a]).join(',')}:${areas.map(a => made.get(OURS)![a]).join(',')}`;
		// Divi's option on the reference, the same serialized value on ours (ours is cloned from it); as Theme Options' save does,
		// every et-cache file goes (ours: its files' stamp has the option in it).
		const set_divi_option = (name: string, value: string) => {
			wpcli('eval', `$o = get_option('et_divi'); $o['${name}'] = '${value}'; update_option('et_divi', $o); ET_Core_PageResource::do_remove_static_resources('all', 'all', true);`);
			putRawOption(OURS, 'et_divi', getRawOption(REF, 'et_divi')!);
			// (and the dynamic assets' detection caches it purges: ET_Builder_Dynamic_Assets_Feature::purge_cache(), the posts' meta)
			d1("DELETE FROM wp_options WHERE option_name = '_et_builder_da_feature_cache'");
			d1("DELETE FROM wp_postmeta WHERE meta_key IN ('_et_dynamic_cached_shortcodes', '_et_dynamic_cached_attributes')");
		};
		for (const [name, value] of [['et_pb_static_css_file', 'off'], ['et_pb_css_in_footer', 'on']] as const) {
			set_divi_option(name, value);
			for (const path of [post_path, '/sample-page/', '/category/news/', '/wauh7-no-such-page/']) {
				const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all', '--brand', ids], { encoding: 'utf8' });
				expect(out.startsWith('identical:'), `${name} ${value}, ${path}: ${out}`).toBe(true);
			}
			await compare(browser, `divi-tb-body-inline-${name}`, async (page, base) => {
				await page.goto(base + post_path);
				await page.waitForLoadState('load');
				await page.evaluate('document.fonts.ready');
				await page.waitForTimeout(600);
			}, { mask });
			if (et_divi[REF] !== null) putRawOption(REF, 'et_divi', et_divi[REF]!);
			if (et_divi[OURS] !== null) putRawOption(OURS, 'et_divi', et_divi[OURS]!);
		}
	} finally {
		for (const base of [REF, OURS]) {
			sql(base, `UPDATE wp_posts SET post_password = '' WHERE ID = ${PROTECTED_ID}`);
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		await cleanup(browser, before, made);
	}
});

// 13h: the Default Website Template with a footer layout only: the theme's own header around it (theme-header.php, Divi's
// partial for a template that does not replace the header). The home page, a post, a page, a category and the 404, logged out
// and in: HTML identical (the layout's id numbered), the screens.
test('Divi: a Theme Builder footer under the theme\'s own header', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before: Before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), layout_term: hasLayoutTerm(base), seq: bump_post_ids(base, FIRST) }]));
	const made = new Map<string, Record<Area, string>>();
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await login(page, base);
			await page.goto(`${base}/wp-admin/admin.php?page=et_theme_builder`);
			await page.waitForFunction('!!window.et_theme_builder_bundle');
			const footer = await page.evaluate(async () => {
				const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { post(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
				const { api, nonces } = w.et_theme_builder_bundle.config;
				const post = (action: string, data: Record<string, unknown>) => new Promise<{ success: boolean; data?: Record<string, unknown> }>((resolve, reject) =>
					w.jQuery.post(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r as { success: boolean })).fail(x => reject(new Error(`${action}: ${x.status} ${x.responseText}`))));
				const id = String((await post('et_theme_builder_api_create_layout', { layout_type: 'footer' })).data?.id);
				const off = { id: '0', enabled: '1' };
				await post('et_theme_builder_api_save', {
					live: '1', first_request: '1', last_request: '1', hasDefault: '0',
					templates: [{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: off, body: off, footer: { id, enabled: '1' } } }],
				});
				return id;
			});
			await context.close();
			made.set(base, { header: '', body: '', footer, news: '' });
			sql(base, `UPDATE wp_posts SET post_content = '${CONTENT.footer.replace(/'/g, "''")}' WHERE ID = ${Number(footer)}`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const link = async (id: number) => new URL(((await (await fetch(`${REF}/wp-json/wp/v2/posts/${id}?_fields=link`)).json()) as { link: string }).link).pathname;
		const ids = `--ids=${made.get(REF)!.footer}:${made.get(OURS)!.footer}`;
		for (const path of ['/', await link(1), '/sample-page/', '/category/news/', '/wauh7-no-such-page/']) {
			for (const logged_in of [false, true]) {
				const name = `divi-tb-footer-only${path.replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}${logged_in ? '-in' : ''}`;
				await compare(browser, name, async (page, base) => {
					if (logged_in) await login(page, base);
					for (let i = 0; i < 2; i++) { await page.goto(base + path); await page.waitForLoadState('load'); }
					await page.evaluate('document.fonts.ready');
					await page.waitForTimeout(600);
				}, { mask });
				const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all', '--brand', ids, ...(logged_in ? ['--login'] : [])], { encoding: 'utf8' });
				expect(out.startsWith('identical:'), `${path}${logged_in ? ' (logged in)' : ''}: ${out}`).toBe(true);
			}
		}
	} finally {
		await cleanup(browser, before, made);
	}
});
