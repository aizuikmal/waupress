// Feature 10h7a: a Theme Builder template on the public site, Divi active, side by side with the reference. A global header
// (the Default Website Template with a header layout holding a Text module) is made on both sites through the Theme Builder's
// own ajax actions, as in divi-theme-builder.spec.ts; the layout's content is written to both sites' rows the same way (what
// the Visual Builder inside the Theme Builder would save: 10h7b). Then the home page, a post (with a comment), a page, a
// category archive and the 404, logged out and in: each opened twice (the first view writes Divi's et-cache files, the late
// assets of the 404 among them), the screens and the HTML (tools/htmldiff.ts --brand, logged in also --login) identical.
// Afterwards the template is saved without its header (Divi clears the pages' dynamic assets files then) and the test's posts,
// meta, layout term and options are put back.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, sql, wpcli } from './sites';

test.setTimeout(1_800_000);
test.use({ actionTimeout: 30_000 });
// (the post is Hello world, which has a comment: its permalink as the reference gives it, the fixture's date being the install's)
const PAGES = ['/', 'POST', '/sample-page/', '/category/news/', '/wauh7-no-such-page/'];
const mask = ['#wp-admin-bar-wp-logo'];
const TB_TYPES_SQL = ['et_theme_builder', 'et_template', 'et_header_layout', 'et_body_layout', 'et_footer_layout'].map(t => `'${t}'`).join(', ');
// The header layout's content: a section with one Text module, at the builder's defaults.
const DEFAULTS = '_builder_version="4.27.6" _module_preset="default" global_colors_info="{}"';
const HEADER = `[et_pb_section fb_built="1" ${DEFAULTS}][et_pb_row ${DEFAULTS}][et_pb_column type="4_4" ${DEFAULTS}][et_pb_text ${DEFAULTS}]<p>Hello from the header</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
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
// `header`: the header layout's id to save in the Default Website Template ('' makes one first; '0' saves the template without
// one). Returns the header layout's id.
async function saveTemplate(page: Page, base: string, header: string): Promise<string> {
	await login(page, base);
	await page.goto(`${base}/wp-admin/admin.php?page=et_theme_builder`);
	await page.waitForFunction('!!window.et_theme_builder_bundle');
	return page.evaluate(async (header: string) => {
		const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { post(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
		const { api, nonces } = w.et_theme_builder_bundle.config;
		const post = (action: string, data: Record<string, unknown>) => new Promise<{ success: boolean; data?: Record<string, unknown> }>((resolve, reject) =>
			w.jQuery.post(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r as { success: boolean })).fail(x => reject(new Error(`${action}: ${x.status} ${x.responseText}`))));
		if (header === '') header = String((await post('et_theme_builder_api_create_layout', { layout_type: 'header' })).data?.id);
		const off = { id: '0', enabled: '1' };
		await post('et_theme_builder_api_save', {
			live: '1', first_request: '1', last_request: '1', hasDefault: '0',
			templates: [{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: header === '0' ? off : { id: header, enabled: '1' }, body: off, footer: off } }],
		});
		return header;
	}, header);
}

test('Divi: a Theme Builder header on the site', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), layout_term: hasLayoutTerm(base) }]));
	const made = new Map<string, string>(); // each site's header layout id
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const header = await saveTemplate(await context.newPage(), base, '');
			await context.close();
			made.set(base, header);
			sql(base, `UPDATE wp_posts SET post_content = '${HEADER.replace(/'/g, "''")}' WHERE ID = ${Number(header)}`);
			if (base === REF) wpcli('cache', 'flush');
		}
		const post_link = ((await (await fetch(`${REF}/wp-json/wp/v2/posts/1?_fields=link`)).json()) as { link: string }).link;
		for (const path of PAGES.map(p => (p === 'POST' ? new URL(post_link).pathname : p))) {
			for (const logged_in of [false, true]) {
				const name = `divi-tb-site${path.replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}${logged_in ? '-in' : ''}`;
				await compare(browser, name, async (page, base) => {
					if (logged_in) await login(page, base);
					for (let i = 0; i < 2; i++) { await page.goto(base + path); await page.waitForLoadState('load'); }
					await page.evaluate('document.fonts.ready');
					await page.waitForTimeout(600);
				}, { mask });
				// (each site's layout id, in its et-cache files' names, numbered: htmldiff --ids)
				const ids = `--ids=${made.get(REF)}:${made.get(OURS)}`;
				const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all', '--brand', ids, ...(logged_in ? ['--login'] : [])], { encoding: 'utf8' });
				expect(out.startsWith('identical:'), `${path}${logged_in ? ' (logged in)' : ''}: ${out}`).toBe(true);
			}
		}
	} finally {
		for (const base of [REF, OURS]) {
			if (made.has(base)) {
				// The template without its header: the save clears the pages' dynamic assets files (remove_static_resources).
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
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
