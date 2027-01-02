// Feature 13h: the Visual Builder's and the backend builder's leftovers, side by side with the reference.
// (a) A save from the Visual Builder (et_fb_ajax_save) whose content has a link opening in a new tab and Windows-1252 entities
//     (content_save_pre: convert_invalid_entities; wp_targeted_link_rel is deprecated and hooked nowhere in 7.2), with the page
//     settings' title (title_save_pre) and excerpt (wp_kses_post, excerpt_save_pre) changed: the answer, the post's row, its meta.
// (b) A module rendered (et_fb_ajax_render_shortcode) whose content holds other shortcodes (et_pb_enforce_builder_shortcode strips
//     them): the answers.
// (c) The Visual Builder on a page with the user's newer autosave (has_newer_autosave, autosave_shortcode_object; the autosave is
//     deleted), on a page made from another one (?from_post), on a specialty section (et_pb_maybe_fix_specialty_columns), and on a
//     page whose title needs escaping (postTitle, currentPage's, the page settings', et_ai_data's page_name): the HTML.
// (d) The backend builder's frame on a builder page whose content has no section (et_fb_maybe_get_bfb_initial_content: its old
//     content kept, a Text module made of it): ETBuilderBackendDynamic and the page's meta.
// (e) The Pages list with a builder page: its row ("Edit With Divi" to the Visual Builder, et_fb_get_vb_url).
// (f) A save from the Visual Builder by an editor without unfiltered_html (the editor role's capability taken away on both sites,
//     then put back): kses on the content, the title and the excerpt (kses_init_filters), a dynamic content item's HTML turned
//     off (et_builder_sanitize_dynamic_content_fields): the answer, the post's row.
// Pages are this spec's own (slug bina-vb-left-*), removed in the database after (with their revisions and meta).
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { OURS, REF } from './compare';
import { d1, getRawOption, putRawOption, sql, wpcli } from './sites';

test.setTimeout(900_000);

const V = '_builder_version="4.27.6" _module_preset="default"';
const wrap = (module: string) => `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]${module}[/et_pb_column][/et_pb_row][/et_pb_section]`;
const PREFIX = 'bina-vb-left-';

type Session = { cookie: string; nonce: string };
async function session(base: string, log = 'admin', pwd = 'admin'): Promise<Session> {
	const login = () => fetch(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log, pwd, testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } }); // Divi's one-time migrations
	return { cookie, nonce: await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
}
const q = (s: string) => s.replace(/'/g, "''");
// A page of this spec: made empty over REST (REST would render a builder page's content for its answer), then its title,
// content and dates written as given on both sites, the builder on.
async function make_page(base: string, s: Session, slug: string, content: string, title = slug, builder = true): Promise<number> {
	const res = await fetch(`${base}/wp-json/wp/v2/pages`, {
		method: 'POST', headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, 'Content-Type': 'application/json' },
		body: JSON.stringify({ title: slug, slug, content: '', status: 'publish', date_gmt: '2026-12-01T10:00:00' }),
	});
	const id = ((await res.json()) as { id: number }).id;
	sql(base, `UPDATE wp_posts SET post_content = '${q(content)}', post_title = '${q(title)}', post_modified = '2026-12-01 10:00:00', post_modified_gmt = '2026-12-01 10:00:00' WHERE ID = ${id}`);
	if (builder) sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${id}, '_et_pb_use_builder', 'on')`);
	return id;
}
// This spec's pages, with their revisions and meta, removed in the database (those a stopped run left too).
function remove_pages(base: string) {
	const pages = `SELECT ID FROM (SELECT ID FROM wp_posts WHERE post_name LIKE '${PREFIX}%' AND post_type = 'page') AS pages`;
	const posts = `SELECT ID FROM (SELECT ID FROM wp_posts WHERE ID IN (${pages}) OR post_parent IN (${pages})) AS posts`;
	for (const s of [`DELETE FROM wp_postmeta WHERE post_id IN (${posts})`, `DELETE FROM wp_posts WHERE post_parent IN (${pages})`, `DELETE FROM wp_posts WHERE ID IN (${pages})`]) sql(base, s);
}
// Rows of a query on a site, as strings.
const rows = (base: string, query: string): Record<string, string>[] => (base === REF
	? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results("${query.replace(/"/g, '\\"')}", ARRAY_A));`)) as Record<string, unknown>[]
	: d1(query) as Record<string, unknown>[]).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])));
const post_row = (base: string, id: number) => rows(base, `SELECT post_title, post_excerpt, post_content, post_status, post_name FROM wp_posts WHERE ID = ${id}`)[0];
const meta = (base: string, id: number) => rows(base, `SELECT meta_key, meta_value FROM wp_postmeta WHERE post_id = ${id} AND meta_key <> '_edit_lock' ORDER BY meta_key, meta_id`)
	.map(r => [r.meta_key, r.meta_value.replaceAll(`id="${id}"`, 'id="#ID"')]);

// divi-visual-builder.spec's normalise: each site's page ids, nonces under the app's keys, the cached files' write times, the
// modules cache id, the page's last-modified time, the Countdown Timer's default, utils' time.
function normalise(line: string, ids: number[]): string {
	return line.replace(/(\/et-cache\/[\w-]+\/(?:helpers|definitions)-[\w-]+-)\d+(\.js)/g, '$1TIME$2')
		.replace(/("[A-Za-z_]+":")[0-9a-f]{10}"/g, '$1NONCE"')
		.replace(/("module_cache_filename_id":")[^"]*"/g, '$1ID"')
		.replace(/("post_modified(?:_gmt)?":")[^"]*"/g, '$1TIME"')
		.replace(/("date_time":")\d{4}-\d\d-\d\d \d\d:\d\d"/g, '$1TIME"')
		.replace(/("time":")\d+"/g, '$1TIME"')
		.replace(/(from_post(?:%3D|=))\d+/g, '$1ID')
		.replace(/((?:_wp)?nonce=)[0-9a-f]{10}(?![0-9a-f])/g, '$1NONCE')
		.replace(new RegExp(`(?<![\\w.])(?:${ids.join('|')})(?![\\w]|\\.\\d)`, 'g'), 'PAGE_ID');
}
// While porting: both sides of a part that differs, written whole (tests/out/vbl-<name>.json).
const keep = (name: string, ref: unknown, ours: unknown) => { if (JSON.stringify(ref) !== JSON.stringify(ours)) writeFileSync(`tests/out/vbl-${name}.json`, JSON.stringify({ ref, ours }, null, 1)); };
// A page's HTML on both sites (each its own path), identical once normalised.
function html_identical(path: Record<string, string>, ids: number[], extra: string[] = []) {
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path[REF], '--login', '--brand', '--all', ...extra], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, OURS_PATH: path[OURS] } });
	if (out.startsWith('identical:')) return;
	const lines = (sign: string) => out.split('\n').filter(l => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).map(l => normalise(l.slice(1), ids));
	keep(`html-${path[REF].replace(/\W+/g, '-')}`, lines('-'), lines('+'));
	expect(lines('+'), out.slice(0, 20_000)).toEqual(lines('-'));
}
type Dynamic = { shortcode_object: unknown[]; nonces: Record<string, string>; conditionalTags: unknown; currentPage: unknown; postType: string; [k: string]: unknown };
async function backend_dynamic(base: string, s: Session, path: string): Promise<Dynamic> {
	const res = await fetch(base + path, { headers: { cookie: s.cookie } });
	const html = await res.text();
	const json = html.match(/var ETBuilderBackendDynamic = (\{.*\});\n/)?.[1];
	expect(json, `${base}: ETBuilderBackendDynamic (${res.status})`).toBeTruthy();
	return JSON.parse(json!) as Dynamic;
}
// jQuery.param() of the app's ajax data (divi-visual-builder.spec's).
function jq_param(data: Record<string, unknown>): URLSearchParams {
	const out = new URLSearchParams();
	const add = (prefix: string, v: unknown) => {
		if (Array.isArray(v)) v.forEach((x, i) => add(`${prefix}[${x !== null && typeof x === 'object' ? i : ''}]`, x));
		else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) add(`${prefix}[${k}]`, x);
		else out.append(prefix, v === null || v === undefined ? '' : String(v));
	};
	for (const [k, v] of Object.entries(data)) add(k, v);
	return out;
}
const vb = (slug: string, extra = '') => `/${slug}/?et_fb=1&PageSpeed=off${extra}`;

// Divi on, the sessions and et_divi kept (a first view of the Visual Builder turns the product tour off), the pages removed after.
async function with_divi(body: (sessions: Record<string, Session>) => Promise<void>) {
	for (const base of [REF, OURS]) remove_pages(base);
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const et_divi = { [REF]: getRawOption(REF, 'et_divi'), [OURS]: getRawOption(OURS, 'et_divi') };
	try {
		await body({ [REF]: await session(REF), [OURS]: await session(OURS) });
	} finally {
		for (const base of [REF, OURS]) {
			remove_pages(base);
			if (et_divi[base] !== null) putRawOption(base, 'et_divi', et_divi[base]!);
		}
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
}

test('Divi: a Visual Builder save with content_save_pre and the page settings\' title and excerpt', async () => {
	await with_divi(async sessions => {
		const slug = `${PREFIX}save`;
		const ids: Record<string, number> = {};
		const answers: Record<string, unknown> = {};
		const B = { _builder_version: '4.27.6', _module_preset: 'default' };
		const modules = [{ type: 'et_pb_section', attrs: { ...B }, content: [{ type: 'et_pb_row', attrs: { ...B }, content: [{ type: 'et_pb_column', attrs: { ...B, type: '4_4' }, content: [
			{ type: 'et_pb_text', attrs: { ...B }, content: '<p>A <a href="https://example.com/" target="_blank">new tab</a> &#150; &#147;quoted&#148; &#128;5 &#8211; kept.</p>' },
		] }] }] }];
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			ids[base] = await make_page(base, s, slug, wrap(`[et_pb_text ${V}]<p>Before.</p>[/et_pb_text]`));
			const d = await backend_dynamic(base, s, vb(slug));
			const body = jq_param({
				action: 'et_fb_ajax_save', et_fb_save_nonce: d.nonces.renderSave, post_id: ids[base], layout_type: '', et_post_type: d.postType,
				options: { conditional_tags: d.conditionalTags, current_page: d.currentPage, post_type: d.postType, status: 'publish', return_rendered_content: 'false' },
				modules: JSON.stringify(modules), unsyncedGlobalSettings: 'none', et_builder_version: 'VB|Divi|4.27.6',
				settings: { et_pb_post_settings_title: '  A new title &#150; here  ', et_pb_post_settings_excerpt: '<strong>Bold</strong> excerpt &#147;q&#148; <script>x</script>' },
			});
			answers[base] = await (await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: s.cookie } })).text();
		}
		expect(answers[OURS], 'the save answer').toBe(answers[REF]);
		expect(JSON.parse(answers[REF] as string).success, 'the reference saved').toBe(true);
		expect(post_row(OURS, ids[OURS]), 'the post row (reference second)').toEqual(post_row(REF, ids[REF]));
		expect(meta(OURS, ids[OURS]), 'the post meta (reference second)').toEqual(meta(REF, ids[REF]));
	});
});

test('Divi: a module rendered in the Visual Builder with other shortcodes', async () => {
	await with_divi(async sessions => {
		const slug = `${PREFIX}render`;
		const answers: Record<string, string[]> = { [REF]: [], [OURS]: [] };
		const ids: Record<string, number> = {};
		const B = { _builder_version: '4.27.6', _module_preset: 'default' };
		// other shortcodes in a Text module's content: stripped ([gallery], [embed] and its URL)
		const objects = [
			[{ type: 'et_pb_text', attrs: { ...B }, content: '<p>One [gallery ids="1,2"] two [embed]https://example.com/[/embed] three.</p>' }],
			[{ type: 'et_pb_text', attrs: { ...B }, content: '<p>Before</p>[gallery ids="3"]<p>After &amp; [[gallery]] kept escaped.</p>' }],
		];
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			ids[base] = await make_page(base, s, slug, wrap(`[et_pb_text ${V}]<p>Render.</p>[/et_pb_text]`));
			const d = await backend_dynamic(base, s, vb(slug));
			for (const object of objects) {
				const body = jq_param({
					action: 'et_fb_ajax_render_shortcode', et_pb_render_shortcode_nonce: d.nonces.renderShortcode, et_fb_module_index: 'default',
					options: { conditional_tags: d.conditionalTags, current_page: d.currentPage, post_type: d.postType }, object,
				});
				const res = await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: s.cookie } });
				answers[base].push(`${res.status} ${normalise(await res.text(), Object.values(ids))}`);
			}
		}
		keep('render', answers[REF], answers[OURS]);
		expect(answers[OURS]).toEqual(answers[REF]);
	});
});

test('Divi: the Visual Builder with a newer autosave, from another page, on a specialty section, with a title to escape', async () => {
	await with_divi(async sessions => {
		const ids: Record<string, Record<string, number>> = { [REF]: {}, [OURS]: {} };
		const all = () => [...Object.values(ids[REF]), ...Object.values(ids[OURS])];
		const SPECIALTY = `[et_pb_section fb_built="1" specialty="on" ${V}][et_pb_column type="1_3" ${V}][et_pb_text ${V}]<p>Side</p>[/et_pb_text][/et_pb_column]`
			+ `[et_pb_column type="2_3" specialty_columns="2" ${V}][et_pb_row_inner ${V}][et_pb_column_inner type="1_2" saved_specialty_column_type="2_3" ${V}][et_pb_text ${V}]<p>A</p>[/et_pb_text][/et_pb_column_inner]`
			+ `[et_pb_column_inner type="1_2" saved_specialty_column_type="2_3" ${V}][et_pb_text ${V}]<p>B</p>[/et_pb_text][/et_pb_column_inner][/et_pb_row_inner][/et_pb_column][/et_pb_section]`;
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			ids[base].autosave = await make_page(base, s, `${PREFIX}autosave`, wrap(`[et_pb_text ${V}]<p>Saved.</p>[/et_pb_text]`));
			ids[base].source = await make_page(base, s, `${PREFIX}source`, wrap(`[et_pb_text ${V}]<p>From the source page.</p>[/et_pb_text]`));
			ids[base].copy = await make_page(base, s, `${PREFIX}copy`, '');
			ids[base].specialty = await make_page(base, s, `${PREFIX}specialty`, SPECIALTY);
			ids[base].title = await make_page(base, s, `${PREFIX}title`, wrap(`[et_pb_text ${V}]<p>Title.</p>[/et_pb_text]`), 'Tom\'s "Café" & <Co> / naïve – 2');
			// The user's autosave of the first page, newer than the page.
			const id = ids[base].autosave;
			sql(base, `INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_name, to_ping, pinged, post_modified, post_modified_gmt, post_content_filtered, post_parent, guid, post_type)
				VALUES (1, '2026-12-02 10:00:00', '2026-12-02 10:00:00', '${q(wrap(`[et_pb_text ${V}]<p>Autosaved, newer.</p>[/et_pb_text]`))}', '${PREFIX}autosave', '', 'inherit', 'closed', 'closed', '${id}-autosave-v1', '', '', '2026-12-02 10:00:00', '2026-12-02 10:00:00', '', ${id}, '', 'revision')`);
			// (the first views: the product tour off, the cached files written)
			for (const k of ['source', 'copy', 'specialty', 'title']) expect((await fetch(base + vb(`${PREFIX}${k}`), { headers: { cookie: s.cookie } })).status, `${base}: ${k}`).toBe(200);
		}
		const path = (k: string, extra = '') => ({ [REF]: vb(`${PREFIX}${k}`, extra), [OURS]: vb(`${PREFIX}${k}`, extra) });
		// The autosave: the HTML (its view deletes the autosave on each site), then no autosave left.
		html_identical(path('autosave'), all());
		for (const base of [REF, OURS]) expect(rows(base, `SELECT ID FROM wp_posts WHERE post_parent = ${ids[base].autosave} AND post_type = 'revision'`), `${base}: the autosave deleted`).toEqual([]);
		// ?from_post: the source page's content in the copy's builder.
		html_identical({ [REF]: vb(`${PREFIX}copy`, `&from_post=${ids[REF].source}`), [OURS]: vb(`${PREFIX}copy`, `&from_post=${ids[OURS].source}`) }, all());
		html_identical(path('specialty'), all());
		html_identical(path('title'), all());
	});
});

test('Divi: the backend builder frame on a builder page without a section', async () => {
	await with_divi(async sessions => {
		const slug = `${PREFIX}bfb`;
		const ids: Record<string, number> = {};
		const dynamic: Record<string, unknown> = {};
		for (const base of [REF, OURS]) {
			ids[base] = await make_page(base, sessions[base], slug, '<p>Old <strong>classic</strong> content.</p>\n\n<p>Second.</p>');
			sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${ids[base]}, '_et_pb_show_page_creation', 'off')`);
			const frame = `/${slug}/?et_fb=1&et_bfb=1&PageSpeed=off`;
			const first = await fetch(base + frame, { headers: { cookie: sessions[base].cookie } });
			// (ours names what stops it when asked: src/index.ts)
			const why = first.status === 200 || base !== OURS ? '' : (await (await fetch(base + frame, { headers: { cookie: sessions[base].cookie, 'x-wau-not-ported': 'list' } })).text()).replace(/^[\s\S]*<!-- wau-not-ported (.*) -->\s*$/, '$1').slice(0, 2000);
			expect(first.status, `${base}: the frame's first view ${why}`).toBe(200);
			dynamic[base] = JSON.parse(normalise(JSON.stringify(await backend_dynamic(base, sessions[base], frame)), Object.values(ids)).replaceAll('PAGE_ID', '0').replaceAll(base.replace(/^https?:\/\//, ''), 'SITE'));
		}
		keep('bfb', dynamic[REF], dynamic[OURS]);
		expect(dynamic[OURS], 'ETBuilderBackendDynamic').toEqual(dynamic[REF]);
		expect(meta(OURS, ids[OURS]), 'the post meta (reference second)').toEqual(meta(REF, ids[REF]));
	});
});

test('Divi: the Pages list with a builder page (Edit With Divi)', async () => {
	await with_divi(async sessions => {
		const ids: Record<string, number> = {};
		const row: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			ids[base] = await make_page(base, sessions[base], `${PREFIX}list`, wrap(`[et_pb_text ${V}]<p>Listed.</p>[/et_pb_text]`));
			const html = await (await fetch(`${base}/wp-admin/edit.php?post_type=page&s=${PREFIX}list`, { headers: { cookie: sessions[base].cookie } })).text();
			row[base] = normalise(html.match(new RegExp(`<tr id="post-${ids[base]}"[\\s\\S]*?</tr>`))?.[0] ?? `${base}: no row`, [ids[base]]).replaceAll(`inline_${ids[base]}`, 'inline_ID').replace(/_wpnonce=[0-9a-f]{10}/g, '_wpnonce=NONCE').replaceAll(base.replace(/^https?:\/\//, ''), 'SITE');
		}
		keep('list', row[REF], row[OURS]);
		expect(row[OURS]).toBe(row[REF]);
	});
});

test('Divi: a Visual Builder save by an editor without unfiltered_html (kses)', async () => {
	await with_divi(async sessions => {
		const roles = { [REF]: getRawOption(REF, 'wp_user_roles'), [OURS]: getRawOption(OURS, 'wp_user_roles') };
		try {
			wpcli('cap', 'remove', 'editor', 'unfiltered_html');
			putRawOption(OURS, 'wp_user_roles', getRawOption(REF, 'wp_user_roles')!);
			const slug = `${PREFIX}kses`;
			const ids: Record<string, number> = {};
			const answers: Record<string, string> = {};
			const B = { _builder_version: '4.27.6', _module_preset: 'default' };
			const dc = `@ET-DC@${Buffer.from(JSON.stringify({ dynamic: true, content: 'post_title', settings: { before: '<b>', after: '', enable_html: 'on' } })).toString('base64')}@`;
			const modules = [{ type: 'et_pb_section', attrs: { ...B }, content: [{ type: 'et_pb_row', attrs: { ...B }, content: [{ type: 'et_pb_column', attrs: { ...B, type: '4_4' }, content: [
				{ type: 'et_pb_text', attrs: { ...B }, content: '<p onclick="x()">Hi <script>alert(1)</script><a href="javascript:alert(1)" target="_blank">link</a> <iframe src="https://example.com/"></iframe> &#150; <em>kept</em></p>' },
				{ type: 'et_pb_heading', attrs: { ...B, title: dc, _dynamic_attributes: 'title' }, content: '' },
			] }] }] }];
			for (const base of [REF, OURS]) {
				ids[base] = await make_page(base, sessions[base], slug, wrap(`[et_pb_text ${V}]<p>Before.</p>[/et_pb_text]`));
				const s = await session(base, 'eddie', 'eddie-Pass-1');
				const d = await backend_dynamic(base, s, vb(slug));
				const body = jq_param({
					action: 'et_fb_ajax_save', et_fb_save_nonce: d.nonces.renderSave, post_id: ids[base], layout_type: '', et_post_type: d.postType,
					options: { conditional_tags: d.conditionalTags, current_page: d.currentPage, post_type: d.postType, status: 'publish', return_rendered_content: 'false' },
					modules: JSON.stringify(modules), unsyncedGlobalSettings: 'none', et_builder_version: 'VB|Divi|4.27.6',
					settings: { et_pb_post_settings_title: ' <b>Bold</b> <script>x()</script><img src="x.png"> title ', et_pb_post_settings_excerpt: '<p onclick="y()">Excerpt</p><script>z()</script> &#147;q&#148;' },
				});
				answers[base] = await (await fetch(`${base}/wp-admin/admin-ajax.php`, { method: 'POST', body, headers: { cookie: s.cookie } })).text();
			}
			expect(answers[OURS], 'the save answer').toBe(answers[REF]);
			expect(JSON.parse(answers[REF]).success, 'the reference saved').toBe(true);
			expect(post_row(REF, ids[REF]).post_content, 'the reference filtered the content').not.toContain('<script>');
			expect(post_row(OURS, ids[OURS]), 'the post row (reference second)').toEqual(post_row(REF, ids[REF]));
			expect(meta(OURS, ids[OURS]), 'the post meta (reference second)').toEqual(meta(REF, ids[REF]));
		} finally {
			for (const base of [REF, OURS]) if (roles[base] !== null) putRawOption(base, 'wp_user_roles', roles[base]!);
		}
	});
});
