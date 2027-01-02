// The Divi Library item editor, side by side with the reference: a layout, a section, a row and a module (and a global section
// and a global module), each made as the Library list's "Add New Layout" makes it (et_pb_add_new_layout) and given a section
// with a Text module as its content (the module's own item: the Text module), opened from the list's edit link. The section has
// a category and a tag (its Categories and Tags boxes, then its save's tax_input).
// (a) post.php: WordPress's classic screen (the Library's post type is not in REST) with "The Divi Builder" box, the builder
//     always on: its HTML identical (htmldiff --login --brand --all, each site's item id numbered).
// (b) The box's frame (/et_pb_layout/<slug>/?et_fb=1&et_bfb=1&PageSpeed=off: the Visual Builder of the item, its layout type's
//     wrapper around a row or a module, a global module's unsynced settings): its HTML identical, normalised as the backend
//     builder spec does.
// (c) The screen with the frame booted, for the layout, the row and the global module.
// (d) A save from it, for the section, the module and the global module: the Description (the excerpt) changed, then Update,
//     which the app takes over (et_fb_ajax_save with the item's layout type), then the classic form's post.php editpost; the
//     save's answer, the redirect, the item's row, its meta, its terms and revisions identical, and the screen the redirect opens
//     (its message).
// Everything the test made is put back: the items, their revisions and meta, the terms the saves made, et_divi (the frame turns
// the product tour off).
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { bump_post_ids, d1, sql, getRawOption, putRawOption, wpcli } from './sites';

test.setTimeout(1_800_000);
test.use({ actionTimeout: 30_000 });
const mask = ['#wp-admin-bar-wp-logo'];
const LIBRARY = '/wp-admin/edit.php?post_type=et_pb_layout';
// Term ids well past what the sites have, the same on both.
const TERMS = { category: 98131, tag: 98132 };

const TEXT = '[et_pb_text _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"]<p>Library case</p>[/et_pb_text]';
const ROW = `[et_pb_row _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"][et_pb_column type="4_4" _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"]${TEXT}[/et_pb_column][/et_pb_row]`;
const SECTION = `[et_pb_section fb_built="1" _builder_version="4.27.6" _module_preset="default" global_colors_info="{}"]${ROW}[/et_pb_section]`;
// [name, the item's type, its scope, its content, the module type a module item is made with]
const KINDS: [string, string, string, string, string][] = [
	['layout', 'layout', 'not_global', SECTION, ''], ['section', 'section', 'not_global', SECTION, ''], ['row', 'row', 'not_global', ROW, ''],
	['module', 'module', 'not_global', TEXT, 'et_pb_text'], ['global-section', 'section', 'global', SECTION, ''], ['global-module', 'module', 'global', TEXT, 'et_pb_text'],
];

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
async function session(base: string): Promise<string> {
	const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login(); // the first request after an activation
	return (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
}
// Rows of a query as each site stores them, every value a string.
const rows = (base: string, query: string) => (base === REF
	? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
	: d1(query)).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])));
const term_ids = (base: string) => rows(base, 'SELECT term_taxonomy_id FROM wp_term_taxonomy').map(r => Number(r.term_taxonomy_id));

// The page's HTML on both sites, identical once this test's item ids are numbered on each side.
function html_identical(path: Record<string, string>, ids: Record<string, number[]>, flags: string[], normalise = (l: string) => l) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path[REF], ...flags, `--ids=${ids[REF].join(',')}:${ids[OURS].join(',')}`],
		{ encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, OURS_PATH: path[OURS] } });
	if (out.startsWith('identical:')) return;
	// (the post lock's time: the second each site's view took it)
	const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1)).replace(/(id="active_post_lock" value=")\d+(:\d+")/, '$1TIME$2')
		// (the screen's current time, touch_time()'s cur_* fields: a minute apart when the two requests straddle one)
		.replace(/(id="cur_(?:mn|hh|jj|mm|aa)" name="cur_\w+" value=")\d+"/, '$1NOW"'));
	expect(lines('+'), `${path[REF]}\n${out.slice(0, 20_000)}`).toEqual(lines('-'));
}
// (divi-editor.spec's normalise_vb: nonces under the app's keys, the cached files' write times, the modules cache id, the
// Countdown Timer's default, utils' time; the ids are numbered by htmldiff)
const normalise_vb = (line: string) => line.replace(/(\/et-cache\/[\w-]+\/(?:helpers|definitions)-[\w-]+-)\d+(\.js)/g, '$1TIME$2')
	.replace(/("[A-Za-z_]+":")[0-9a-f]{10}"/g, '$1NONCE"')
	.replace(/("module_cache_filename_id":")[^"]*"/g, '$1ID"')
	.replace(/("date_time":")\d{4}-\d\d-\d\d \d\d:\d\d"/g, '$1TIME"')
	.replace(/("time":")\d+"/g, '$1TIME"');

// The item's row, meta (not the lock), terms and revisions, its id numbered and the site's URL put aside.
function stored(base: string, id: number) {
	const number = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.replaceAll(base, 'SITE').replaceAll(String(id), '#ID')]));
	return {
		post: rows(base, `SELECT post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_password, post_name, post_parent, menu_order, post_type, guid FROM wp_posts WHERE ID = ${id}`).map(number),
		meta: rows(base, `SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ${id} AND meta_key <> '_edit_lock' ORDER BY meta_key, meta_id`).map(number),
		terms: rows(base, `SELECT tt.taxonomy, t.name, t.slug, tt.count FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id = ${id} ORDER BY tt.taxonomy, t.slug`),
		revisions: rows(base, `SELECT post_title, post_content, post_excerpt, post_status, post_name FROM wp_posts WHERE post_parent = ${id} AND post_type = 'revision' ORDER BY ID`).map(number),
	};
}

test('Divi: the Divi Library item editor (post.php, its backend builder frame, a save from it)', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const cookies = { [REF]: await session(REF), [OURS]: await session(OURS) };
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	const had_terms = { [REF]: term_ids(REF), [OURS]: term_ids(OURS) };
	const made: Record<string, number[]> = { [REF]: [], [OURS]: [] };
	// Both sites' next post id made the same (the larger one, past both sites' posts): the items' ids are also where htmldiff
	// cannot number them (the admin menu's Customizer links, their url-encoded return address), and the earlier specs of a full
	// run can leave the two sequences apart.
	const max_id = (base: string) => Number(base === REF ? wpcli('eval', 'global $wpdb; echo (int) $wpdb->get_var("SELECT MAX(ID) FROM $wpdb->posts");') : d1('SELECT MAX(ID) AS id FROM wp_posts')[0]?.id ?? 0);
	const next_id = Math.max(bump_post_ids(REF, 1), bump_post_ids(OURS, 1) + 1, max_id(REF) + 1, max_id(OURS) + 1);
	for (const base of [REF, OURS]) bump_post_ids(base, next_id);
	try {
		// The items, as the Library list's "Add New Layout" makes them (its nonce from the list's own page), then their content.
		for (const base of [REF, OURS]) {
			const page = await (await fetch(base + LIBRARY, { headers: { cookie: cookies[base] } })).text();
			const nonce = page.match(/"et_admin_load_nonce":"([0-9a-f]{10})"/)![1];
			for (const [name, type, scope, content, module_type] of KINDS) {
				const options = JSON.stringify([
					{ field_id: 'et_pb_new_template_name', field_val: `Spec Library ${name}` }, { field_id: 'new_template_type', field_val: type },
					{ field_id: 'et_pb_template_global', field_val: scope }, { field_id: 'et_builder_layout_built_for_post_type', field_val: 'page' },
					...(module_type ? [{ field_id: 'et_module_type', field_val: module_type }] : []),
				]);
				const res = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', headers: { cookie: cookies[base] }, body: new URLSearchParams([['action', 'et_pb_add_new_layout'], ['et_admin_load_nonce', nonce], ['et_layout_options', options]]) });
				const body = await res.text();
				const id = (JSON.parse(body) as { post_id: number }).post_id;
				expect(id, `${base}: ${name}: ${body}`).toBeGreaterThan(0);
				made[base].push(id);
				// (the same dates on both: the screens print them)
				sql(base, `UPDATE wp_posts SET post_content = '${content.replace(/'/g, "''")}', post_date = '2026-12-03 09:05:00', post_date_gmt = '2026-12-03 09:05:00', post_modified = '2026-12-03 09:05:00', post_modified_gmt = '2026-12-03 09:05:00' WHERE ID = ${id}`);
			}
		}
		// The section gets a category and a tag (the same term ids on both sites: their boxes print them), as the Library app gives them.
		for (const base of [REF, OURS]) {
			for (const [id, taxonomy, name, slug] of [[TERMS.category, 'layout_category', 'Spec Library Cat', 'spec-library-cat'], [TERMS.tag, 'layout_tag', 'Spec Library Tag', 'spec-library-tag']] as const) {
				sql(base, `INSERT INTO wp_terms (term_id, name, slug, term_group) VALUES (${id}, '${name}', '${slug}', 0)`);
				sql(base, `INSERT INTO wp_term_taxonomy (term_taxonomy_id, term_id, taxonomy, description, parent, count) VALUES (${id}, ${id}, '${taxonomy}', '', 0, 1)`);
				sql(base, `INSERT INTO wp_term_relationships (object_id, term_taxonomy_id, term_order) VALUES (${made[base][1]}, ${id}, 0)`);
			}
		}
		const ids = (i: number) => ({ [REF]: [made[REF][i]], [OURS]: [made[OURS][i]] });
		const edit_path = (i: number) => ({ [REF]: `/wp-admin/post.php?post=${made[REF][i]}&action=edit`, [OURS]: `/wp-admin/post.php?post=${made[OURS][i]}&action=edit` });
		const slug = (i: number) => `spec-library-${KINDS[i][0]}`;
		const frame = (i: number) => `/et_pb_layout/${slug(i)}/?et_fb=1&et_bfb=1&PageSpeed=off`;

		// (a) Each item's screen (the first one shows the backend builder's welcome dialog, once, on both).
		for (let i = 0; i < KINDS.length; i++) html_identical(edit_path(i), ids(i), ['--login', '--brand', '--all']);
		// (b) Each item's frame (its first view turns the product tour off for the user and writes the builder's cached files).
		for (let i = 0; i < KINDS.length; i++) {
			for (const base of [REF, OURS]) {
				const res = await fetch(base + frame(i), { headers: { cookie: cookies[base] } });
				expect(res.status, `${base}: ${KINDS[i][0]}'s frame`).toBe(200);
			}
			html_identical({ [REF]: frame(i), [OURS]: frame(i) }, ids(i), ['--login', '--brand', '--all'], normalise_vb);
		}

		// (c) The screen with its frame booted (the app mounted in it, in its wireframe view).
		const open = async (page: Page, base: string, i: number) => {
			await login(page, base);
			await page.goto(base + edit_path(i)[base]);
			await page.frameLocator('iframe#et-bfb-app-frame').locator('#et-fb-app').getByText('Text', { exact: true }).first().waitFor({ timeout: 90_000 }); // (the item's Text module in the wireframe view, the backend builder's default: a row's or a module's builder shows no section)
			await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
			await page.mouse.move(0, 790);
			await page.waitForTimeout(2000);
		};
		for (const i of [0, 2, 5]) await compare(browser, `divi-library-editor-${KINDS[i][0]}`, (page, base) => open(page, base, i), { mask });

		// (d) A save from it: the Description changed, Update, the app's ajax save, the form's post.php and its redirect.
		for (const i of [1, 3, 5]) {
			const answers: Record<string, unknown> = {};
			const locations: Record<string, string> = {};
			for (const base of [REF, OURS]) {
				const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
				const page = await context.newPage();
				await open(page, base, i);
				await page.fill('#excerpt', `Saved ${KINDS[i][0]}`);
				// (the app's save answer, read as it passes: the page navigates away right after it)
				let saved = '';
				await page.route(/\/wp-admin\/admin-ajax\.php/, async route => {
					if (!(route.request().postData() ?? '').includes('action=et_fb_ajax_save')) return route.continue();
					const response = await route.fetch();
					saved = await response.text();
					await route.fulfill({ response, body: saved });
				});
				const [editpost] = await Promise.all([
					page.waitForResponse(r => r.url().endsWith('/wp-admin/post.php') && r.request().method() === 'POST', { timeout: 90_000 }),
					page.click('#publish'),
				]);
				answers[base] = JSON.parse(saved || 'null');
				expect(editpost.status(), `${base}: post.php's editpost`).toBe(302);
				locations[base] = (editpost.headers().location ?? '').replace(base, '').replace(String(made[base][i]), '#ID');
				await context.close();
			}
			const name = KINDS[i][0];
			expect(answers[OURS], `${name}: the app's save answer`).toEqual(answers[REF]);
			expect((answers[REF] as { success: boolean }).success, `${name}: the reference saved`).toBe(true);
			expect(locations[OURS], `${name}: the redirect`).toBe(locations[REF]);
			expect(stored(OURS, made[OURS][i]), `${name}: the item as stored (reference first)`).toEqual(stored(REF, made[REF][i]));
			// The screen the redirect opens: "Post updated." (a layout has no messages of its own), no View link (not viewable).
			const after = edit_path(i);
			// (the save's time on each site: the builder's last-modified field, the last edit, the revisions' dates and ages; their ids)
			// (htmldiff numbers this test's ids wherever they stand alone, a date's or a time's two digits too: "11:#1:10")
			const n = '(?:\\d+|#\\d+)';
			const saved_times = (line: string) => line.replace(new RegExp(`${n}-${n}-${n} ${n}:${n}:${n}`, 'g'), 'DATE').replace(new RegExp(`[A-Z][a-z]+ ${n}, ${n} @ ${n}:${n}:${n}`, 'g'), 'DATE').replace(new RegExp(`(Last edited by [^<]* on )[A-Z][a-z]+ ${n}, ${n} at ${n}:${n} [ap]m`), '$1DATE').replace(new RegExp(`${n} (?:seconds?|mins?|hours?)(?= ago)`, 'g'), 'AGE').replace(/revision\.php\?revision=(?:\d+|#\d+)/g, 'revision.php?revision=REV');
			html_identical({ [REF]: `${after[REF]}&message=1`, [OURS]: `${after[OURS]}&message=1` }, ids(i), ['--login', '--brand', '--all'], saved_times);
		}
	} finally {
		for (const base of [REF, OURS]) {
			const list = made[base].join(',');
			if (list) {
				sql(base, `DELETE FROM wp_postmeta WHERE post_id IN (SELECT ID FROM wp_posts WHERE post_parent IN (${list}) AND post_type = 'revision')`);
				sql(base, `DELETE FROM wp_posts WHERE post_parent IN (${list}) AND post_type = 'revision'`);
				sql(base, `DELETE FROM wp_term_relationships WHERE object_id IN (${list})`);
				sql(base, `DELETE FROM wp_postmeta WHERE post_id IN (${list})`);
				sql(base, `DELETE FROM wp_posts WHERE ID IN (${list})`);
			}
			// The terms the items' saves made (scope, layout type, module width, location), when the site had none.
			const added = term_ids(base).filter(tt => !had_terms[base].includes(tt));
			if (added.length) {
				const term = added.join(',');
				sql(base, `DELETE FROM wp_term_relationships WHERE term_taxonomy_id IN (${term})`);
				sql(base, `DELETE FROM wp_terms WHERE term_id IN (SELECT term_id FROM wp_term_taxonomy WHERE term_taxonomy_id IN (${term}))`);
				sql(base, `DELETE FROM wp_term_taxonomy WHERE term_taxonomy_id IN (${term})`);
			}
			// (the terms still used: their counts as they were)
			sql(base, "UPDATE wp_term_taxonomy SET count = (SELECT COUNT(*) FROM wp_term_relationships r WHERE r.term_taxonomy_id = wp_term_taxonomy.term_taxonomy_id) WHERE taxonomy IN ('scope', 'layout_type', 'module_width', 'layout_location')");
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		sql(REF, "DELETE FROM wp_options WHERE option_name IN ('_site_transient_available_translations', '_site_transient_timeout_available_translations')");
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
