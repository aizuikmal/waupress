// Feature 10h6: Divi → Theme Builder (admin.php?page=et_theme_builder) with Divi active, side by side with the reference.
// First the page as it opens on a site with no Theme Builder posts: the screen once the app has mounted, and the page's HTML
// (tools/htmldiff.ts) identical. Then a save, through the app's own ajax actions with the nonces of its data blob (the way the
// app posts them, jQuery.post): a header layout made (et_theme_builder_api_create_layout), its builder URL asked for, two
// templates saved live (the default website template, and one for all pages with the new header), the library's terms: the
// answers identical, the posts, their meta and the layout's term identical with the ids numbered, the options the save clears
// identical; the page reloaded: screen and HTML identical (the new posts' ids numbered the same way: htmldiff --ids).
// Everything put back.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { d1, sql, wpcli } from './sites';

test.setTimeout(900_000);
test.use({ actionTimeout: 30_000 });
const PATH = '/wp-admin/admin.php?page=et_theme_builder';
// Where WordPress names itself we print our brand.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];
const TB_TYPES = ['et_theme_builder', 'et_template', 'et_header_layout', 'et_body_layout', 'et_footer_layout'];
const TB_TYPES_SQL = TB_TYPES.map(t => `'${t}'`).join(', ');

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// The page, once the app has mounted into #et-theme-builder and drawn its template cards.
async function open(page: Page, base: string) {
	await login(page, base);
	await page.goto(base + PATH);
	await page.waitForLoadState('networkidle');
	await page.waitForFunction("(document.querySelector('#et-theme-builder')?.children.length ?? 0) > 0", undefined, { timeout: 20_000 });
	await page.waitForSelector('.et-tb-template', { state: 'visible', timeout: 10_000 }).catch(() => {}); // (the same on both sites either way)
	await page.mouse.move(0, 790);
	await page.waitForTimeout(1200);
}
// The admin page Divi lands on after an activation, loaded logged in (its one-time migrations and onboarding redirect).
async function migrated(base: string) {
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
}

// SQL rows from either site (MySQL's values come as strings: everything compared as strings).
function rows(base: string, query: string): Record<string, string>[] {
	const list = base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
		: d1(query);
	return list.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? 'NULL' : String(v)])));
}
const one = (base: string, query: string) => Number(Object.values(rows(base, query)[0] ?? {})[0] ?? 0);
const tbPostCount = (base: string) => one(base, `SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN (${TB_TYPES_SQL})`);
const maxPostId = (base: string) => one(base, 'SELECT MAX(ID) AS id FROM wp_posts');

// What the save wrote after post `after`, ids numbered in the order made (#1, #2, …), each site's URL as SITE, dates as
// whether they were set: the posts, their meta, the layout_type terms and the new posts' term relationships.
function snapshot(base: string, after: number) {
	const posts = rows(base, `SELECT ID, post_author, post_type, post_title, post_name, post_status, comment_status, ping_status, post_parent, menu_order, post_content, post_excerpt,
		guid, post_mime_type, comment_count, post_date, post_date_gmt, post_modified, post_modified_gmt FROM wp_posts WHERE ID > ${after} ORDER BY ID`);
	const ids = new Map(posts.map((p, i) => [p.ID, `#${i + 1}`]));
	const num = (v: string) => ids.get(v) ?? v;
	const url = (v: string) => v.replaceAll(base, 'SITE').replace(/([?&]p=)(\d+)/, (_m, a: string, id: string) => a + num(id)).replace(/\/(\d+)\/$/, (_m, id: string) => `/${num(id)}/`);
	return {
		posts: posts.map(p => ({
			...p, ID: num(p.ID), post_name: num(p.post_name), guid: url(p.guid), post_parent: num(p.post_parent),
			post_date: p.post_date === p.post_modified ? 'MODIFIED' : 'OTHER', post_modified: 'TIME',
			post_date_gmt: p.post_date_gmt === '0000-00-00 00:00:00' ? 'ZERO' : p.post_date_gmt === p.post_modified_gmt ? 'MODIFIED' : 'OTHER', post_modified_gmt: 'TIME',
		})),
		meta: rows(base, `SELECT post_id, meta_key, meta_value FROM wp_postmeta WHERE post_id > ${after} ORDER BY meta_id`)
			.map(m => ({ post_id: num(m.post_id), meta_key: m.meta_key, meta_value: m.meta_key === '_et_theme_builder_marked_as_unused' || m.meta_key === '_wp_trash_meta_time' ? 'TIME' : num(m.meta_value) })),
		terms: rows(base, "SELECT t.name, t.slug, t.term_group, tt.taxonomy, tt.description, tt.parent, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'layout_type' ORDER BY t.slug"),
		relationships: rows(base, `SELECT r.object_id, r.term_order, tt.taxonomy, t.slug FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id > ${after} ORDER BY r.object_id, tt.taxonomy`).map(r => ({ ...r, object_id: num(r.object_id) })),
		ids,
	};
}

// Options' rows as they are, and putting them back (removing the ones the test added).
type Row = { option_value: string; autoload: string } | null;
const OPTIONS = ['_et_builder_gf_feature_cache', '_et_builder_da_feature_cache', '_site_transient_available_translations', '_site_transient_timeout_available_translations',
	'et_account_status'];
function getRows(base: string): Record<string, Row> {
	return Object.fromEntries(OPTIONS.map(name => [name, rows(base, `SELECT option_value, autoload FROM wp_options WHERE option_name = '${name}'`)[0] as Row ?? null]));
}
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
// The Elegant Themes account status (the blob's etAccount): the reference sets it from Elegant Themes' answer to its theme update
// check (ET_Core_Updates::process_account_settings), which an admin page load starts when the last check is old; ours makes no
// such call. Once migrated() has loaded an admin page on the reference, ours gets the reference's row.
function syncAccountStatus() {
	const [row] = rows(REF, "SELECT option_value, autoload FROM wp_options WHERE option_name = 'et_account_status'");
	putRows(OURS, { et_account_status: (row as Row) ?? null });
}

// The posts made after `after` (with their meta and term relationships) and the layout_type term "layout" if the test made it.
function removeMade(base: string, after: number, had_layout_term: boolean) {
	sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${after}`);
	sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${after}`);
	sql(base, `DELETE FROM wp_posts WHERE ID > ${after}`);
	if (!had_layout_term) {
		sql(base, "DELETE FROM wp_term_taxonomy WHERE taxonomy = 'layout_type' AND term_id IN (SELECT term_id FROM wp_terms WHERE slug = 'layout')");
		sql(base, "DELETE FROM wp_terms WHERE slug = 'layout' AND term_id NOT IN (SELECT term_id FROM wp_term_taxonomy)");
	}
	if (base === REF) wpcli('cache', 'flush');
}
const hasLayoutTerm = (base: string) => one(base, "SELECT COUNT(*) AS n FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = 'layout_type' AND t.slug = 'layout'") > 0;

test('Divi: Theme Builder', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, getRows(base)]));
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(tbPostCount(base), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		syncAccountStatus();
		await compare(browser, 'divi-theme-builder', (page, base) => open(page, base), { mask });
		// The page's HTML (nonces, hosts and where WordPress names itself normalised by htmldiff).
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all'], { encoding: 'utf8' });
		expect(out.startsWith('identical:'), out).toBe(true);
	} finally {
		for (const base of [REF, OURS]) putRows(base, before[base]);
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

test('Divi: Theme Builder saved', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, { rows: getRows(base), max: maxPostId(base), layout_term: hasLayoutTerm(base) }]));
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(tbPostCount(base), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		syncAccountStatus();
		const answers: Record<string, unknown> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			answers[base] = await page.evaluate(async () => {
				const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { post(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
				const { api, nonces } = w.et_theme_builder_bundle.config;
				const post = (action: string, data: Record<string, unknown>) => new Promise<{ success: boolean; data?: Record<string, unknown> }>((resolve, reject) =>
					w.jQuery.post(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r as { success: boolean })).fail(x => reject(new Error(`${action}: ${x.status} ${x.responseText}`))));
				const layout = await post('et_theme_builder_api_create_layout', { layout_type: 'header' });
				const header = String(layout.data?.id);
				const url = await post('et_theme_builder_api_get_layout_url', { layout_id: header });
				const off = { id: '0', enabled: '1' };
				const saved = await post('et_theme_builder_api_save', {
					live: '1', first_request: '1', last_request: '1', hasDefault: '0',
					templates: [
						{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: off, body: off, footer: off } },
						{ id: 'unsaved_pages', title: 'All Pages Header', autogenerated_title: '0', default: '0', enabled: '1', use_on: ['singular:post_type:page:all'], layouts: { header: { id: header, enabled: '1' }, body: off, footer: off } },
					],
				});
				const terms = await post('et_theme_builder_api_get_terms', { tax: 'layout_category' });
				return { layout, url, saved, terms };
			});
			await context.close();
		}

		// The rows the save wrote, ids numbered; then the answers with the same numbering.
		const [ref, ours] = [snapshot(REF, before[REF].max), snapshot(OURS, before[OURS].max)];
		expect(ours.posts, 'the posts the save made').toEqual(ref.posts);
		expect(ours.meta, 'their meta').toEqual(ref.meta);
		expect(ours.terms, 'the layout_type terms').toEqual(ref.terms);
		expect(ours.relationships, "the new posts' terms").toEqual(ref.relationships);
		// (in strings and keys the ids are replaced where they stand; an id given as a number becomes its "#n")
		const numbered = (base: string, ids: Map<string, string>) => {
			const text = (v: string) => [...ids].reduce((t, [id, n]) => t.replace(new RegExp(`(?<![0-9])${id}(?![0-9])`, 'g'), n), v.replaceAll(base, 'SITE'));
			const walk = (v: unknown): unknown => typeof v === 'string' ? text(v)
				: typeof v === 'number' ? ids.get(String(v)) ?? v
				: Array.isArray(v) ? v.map(walk)
				: v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [text(k), walk(x)])) : v;
			return walk(answers[base]);
		};
		expect(numbered(OURS, ours.ids), 'the ajax answers').toEqual(numbered(REF, ref.ids));
		// What the save clears (the Google Fonts and dynamic assets feature caches): gone on both.
		for (const name of ['_et_builder_gf_feature_cache', '_et_builder_da_feature_cache']) {
			expect(one(OURS, `SELECT COUNT(*) AS n FROM wp_options WHERE option_name = '${name}'`), `${name} after the save`).toBe(one(REF, `SELECT COUNT(*) AS n FROM wp_options WHERE option_name = '${name}'`));
		}
		expect(one(OURS, "SELECT COUNT(*) AS n FROM wp_options WHERE option_name LIKE 'et_tb_templates_backup_%'"), 'no templates backup left').toBe(0);

		// The page with the two templates.
		await compare(browser, 'divi-theme-builder-saved', (page, base) => open(page, base), { mask });
		// (the posts' ids in the page numbered as above: each site's own)
		const ids = `--ids=${[...ref.ids.keys()].join(',')}:${[...ours.ids.keys()].join(',')}`;
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all', ids], { encoding: 'utf8' });
		expect(out.startsWith('identical:'), `the page after the save: ${out}`).toBe(true);
	} finally {
		for (const base of [REF, OURS]) {
			removeMade(base, before[base].max, before[base].layout_term);
			putRows(base, before[base].rows);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
