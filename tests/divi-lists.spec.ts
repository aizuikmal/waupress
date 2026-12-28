// Feature 10h5 (second test): a layout saved through the Library list's "Add New Layout" ajax (et_pb_add_new_layout), a tag added
// (et_builder_library_update_terms), its terms edited (et_builder_library_update_item: edit_cats), the list, the Library app's
// items (et_builder_library_get_layouts_data) and the item's content (et_builder_library_get_layout, unprocessed), then deleted
// (update_item: delete, to the trash; then delete_permanently): each answer, and the post, its meta and the terms, identical on
// both sites once each site's own ids and times are put aside. Needs npm run upstream divi-library (the Library's translations).
// Feature 10g4: a registered post type's list and taxonomy screens with Divi active, side by side with the reference: the
// Projects list empty and with two projects (one with a category and a tag), and the Project Categories screen with that
// category. Feature 10g5: the Divi Library list (edit.php?post_type=et_pb_layout) empty and with a layout. Each screen's HTML
// identical (tools/htmldiff.ts --login --brand).
// The projects, the layout and their terms are made by SQL on both sites with the same ids (our REST API has no project route
// yet, and et_pb_layout has none: show_in_rest is off), and deleted after. The Library's first view runs Divi's one-time
// update_old_layouts (et_divi, theme_mods_Divi): those rows are put back as they were.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { compare, OURS, REF } from './compare';
import { d1, sql, wpcli } from './sites';
import { SECRETS_FILE } from '../tools/local-site';

test.setTimeout(600_000);
test.use({ actionTimeout: 30_000 });
// Where WordPress names itself we print our brand.
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];
const PROJECTS = '/wp-admin/edit.php?post_type=project';
const PROJECT_CATEGORIES = '/wp-admin/edit-tags.php?taxonomy=project_category&post_type=project';
const LIBRARY = '/wp-admin/edit.php?post_type=et_pb_layout';

// Ids well past what the sites have, the same on both, so the rows (post-<id>, tag-<id>, links) read the same.
const IDS = { project1: 98101, project2: 98102, layout: 98103 };
const TERMS = { category: 98111, tag: 98112, layout_type: 98113 };

type Row = { option_value: string; autoload: string } | null;
const TOUCHED = ['et_divi', 'theme_mods_Divi'];
// Options' rows as they are, and putting them back as they were (as tests/divi-epanel.spec.ts does).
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

// A post row with every column WordPress's table has.
function insertPost(base: string, id: number, type: string, title: string, slug: string, comments: 'open' | 'closed', date = '2026-12-01 10:00:00') {
	sql(base, `INSERT INTO wp_posts (ID, post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_password, post_name, to_ping, pinged, post_modified, post_modified_gmt, post_content_filtered, post_parent, guid, menu_order, post_type, post_mime_type, comment_count) VALUES (${id}, 1, '${date}', '${date}', '', '${title}', '', 'publish', '${comments}', '${comments}', '', '${slug}', '', '', '${date}', '${date}', '', 0, '${base}/?p=${id}', 0, '${type}', '', 0)`);
}
function insertTerm(base: string, id: number, taxonomy: string, name: string, slug: string, objects: number[]) {
	sql(base, `INSERT INTO wp_terms (term_id, name, slug, term_group) VALUES (${id}, '${name}', '${slug}', 0)`);
	sql(base, `INSERT INTO wp_term_taxonomy (term_taxonomy_id, term_id, taxonomy, description, parent, count) VALUES (${id}, ${id}, '${taxonomy}', '', 0, ${objects.length})`);
	for (const object of objects) sql(base, `INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (${object}, ${id}, 0)`);
}
// Everything this test makes, gone (also what a run stopped part-way left).
function cleanUp(base: string) {
	const posts = Object.values(IDS).join(','), terms = Object.values(TERMS).join(',');
	sql(base, `DELETE FROM wp_term_relationships WHERE object_id IN (${posts}) OR term_taxonomy_id IN (${terms})`);
	sql(base, `DELETE FROM wp_term_taxonomy WHERE term_taxonomy_id IN (${terms})`);
	sql(base, `DELETE FROM wp_terms WHERE term_id IN (${terms})`);
	sql(base, `DELETE FROM wp_postmeta WHERE post_id IN (${posts})`);
	sql(base, `DELETE FROM wp_posts WHERE ID IN (${posts})`);
}

async function open(page: Page, base: string, path: string) {
	// The first request after an activation finishes the switch and goes on to Divi's Dashboard (et_onboarding) instead. On the
	// reference the wp-cli calls (getRows) have finished it already, without that redirect (WP_CLI): on ours the first login lands
	// there, so it logs in again and lands on the Dashboard too, which makes its Quick Draft auto-draft (post ids stay in step).
	for (let attempt = 1; ; attempt++) {
		await page.goto(`${base}/wp-login.php`);
		await page.waitForLoadState('load');
		await page.fill('#user_login', 'admin');
		await page.fill('#user_pass', 'admin');
		await page.click('#wp-submit');
		await page.waitForURL(/\/wp-admin\//);
		await page.waitForLoadState('load');
		if (!page.url().includes('page=et_onboarding') || attempt >= 2) break;
	}
	await page.goto(base + path);
	await page.waitForLoadState('networkidle');
	await page.mouse.move(0, 790);
	await page.waitForTimeout(600);
}
const screen = (browser: Parameters<typeof compare>[0], name: string, path: string) => compare(browser, name, (page, base) => open(page, base, path), { mask });
function html_identical(path: string) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--login', '--brand', '--all'], { encoding: 'utf8' });
	expect(out.startsWith('identical:'), `${path}\n${out}`).toBe(true);
}

test('Divi: Projects and the Divi Library lists', async ({ browser }) => {
	for (const base of [REF, OURS]) cleanUp(base);
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, getRows(base, TOUCHED)]));
	try {
		// 10g4: Projects.
		await screen(browser, 'divi-lists-projects-empty', PROJECTS);
		html_identical(PROJECTS);
		for (const base of [REF, OURS]) {
			insertPost(base, IDS.project1, 'project', 'Harbour Lights', 'harbour-lights', 'open', '2026-12-02 10:00:00'); // (distinct dates: equal ones list in no set order)
			insertPost(base, IDS.project2, 'project', 'Quiet Fields', 'quiet-fields', 'open');
			insertTerm(base, TERMS.category, 'project_category', 'Photography', 'photography', [IDS.project1]);
			insertTerm(base, TERMS.tag, 'project_tag', 'Night', 'night', [IDS.project1]);
		}
		await screen(browser, 'divi-lists-projects', PROJECTS);
		html_identical(PROJECTS);
		await screen(browser, 'divi-lists-project-categories', PROJECT_CATEGORIES);
		html_identical(PROJECT_CATEGORIES);

		// 10g5: the Divi Library (its first view runs update_old_layouts on both sites).
		await screen(browser, 'divi-lists-library-empty', LIBRARY);
		html_identical(LIBRARY);
		for (const base of [REF, OURS]) {
			insertPost(base, IDS.layout, 'et_pb_layout', 'Landing Hero', 'landing-hero', 'closed');
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${IDS.layout}, '_et_pb_built_for_post_type', 'page')`);
			insertTerm(base, TERMS.layout_type, 'layout_type', 'layout', 'layout', [IDS.layout]);
		}
		await screen(browser, 'divi-lists-library', LIBRARY);
		html_identical(LIBRARY);
	} finally {
		for (const base of [REF, OURS]) { cleanUp(base); putRows(base, before[base]); }
		// et_common_data makes the reference cache wordpress.org's translations list: removed, as in tests/divi-epanel.spec.ts.
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// ---- 10h5: saved layouts through the Library's ajax ----

type Session = { cookie: string; token: string };
// fetch(), once more when a kept-alive connection was closed by the server meanwhile (wp-cli runs between requests take longer
// than Apache's keep-alive).
async function fetch2(url: string, init?: RequestInit): Promise<Response> {
	try { return await fetch(url, init); } catch { return fetch(url, init); }
}
async function session(base: string): Promise<Session> {
	const login = () => fetch2(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login(); // the reference's first login after an activation (as tests/bina-modules.spec.ts)
	const cookies = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]);
	const logged_in = cookies.find(c => c.startsWith('wordpress_logged_in_'))!.split('=')[1];
	return { cookie: cookies.join('; '), token: decodeURIComponent(logged_in).split('|')[2] };
}
// A nonce for this session: the reference's from wp-cli with the session's logged-in cookie; ours as pluggable.ts makes it.
function nonce(base: string, s: Session, action: string): string {
	if (base === REF) {
		const value = decodeURIComponent(s.cookie.match(/wordpress_logged_in_[0-9a-f]+=([^;]+)/)![1]);
		return wpcli('eval', `wp_set_current_user(1); $_COOKIE[LOGGED_IN_COOKIE] = base64_decode('${Buffer.from(value).toString('base64')}'); echo wp_create_nonce('${action}');`);
	}
	const key = readFileSync(SECRETS_FILE, 'utf8').match(/AUTH_KEY\s*=\s*['"]?([^'"\n]+)/)![1];
	const tick = Math.ceil(Date.now() / 1000 / 43200);
	return createHmac('md5', `${key}|nonce`).update(`${tick}|${action}|1|${s.token}`).digest('hex').slice(-12, -2);
}
async function ajax(base: string, s: Session, fields: [string, string][]): Promise<{ status: number; type: string; body: string }> {
	const res = await fetch2(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body: new URLSearchParams(fields), headers: { cookie: s.cookie } });
	return { status: res.status, type: res.headers.get('content-type') ?? '', body: await res.text() };
}
// Each site's own values put aside: its URL, the ids this test made (numbered in order), dates and times.
function normalize(text: string, base: string, ids: number[]) {
	let out = text.replaceAll(base.replaceAll('/', '\\/'), 'SITE').replaceAll(base, 'SITE').replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/g, 'DATE');
	ids.forEach((id, i) => { out = out.replace(new RegExp(`(?<![\\d])${id}(?![\\d])`, 'g'), `#${i + 1}`); });
	return out;
}
// A term this test named, by its taxonomy and name.
const term_id = (base: string, taxonomy: string, name: string) => Number(base === REF
	? wpcli('eval', `$t = get_term_by('name', '${name}', '${taxonomy}'); echo $t ? $t->term_id : 0;`)
	: d1(`SELECT t.term_id FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE tt.taxonomy = '${taxonomy}' AND t.name = '${name}'`)[0]?.term_id);
// The saved post, its meta and its terms (with their counts), as each site stores them.
function stored(base: string, id: number) {
	const rows = (query: string) => (base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
		: d1(query)).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])));
	return {
		post: rows(`SELECT post_title, post_content, post_excerpt, post_status, post_name, post_type, comment_status, ping_status, post_parent, menu_order, guid FROM wp_posts WHERE ID = ${id}`),
		meta: rows(`SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ${id} AND meta_key != '_wp_trash_meta_time' ORDER BY meta_key`),
		terms: rows(`SELECT tt.taxonomy, t.name, t.slug, tt.count FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id = ${id} ORDER BY tt.taxonomy, t.slug`),
	};
}

test('Divi: a layout saved, listed, loaded and deleted through the Library ajax', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = Object.fromEntries([REF, OURS].map(base => [base, getRows(base, TOUCHED)]));
	const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const made: Record<string, number[]> = { [REF]: [], [OURS]: [] }; // [layout, category, tag] per site
	// The terms the save makes for its scope, type and width, when a site has none yet: removed at the end too.
	const SAVE_TERMS: [string, string][] = [['scope', 'not_global'], ['layout_type', 'section'], ['module_width', 'regular']];
	const had = Object.fromEntries([REF, OURS].map(base => [base, SAVE_TERMS.map(([taxonomy, name]) => term_id(base, taxonomy, name))]));
	const answers = async (name: string, fields: (base: string) => [string, string][]) => {
		const got: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			const res = await ajax(base, sessions[base], fields(base));
			expect(res.status, `${name} on ${base}: ${res.body.slice(0, 300)}`).toBe(200);
			got[base] = `${res.type.split(';')[0]}\n${normalize(res.body, base, made[base])}`;
		}
		expect(got[OURS], name).toBe(got[REF]);
		return got;
	};
	try {
		// The Library list's "Add New Layout": a section with a new category (its nonce from the list's own page).
		for (const base of [REF, OURS]) {
			const page = await (await fetch2(base + LIBRARY, { headers: { cookie: sessions[base].cookie } })).text();
			const load_nonce = page.match(/"et_admin_load_nonce":"([0-9a-f]{10})"/)![1];
			const options = JSON.stringify([
				{ field_id: 'et_pb_new_template_name', field_val: 'Spec Saved Section' }, { field_id: 'new_template_type', field_val: 'section' },
				{ field_id: 'et_pb_new_cat_name', field_val: 'Spec Saved' }, { field_id: 'et_builder_layout_built_for_post_type', field_val: 'page' }, { field_id: 'selected_cats', field_val: '' },
			]);
			const res = await ajax(base, sessions[base], [['action', 'et_pb_add_new_layout'], ['et_admin_load_nonce', load_nonce], ['et_layout_options', options]]);
			const id = (JSON.parse(res.body) as { post_id: number }).post_id;
			expect(id, res.body).toBeGreaterThan(0);
			made[base].push(id, term_id(base, 'layout_category', 'Spec Saved'));
			expect(normalize(res.body, base, made[base])).toBe('{"post_id":#1,"edit_link":"SITE\\/wp-admin\\/post.php?post=#1&amp;action=edit"}');
		}
		const same_rows = () => expect(JSON.parse(normalize(JSON.stringify(stored(OURS, made[OURS][0])), OURS, made[OURS]))).toEqual(JSON.parse(normalize(JSON.stringify(stored(REF, made[REF][0])), REF, made[REF])));
		same_rows();

		// A tag added from the Library app, then the layout given both terms.
		await answers('update_terms', base => [['action', 'et_builder_library_update_terms'], ['nonce', nonce(base, sessions[base], 'et_builder_library_update_terms')],
			['payload[0][filterType]', 'tags'], ['payload[0][updateType]', 'add'], ['payload[0][id]', 'Spec Tag']]);
		for (const base of [REF, OURS]) made[base].push(term_id(base, 'layout_tag', 'Spec Tag'));
		await answers('update_item edit_cats', base => [['action', 'et_builder_library_update_item'], ['nonce', nonce(base, sessions[base], 'et_builder_library_update_layout')],
			['payload[item_id]', String(made[base][0])], ['payload[update_details][updateType]', 'edit_cats'],
			['payload[update_details][itemCategories][]', String(made[base][1])], ['payload[update_details][itemTags][]', String(made[base][2])]]);
		same_rows();
		// Saved a few seconds apart: the same date on both, for the list (its dates and Quick Edit's seconds).
		for (const base of [REF, OURS]) sql(base, `UPDATE wp_posts SET post_date = '2026-12-03 09:05:00', post_date_gmt = '2026-12-03 09:05:00', post_modified = '2026-12-03 09:05:00', post_modified_gmt = '2026-12-03 09:05:00' WHERE ID = ${made[base][0]}`);

		// Listed: the Library list, and the Library app's sections.
		await screen(browser, 'divi-lists-library-saved', LIBRARY);
		const html = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', LIBRARY, '--login', '--brand', '--all'], { encoding: 'utf8' });
		if (!html.startsWith('identical:')) {
			const side = (sign: string, base: string) => html.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalize(l.slice(1), base, made[base]));
			expect(side('+', OURS), html).toEqual(side('-', REF));
		}
		await answers('get_layouts_data', base => [['action', 'et_builder_library_get_layouts_data'], ['nonce', nonce(base, sessions[base], 'et_builder_library_get_layouts_data')], ['et_library_type', 'section']]);

		// Loaded: the item's shortcode as saved.
		await answers('get_layout', base => [['action', 'et_builder_library_get_layout'], ['nonce', nonce(base, sessions[base], 'et_builder_library_get_layout')],
			['id', String(made[base][0])], ['contentType', 'unprocessed'], ['libraryType', 'section'], ['postType', 'page']]);

		// Deleted: to the trash, as PHP does, then for good.
		await answers('update_item delete', base => [['action', 'et_builder_library_update_item'], ['nonce', nonce(base, sessions[base], 'et_builder_library_update_layout')],
			['payload[item_id]', String(made[base][0])], ['payload[update_details][updateType]', 'delete']]);
		same_rows();
		await answers('update_item delete_permanently', base => [['action', 'et_builder_library_update_item'], ['nonce', nonce(base, sessions[base], 'et_builder_library_update_layout')],
			['payload[item_id]', String(made[base][0])], ['payload[update_details][updateType]', 'delete_permanently']]);
		for (const base of [REF, OURS]) expect(stored(base, made[base][0]).post).toEqual([]);
	} finally {
		// What a run left: the layout, the terms this test named and the ones its save made.
		for (const base of [REF, OURS]) {
			if (made[base][0]) for (const q of [`DELETE FROM wp_posts WHERE ID = ${made[base][0]} OR post_parent = ${made[base][0]}`, `DELETE FROM wp_postmeta WHERE post_id = ${made[base][0]}`, `DELETE FROM wp_term_relationships WHERE object_id = ${made[base][0]}`]) sql(base, q);
			const named: [string, string][] = [['Spec Saved', 'layout_category'], ['Spec Tag', 'layout_tag'], ...SAVE_TERMS.filter((_, i) => !had[base][i]).map(([taxonomy, name]) => [name, taxonomy] as [string, string])];
			for (const [name, taxonomy] of named) {
				const id = term_id(base, taxonomy, name);
				if (!id) continue;
				sql(base, `DELETE FROM wp_term_relationships WHERE term_taxonomy_id IN (SELECT term_taxonomy_id FROM wp_term_taxonomy WHERE term_id = ${id})`);
				sql(base, `DELETE FROM wp_term_taxonomy WHERE term_id = ${id}`);
				sql(base, `DELETE FROM wp_terms WHERE term_id = ${id}`);
			}
			putRows(base, before[base]);
		}
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
