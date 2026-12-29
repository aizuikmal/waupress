// 13h: the Theme Builder's local library, side by side with the reference. Through the app's own ajax actions with the nonces of
// its data blob (jQuery.post, the shapes formatTemplateForLibrary gives): a header and a body layout made (their content and a
// builder meta row put in directly), the Default Website Template (the header) and an All Pages template (the header as its
// global layout, the body) saved live; the All Pages template saved to the library with new categories and tags, the whole
// Theme Builder saved as a set into one of them; the library's items (templates, sets), a set's templates and its default
// template; each item used (a template: its layouts made again; the set: first answered with the global layouts question, then
// relinked over the default template, then duplicated); an item renamed, made a favorite, given categories, duplicated (a
// template, the set with its templates), trashed, restored, deleted; a tag added, renamed, removed; the temporary drafts cleared,
// the cloud token; a layout duplicated, a condition's children listed (searched, paged). The answers, the posts, their meta,
// the terms and the posts' terms identical, ids numbered; then the Theme Builder page with the library's terms (screen, HTML),
// Divi's Dashboard (HTML), and the Theme Builder reset (its answer, the posts and meta after it).
// Then the library item editor (?tb_template=, ?tb_set=: its interim Theme Builder post, templates and layouts made each time
// it opens): its screen and HTML, the item saved from it (et_theme_builder_api_save with library_theme_builder_id and
// library_item_id) and its interim posts trashed (et_theme_builder_trash_theme_builder); and a saved template's preview (the
// TB app's iframe: /?et_pb_preview=true&et_pb_preview_nonce=…&item_id=…, template-preview.php). Everything put back.
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { compare, OURS, REF } from './compare';
import { bump_post_ids, d1, restore_post_ids, sql, wpcli } from './sites';

test.setTimeout(1_500_000);
test.use({ actionTimeout: 30_000, navigationTimeout: 90_000 });
const PATH = '/wp-admin/admin.php?page=et_theme_builder';
const mask = ['#wp-admin-bar-wp-logo', '#footer-thankyou'];
const V = '_builder_version="4.27.6" _module_preset="default" global_colors_info="{}"';
const HEADER = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]<p>Library header</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`;
const BODY = `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V} background_color="#e3f1ff" custom_padding="24px|24px|24px|24px|false|false"]<p>Library body</p>[/et_pb_text][et_pb_post_content ${V}][/et_pb_post_content][/et_pb_column][/et_pb_row][/et_pb_section]`;
const BODY_CSS = '.et-l--body .et_pb_text { border-top: 3px solid #2ea3f2; }';

async function login(page: Page, base: string) {
	await page.goto(`${base}/wp-login.php`);
	await page.waitForLoadState('load');
	await page.fill('#user_login', 'admin');
	await page.fill('#user_pass', 'admin');
	await page.click('#wp-submit');
	await page.waitForURL(/wp-admin/);
}
// The admin page Divi lands on after an activation, loaded logged in (its one-time migrations and onboarding redirect).
// fetch(), once more when a kept-alive connection was closed by the server meanwhile (wp-cli runs between requests take longer
// than Apache's keep-alive).
async function fetch2(url: string, init?: RequestInit): Promise<Response> {
	try { return await fetch(url, init); } catch { await new Promise(r => setTimeout(r, 2000)); return fetch(url, init); }
}
async function migrated(base: string) {
	const res = await fetch2(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch2(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
	return cookie;
}
// The Theme Builder page (or the item editor: `query`), once the app has mounted and drawn its template cards.
async function open(page: Page, base: string, query = '') {
	await login(page, base);
	await page.goto(base + PATH + query);
	await page.waitForLoadState('networkidle');
	await page.waitForFunction("(document.querySelector('#et-theme-builder')?.children.length ?? 0) > 0", undefined, { timeout: 20_000 });
	await page.waitForSelector('.et-tb-template', { state: 'visible', timeout: 10_000 }).catch(() => {});
	await page.mouse.move(0, 790);
	await page.waitForTimeout(1200);
}
// One of the app's ajax actions, as its api posts it.
async function ajax(page: Page, action: string, data: Record<string, unknown> = {}): Promise<unknown> {
	return page.evaluate(async ([action, data]) => {
		const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { post(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
		const { api, nonces } = w.et_theme_builder_bundle.config;
		return new Promise(resolve => w.jQuery.post(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r)).fail(x => resolve({ failed: x.status, text: x.responseText })));
	}, [action, data] as const);
}

// The same as a GET request (the condition children's search: its parameters in the URL).
async function ajax_get(page: Page, action: string, data: Record<string, unknown> = {}): Promise<unknown> {
	return page.evaluate(async ([action, data]) => {
		const w = globalThis as unknown as { et_theme_builder_bundle: { config: { api: string; nonces: Record<string, string> } }; jQuery: { get(url: string, data: unknown): { done(f: (r: unknown) => void): { fail(f: (x: { status: number; responseText: string }) => void): void } } } };
		const { api, nonces } = w.et_theme_builder_bundle.config;
		return new Promise(resolve => w.jQuery.get(api, { action, nonce: nonces[action], ...data }).done(r => resolve(r)).fail(x => resolve({ failed: x.status, text: x.responseText })));
	}, [action, data] as const);
}

// SQL rows from either site (MySQL's values come as strings: everything compared as strings).
function rows(base: string, query: string): Record<string, string>[] {
	const list = base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
		: d1(query);
	return list.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? 'NULL' : String(v)])));
}
const one = (base: string, query: string) => Number(Object.values(rows(base, query)[0] ?? {})[0] ?? 0);
const LIB_TAXONOMIES = "'layout_category', 'layout_tag', 'et_tb_item_type', 'layout_type'";

// The marks et_theme_builder_trash_draft_and_unused_posts() puts on the posts no template uses, made in their dates' order: posts
// made in the same second on one site may fall in two on the other, so the marks are compared in their posts' order.
function unused_by_post<T extends { post_id: string; meta_key: string }>(meta: T[]): T[] {
	const at = meta.flatMap((m, i) => (m.meta_key === '_et_theme_builder_marked_as_unused' ? [i] : []));
	const sorted = at.map(i => meta[i]).sort((a, b) => Number(a.post_id.slice(1)) - Number(b.post_id.slice(1)));
	const out = [...meta];
	at.forEach((i, k) => { out[i] = sorted[k]; });
	return out;
}

// What the test wrote after post `after` and term `term_after`: posts and terms numbered in the order made (#1, … and T1, …), each
// site's URL as SITE, dates as whether they are set; the posts, their meta, the library's terms and the new posts' terms.
function snapshot(base: string, after: number, term_after: number) {
	const posts = rows(base, `SELECT ID, post_author, post_type, post_title, post_name, post_status, comment_status, ping_status, post_parent, menu_order, post_content, post_excerpt,
		guid, post_mime_type, comment_count, post_date, post_date_gmt, post_modified, post_modified_gmt FROM wp_posts WHERE ID > ${after} ORDER BY ID`);
	const ids = new Map(posts.map((p, i) => [p.ID, `#${i + 1}`]));
	const terms_made = rows(base, `SELECT term_id FROM wp_terms WHERE term_id > ${term_after} ORDER BY term_id`).map(t => t.term_id);
	const term_ids = new Map(terms_made.map((id, i) => [id, `T${i + 1}`]));
	const num = (v: string) => ids.get(v) ?? v;
	const url = (v: string) => v.replaceAll(base, 'SITE').replace(/([?&]p=)(\d+)/, (_m, a: string, id: string) => a + num(id)).replace(/\/(\d+)\/$/, (_m, id: string) => `/${num(id)}/`);
	return {
		posts: posts.map(p => ({
			...p, ID: num(p.ID), post_name: p.post_name.replace(/^\d+(?=$|-|__)/, id => num(id)), guid: url(p.guid), post_parent: num(p.post_parent),
			// (whether they are set: a post trashed in the second it was made keeps its date either way)
			post_date: p.post_date === '0000-00-00 00:00:00' ? 'ZERO' : 'SET', post_modified: 'TIME',
			post_date_gmt: p.post_date_gmt === '0000-00-00 00:00:00' ? 'ZERO' : 'SET', post_modified_gmt: 'TIME',
		})),
		meta: unused_by_post(rows(base, `SELECT post_id, meta_key, meta_value FROM wp_postmeta WHERE post_id > ${after} ORDER BY meta_id`)
			.map(m => ({ post_id: num(m.post_id), meta_key: m.meta_key, meta_value: ['_et_theme_builder_marked_as_unused', '_wp_trash_meta_time'].includes(m.meta_key) ? 'TIME' : num(m.meta_value) }))),
		terms: rows(base, `SELECT t.term_id, t.name, t.slug, t.term_group, tt.taxonomy, tt.description, tt.parent, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id
			WHERE tt.taxonomy IN (${LIB_TAXONOMIES}) ORDER BY tt.taxonomy, t.slug`).map(t => ({ ...t, term_id: term_ids.get(t.term_id) ?? 'OLD' })),
		relationships: rows(base, `SELECT r.object_id, r.term_order, tt.taxonomy, t.slug FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id
			JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id > ${after} ORDER BY r.object_id, tt.taxonomy, t.slug`).map(r => ({ ...r, object_id: num(r.object_id) })),
		ids, term_ids,
	};
}
// The answers with the same numbering: post ids where they stand in strings and keys, an id given as a number its "#n"; inside
// the terms' places (the terms answers, categories, tags, their ids, the updated terms, the new filters) a number or a key is a
// term id, numbered "Tn"; post dates as DATE.
const TERM_KEYS = new Set(['categories', 'tags', 'category_ids', 'tag_ids', 'updatedTerms', 'newFilters', 'selected_cats']);
function numbered(base: string, answer: unknown, ids: Map<string, string>, term_ids: Map<string, string>, in_terms = false) {
	const text = (v: string) => [...ids].reduce((t, [id, n]) => t.replace(new RegExp(`(?<![0-9])${id}(?![0-9])`, 'g'), n), v.replaceAll(base, 'SITE'))
		.replace(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/, 'DATE');
	const walk = (v: unknown, terms: boolean): unknown => typeof v === 'string' ? (terms && term_ids.has(v) ? term_ids.get(v) : text(v))
		: typeof v === 'number' ? (terms ? term_ids.get(String(v)) ?? v : ids.get(String(v)) ?? v)
		: Array.isArray(v) ? v.map(x => walk(x, terms))
		: v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [terms ? term_ids.get(k) ?? k : text(k), walk(x, terms || TERM_KEYS.has(k))])) : v;
	return walk(answer, in_terms);
}

// The test's rows put back: the posts made after `after` (meta, term relationships), the terms made after `term_after`, the counts
// of the terms that were there (the posts' terms gone), the options it changed.
const OPTIONS = ['_et_builder_gf_feature_cache', '_et_builder_da_feature_cache', '_site_transient_available_translations', '_site_transient_timeout_available_translations', 'et_account_status'];
type Before = { max: number; term_max: number; seq: number; options: Record<string, { option_value: string; autoload: string } | null> };
// The posts the test makes get ids from FIRST on (both sites' next post id moved there, put back afterwards): numbered in the
// pages, ids that small could also be other numbers there (a size, a font's name).
const FIRST = 7700000;
function getBefore(base: string): Before {
	const b = {
		max: one(base, 'SELECT MAX(ID) AS id FROM wp_posts'), term_max: one(base, 'SELECT MAX(term_id) AS id FROM wp_terms'),
		seq: 0,
		options: Object.fromEntries(OPTIONS.map(name => [name, (rows(base, `SELECT option_value, autoload FROM wp_options WHERE option_name = '${name}'`)[0] as { option_value: string; autoload: string } | undefined) ?? null])),
	};
	b.seq = bump_post_ids(base, FIRST);
	return b;
}
function putBack(base: string, b: Before) {
	sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${b.max}`);
	sql(base, `DELETE FROM wp_term_relationships WHERE term_taxonomy_id IN (SELECT term_taxonomy_id FROM wp_term_taxonomy WHERE term_id > ${b.term_max})`);
	sql(base, `DELETE FROM wp_term_taxonomy WHERE term_id > ${b.term_max}`);
	sql(base, `DELETE FROM wp_termmeta WHERE term_id > ${b.term_max}`);
	sql(base, `DELETE FROM wp_terms WHERE term_id > ${b.term_max}`);
	sql(base, `UPDATE wp_term_taxonomy SET count = (SELECT COUNT(*) FROM wp_term_relationships r WHERE r.term_taxonomy_id = wp_term_taxonomy.term_taxonomy_id) WHERE taxonomy IN (${LIB_TAXONOMIES})`);
	sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${b.max}`);
	sql(base, `DELETE FROM wp_posts WHERE ID > ${b.max}`);
	restore_post_ids(base, b.max, b.seq);
	for (const [name, row] of Object.entries(b.options)) {
		sql(base, `DELETE FROM wp_options WHERE option_name = '${name}'`);
		if (row) sql(base, `INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('${name}', '${row.option_value.replace(/'/g, "''")}', '${row.autoload}')`);
	}
	if (base === REF) wpcli('cache', 'flush');
}
// The Elegant Themes account status (as divi-theme-builder.spec.ts): ours gets the reference's row.
function syncAccountStatus() {
	const [row] = rows(REF, "SELECT option_value, autoload FROM wp_options WHERE option_name = 'et_account_status'");
	sql(OURS, "DELETE FROM wp_options WHERE option_name = 'et_account_status'");
	if (row) sql(OURS, `INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('et_account_status', '${row.option_value.replace(/'/g, "''")}', '${row.autoload}')`);
}

type Ids = { header: number; body: number; default_id: number; pages_id: number };
// A template as the app formats it for the library (formatTemplateForLibrary): the empty lists are not posted at all.
const formatted = (ids: Ids, which: 'default' | 'pages') => {
	const area = (id: number) => ({ enabled: '1', id });
	const globals = { header: area(ids.header), body: area(0), footer: area(0) };
	return which === 'default'
		? { autogenerated_title: '0', default: '1', enabled: '1', global_layouts: globals, layouts: globals, title: 'Default Website Template' }
		: { autogenerated_title: '0', default: '0', enabled: '1', global_layouts: globals, layouts: { header: area(ids.header), body: area(ids.body), footer: area(0) }, title: 'All Pages', use_on: ['singular:post_type:page:all'] };
};

// The two layouts, their content and a builder meta row, and the two templates saved live: on one site.
async function setup(page: Page, base: string): Promise<Ids> {
	const header = Number(((await ajax(page, 'et_theme_builder_api_create_layout', { layout_type: 'header' })) as { data: { id: number } }).data.id);
	const body = Number(((await ajax(page, 'et_theme_builder_api_create_layout', { layout_type: 'body' })) as { data: { id: number } }).data.id);
	sql(base, `UPDATE wp_posts SET post_content = '${HEADER.replace(/'/g, "''")}' WHERE ID = ${header}`);
	sql(base, `UPDATE wp_posts SET post_content = '${BODY.replace(/'/g, "''")}' WHERE ID = ${body}`);
	sql(base, `INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES (${body}, '_et_pb_custom_css', '${BODY_CSS}')`);
	if (base === REF) wpcli('cache', 'flush');
	const saved = await ajax(page, 'et_theme_builder_api_save', {
		live: '1', first_request: '1', last_request: '1', hasDefault: '0',
		templates: [
			{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: { id: header, enabled: '1' }, body: { id: '0', enabled: '1' }, footer: { id: '0', enabled: '1' } } },
			{ id: 'unsaved_pages', title: 'All Pages', autogenerated_title: '0', default: '0', enabled: '1', use_on: ['singular:post_type:page:all'], layouts: { header: { id: header, enabled: '1' }, body: { id: body, enabled: '1' }, footer: { id: '0', enabled: '1' } } },
			// (an author's archive and the archives of administrators: their conditions' children preloaded, and the role checked on the site)
			{ id: 'unsaved_authors', title: 'Authors', autogenerated_title: '0', default: '0', enabled: '1', use_on: ['archive:user:id:1', 'archive:user:role:administrator'], layouts: { header: { id: '0', enabled: '1' }, body: { id: body, enabled: '1' }, footer: { id: '0', enabled: '1' } } },
		],
	}) as { data: { updatedTemplateIds: Record<string, number> } };
	return { header, body, default_id: saved.data.updatedTemplateIds.unsaved_default, pages_id: saved.data.updatedTemplateIds.unsaved_pages };
}

// The library on one site: everything the app does with it, in order; the answers by step.
async function library(page: Page, ids: Ids): Promise<Record<string, unknown>> {
	const a: Record<string, unknown> = {};
	a.save_template = await ajax(page, 'et_theme_builder_api_save_template_to_library', {
		template: formatted(ids, 'pages'), preferences: { cloud: '0', new_category_name: 'TB Lib Cat', new_tag_name: 'TB Lib Tag,Second Tag', providedBaseUrl: '', template_name: 'Pages Template' },
	});
	const template_item = (a.save_template as { data: { post_id: number } }).data.post_id;
	a.terms_cat = await ajax(page, 'et_theme_builder_api_get_terms', { tax: 'layout_category' });
	a.terms_tag = await ajax(page, 'et_theme_builder_api_get_terms', { tax: 'layout_tag' });
	const cat = Number(Object.keys((a.terms_cat as { data: Record<string, unknown> }).data)[0]);
	a.save_set = await ajax(page, 'et_theme_builder_api_save_preset_to_library', {
		templates: [formatted(ids, 'default'), formatted(ids, 'pages')],
		preferences: { set_name: 'Site Set', isSaveAllTemplates: 'true', cloud: '0', selected_cats: [cat], new_category_name: '', new_tag_name: '', providedBaseUrl: '' },
	});
	const set_item = (a.save_set as { data: { post_id: number } }).data.post_id;
	a.items_template = await ajax(page, 'et_theme_builder_library_get_items_data', { et_item_type: 'template' });
	a.items_set = await ajax(page, 'et_theme_builder_library_get_items_data', { et_item_type: 'set' });
	a.items_wrong = await ajax(page, 'et_theme_builder_library_get_items_data', { et_item_type: 'layout' });
	a.set_items = await ajax(page, 'et_theme_builder_library_get_set_items', { itemId: set_item });
	a.set_default = await ajax(page, 'et_theme_builder_get_preset_default_template_id', { item_id: set_item });
	a.template_default = await ajax(page, 'et_theme_builder_get_preset_default_template_id', { item_id: template_item });
	a.use_template = await ajax(page, 'et_theme_builder_api_use_library_item', { item_id: template_item, override_default_website_template: '1', override_assignments: '0', download_backup: '0', incoming_layout_duplicate_decision: '' });
	a.use_set_ask = await ajax(page, 'et_theme_builder_api_use_library_item', { item_id: set_item, override_default_website_template: '0', override_assignments: '0', download_backup: '0', incoming_layout_duplicate_decision: '' });
	a.use_set_relink = await ajax(page, 'et_theme_builder_api_use_library_item', { item_id: set_item, override_default_website_template: '1', override_assignments: '1', download_backup: '0', incoming_layout_duplicate_decision: 'relink' });
	a.use_set_duplicate = await ajax(page, 'et_theme_builder_api_use_library_item', { item_id: set_item, override_default_website_template: '0', override_assignments: '0', download_backup: '0', incoming_layout_duplicate_decision: 'duplicate' });
	const update = (item_id: number, details: Record<string, unknown>) => ajax(page, 'et_theme_builder_library_update_item', { payload: { item_id, update_details: details } });
	a.rename = await update(template_item, { updateType: 'rename', itemName: 'Renamed Template', itemType: 'template' });
	a.favorite = await update(template_item, { updateType: 'toggle_fav', favoriteStatus: 'on', itemType: 'template' });
	a.edit_cats = await update(template_item, { updateType: 'edit_cats', itemCategories: [cat], newCategoryName: 'Another Cat', newTagName: 'TB Lib Tag', itemType: 'template' });
	a.duplicate_template = await update(template_item, { updateType: 'duplicate', itemName: 'Copy of Template', favoriteStatus: 'off', itemCategories: [cat], itemType: 'template' });
	const copy = Number((a.duplicate_template as { data: { newItem: number } }).data.newItem);
	a.duplicate_set = await update(set_item, { updateType: 'duplicate', itemName: 'Copy of Set', favoriteStatus: 'on', itemType: 'set' });
	const set_copy = Number((a.duplicate_set as { data: { newItem: number } }).data.newItem);
	a.trash = await update(copy, { updateType: 'delete', itemType: 'template' });
	a.items_trashed = await ajax(page, 'et_theme_builder_library_get_items_data', { et_item_type: 'template' });
	a.restore = await update(copy, { updateType: 'restore', itemType: 'template' });
	a.delete = await update(copy, { updateType: 'delete_permanently', itemType: 'template' });
	a.trash_set = await update(set_copy, { updateType: 'delete', itemType: 'set' });
	a.items_after = await ajax(page, 'et_theme_builder_library_get_items_data', { et_item_type: 'template' });
	a.sets_after = await ajax(page, 'et_theme_builder_library_get_items_data', { et_item_type: 'set' });
	a.term_add = await ajax(page, 'et_theme_builder_library_update_terms', { et_library_taxonomy: 'layout_tag', payload: [{ filterType: 'tags', updateType: 'add', id: 'Fresh Tag' }] });
	const tag = Number((a.term_add as { data: { newFilters: { id: number }[] } }).data.newFilters[0].id);
	a.term_rename = await ajax(page, 'et_theme_builder_library_update_terms', { et_library_taxonomy: 'layout_tag', payload: [{ filterType: 'tags', updateType: 'rename', id: tag, newName: 'Renamed Tag' }] });
	a.term_remove = await ajax(page, 'et_theme_builder_library_update_terms', { et_library_taxonomy: 'layout_tag', payload: [{ filterType: 'tags', updateType: 'remove', id: tag }] });
	a.term_empty = await ajax(page, 'et_theme_builder_library_update_terms', { et_library_taxonomy: 'layout_tag' });
	a.clear_temp = await ajax(page, 'et_theme_builder_library_clear_temp_data');
	a.cloud_token = await ajax(page, 'et_theme_builder_library_get_cloud_token');
	// The Theme Builder's other actions: a layout duplicated, a condition's children (searched, a page of them), the reset.
	a.duplicate_layout = await ajax(page, 'et_theme_builder_api_duplicate_layout', { layout_id: ids.body, layout_type: 'body' });
	a.settings_pages = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'singular:post_type:page:id:', search: '', page: 1 });
	a.settings_search = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'singular:post_type:post:id:', search: 'hello', page: 1 });
	a.settings_terms = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'archive:taxonomy:category:term:id:', search: '', page: 1 });
	a.settings_page_2 = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'singular:post_type:post:id:', search: '', page: 2 });
	a.settings_invalid = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'homepage', search: '', page: 1 });
	a.settings_users = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'archive:user:id:', search: '', page: 1 });
	a.settings_user_search = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'archive:user:id:', search: 'admin', page: 1 });
	a.settings_roles = await ajax_get(page, 'et_theme_builder_api_get_template_settings', { parent: 'archive:user:role:', search: '', page: 1 });
	return a;
}

test('Divi: the Theme Builder library', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = { [REF]: getBefore(REF), [OURS]: getBefore(OURS) };
	try {
		for (const base of [REF, OURS]) {
			await migrated(base);
			expect(one(base, "SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN ('et_theme_builder', 'et_template', 'et_header_layout', 'et_body_layout', 'et_footer_layout', 'et_tb_item')"), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		syncAccountStatus();
		const answers: Record<string, Record<string, unknown>> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			answers[base] = await library(page, await setup(page, base));
			await context.close();
		}
		const [ref, ours] = [snapshot(REF, before[REF].max, before[REF].term_max), snapshot(OURS, before[OURS].max, before[OURS].term_max)];
		for (const step of Object.keys(answers[REF])) {
			const terms = step.startsWith('terms_');
			expect(numbered(OURS, answers[OURS][step], ours.ids, ours.term_ids, terms), `the answer: ${step}`).toEqual(numbered(REF, answers[REF][step], ref.ids, ref.term_ids, terms));
		}
		expect(ours.posts, 'the posts').toEqual(ref.posts);
		expect(ours.meta, 'their meta').toEqual(ref.meta);
		expect(ours.terms, 'the terms').toEqual(ref.terms);
		expect(ours.relationships, "the posts' terms").toEqual(ref.relationships);

		// The Theme Builder page with the library's categories and tags.
		await compare(browser, 'divi-theme-builder-library', (page, base) => open(page, base), { mask });
		const ids = `--ids=${[...ref.ids.keys()].join(',')}:${[...ours.ids.keys()].join(',')}`;
		const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', PATH, '--login', '--brand', '--all', ids], { encoding: 'utf8', maxBuffer: 1 << 28 });
		expect(out.startsWith('identical:'), `the page with the library's terms: ${out}`).toBe(true);
		// Divi's Dashboard, which prints the Theme Builder's data too (its templates, the library's terms).
		const dashboard = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', '/wp-admin/admin.php?page=et_onboarding', '--login', '--brand', '--all', ids], { encoding: 'utf8', maxBuffer: 1 << 28 });
		expect(dashboard.startsWith('identical:'), `Divi's Dashboard with the templates and the library's terms: ${dashboard}`).toBe(true);

		// The Theme Builder reset: its answer, the posts it trashed.
		const reset: Record<string, unknown> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			reset[base] = await ajax(page, 'et_theme_builder_api_reset');
			await context.close();
		}
		expect(reset[OURS], 'the reset').toEqual(reset[REF]);
		const [ref_after, ours_after] = [snapshot(REF, before[REF].max, before[REF].term_max), snapshot(OURS, before[OURS].max, before[OURS].term_max)];
		expect(ours_after.posts, 'the posts after the reset').toEqual(ref_after.posts);
		expect(ours_after.meta, 'their meta after the reset').toEqual(ref_after.meta);
	} finally {
		for (const base of [REF, OURS]) putBack(base, before[base]);
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});

// A login cookie (a second login when the first lands on Divi's Dashboard: its one-time redirect).
async function cookie(base: string): Promise<string> {
	const login = () => fetch2(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	return (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
}

// A page as both sites print it, fetched with a login cookie: hosts, nonces and the like normalised as tools/htmldiff.ts does,
// the posts the fetch made (the item editor's interim ones) and `made` numbered after the test's own.
async function fetched(base: string, path: string, cookie: string): Promise<{ text: string; made: string[] }> {
	const max = one(base, 'SELECT MAX(ID) AS id FROM wp_posts');
	const res = await fetch2(base + path, { headers: { cookie }, redirect: 'manual' });
	const text = `${res.status}${res.headers.get('location') ? ` -> ${res.headers.get('location')}` : ''}\n${await res.text()}`;
	return { text, made: rows(base, `SELECT ID FROM wp_posts WHERE ID > ${max} ORDER BY ID`).map(r => r.ID) };
}
async function same_html(name: string, paths: Record<string, string>, cookies: Record<string, string>, ids: Record<string, string[]>) {
	const { normalise } = await import('../tools/htmldiff');
	const pages = { [REF]: await fetched(REF, paths[REF], cookies[REF]), [OURS]: await fetched(OURS, paths[OURS], cookies[OURS]) };
	const flag = `--ids=${[...ids[REF], ...pages[REF].made].join(',')}:${[...ids[OURS], ...pages[OURS].made].join(',')}`;
	// (the item's id in the page's own URL, which the admin menu's Customize link carries URL-encoded, as ITEM)
	const unnumbered = (text: string) => text.replace(/(tb_(?:template|set)(?:%3D|=))\d+/g, '$1ITEM');
	const [a, b] = [REF, OURS].map(base => normalise(unnumbered(pages[base].text), base, ['--login', '--brand', flag]).split('\n'));
	const { mkdirSync, writeFileSync } = await import('node:fs');
	mkdirSync('tests/out', { recursive: true });
	writeFileSync(`tests/out/${name}-ref.html`, a.join('\n'));
	writeFileSync(`tests/out/${name}-ours.html`, b.join('\n'));
	const at = a.findIndex((line, i) => line !== b[i]);
	expect(at === -1 && a.length === b.length, `${name}: the HTML differs at line ${at + 1}:\n  ref:  ${a.slice(at, at + 4).join('\n        ')}\n  ours: ${b.slice(at, at + 4).join('\n        ')}`).toBe(true);
}

test('Divi: the Theme Builder library item editor and template preview', async ({ browser }) => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	const before = { [REF]: getBefore(REF), [OURS]: getBefore(OURS) };
	try {
		const cookies: Record<string, string> = {};
		for (const base of [REF, OURS]) {
			await migrated(base);
			cookies[base] = await cookie(base);
			expect(one(base, "SELECT COUNT(*) AS n FROM wp_posts WHERE post_type IN ('et_theme_builder', 'et_template', 'et_header_layout', 'et_body_layout', 'et_footer_layout', 'et_tb_item')"), `${base}: no Theme Builder posts before the test`).toBe(0);
		}
		syncAccountStatus();
		// The two templates saved live, the All Pages one saved to the library, the whole Theme Builder as a set.
		const items: Record<string, { template: number; set: number }> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base);
			const ids = await setup(page, base);
			const template = await ajax(page, 'et_theme_builder_api_save_template_to_library', { template: formatted(ids, 'pages'), preferences: { cloud: '0', new_category_name: '', new_tag_name: '', providedBaseUrl: '', template_name: 'Pages Template' } }) as { data: { post_id: number } };
			const set = await ajax(page, 'et_theme_builder_api_save_preset_to_library', { templates: [formatted(ids, 'default'), formatted(ids, 'pages')], preferences: { set_name: 'Site Set', isSaveAllTemplates: 'true', cloud: '0', new_category_name: '', new_tag_name: '', providedBaseUrl: '' } }) as { data: { post_id: number } };
			items[base] = { template: template.data.post_id, set: set.data.post_id };
			await context.close();
		}
		const made = (base: string) => rows(base, `SELECT ID FROM wp_posts WHERE ID > ${before[base].max} ORDER BY ID`).map(r => r.ID);

		// The item editor of the saved template: screen and HTML (each opening makes its interim posts).
		const editor = (base: string, kind: 'tb_template' | 'tb_set') => `&_wpnonce=${'0'.repeat(10)}&${kind}=${items[base][kind === 'tb_template' ? 'template' : 'set']}`;
		await compare(browser, 'divi-theme-builder-library-editor', (page, base) => open(page, base, editor(base, 'tb_template')), { mask });
		await same_html('divi-tb-library-editor', { [REF]: PATH + editor(REF, 'tb_template'), [OURS]: PATH + editor(OURS, 'tb_template') }, cookies, { [REF]: made(REF), [OURS]: made(OURS) });
		await compare(browser, 'divi-theme-builder-library-set-editor', (page, base) => open(page, base, editor(base, 'tb_set')), { mask });
		await same_html('divi-tb-library-set-editor', { [REF]: PATH + editor(REF, 'tb_set'), [OURS]: PATH + editor(OURS, 'tb_set') }, cookies, { [REF]: made(REF), [OURS]: made(OURS) });

		// The item saved from its editor (its template retitled) and the editor's interim posts trashed, as the app does on leaving.
		const answers: Record<string, Record<string, unknown>> = {};
		for (const base of [REF, OURS]) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await open(page, base, editor(base, 'tb_template'));
			const config = await page.evaluate(() => (globalThis as unknown as { et_theme_builder_bundle: { config: { templates: { live: Record<string, unknown>[] }; localLibrary: { themeBuilderId: number } } } }).et_theme_builder_bundle.config);
			const templates = config.templates.live.map(t => {
				const layouts = t.layouts as Record<string, { id: number; enabled: boolean }>;
				return {
					id: t.id, title: 'Edited In The Library', autogenerated_title: '0', default: t.default ? '1' : '0', enabled: t.enabled ? '1' : '0', use_on: t.use_on, exclude_from: t.exclude_from,
					layouts: Object.fromEntries(Object.entries(layouts).map(([area, l]) => [area, { id: l.id, enabled: l.enabled ? '1' : '0' }])), item_id: t.item_id,
				};
			});
			const a: Record<string, unknown> = { config_templates: config.templates, local_library: config.localLibrary };
			a.save = await ajax(page, 'et_theme_builder_api_save', {
				live: '1', first_request: '1', last_request: '1', hasDefault: '0', templates, library_theme_builder_id: config.localLibrary.themeBuilderId, library_item_id: items[base].template,
			});
			a.trash = await ajax(page, 'et_theme_builder_trash_theme_builder', { theme_builder_id: config.localLibrary.themeBuilderId, item_id: items[base].template, cloud_item_id: 0 });
			answers[base] = a;
			await context.close();
		}
		const [ref, ours] = [snapshot(REF, before[REF].max, before[REF].term_max), snapshot(OURS, before[OURS].max, before[OURS].term_max)];
		for (const step of Object.keys(answers[REF])) {
			expect(numbered(OURS, answers[OURS][step], ours.ids, ours.term_ids), `the answer: ${step}`).toEqual(numbered(REF, answers[REF][step], ref.ids, ref.term_ids));
		}
		expect(ours.posts, 'the posts').toEqual(ref.posts);
		expect(ours.meta, 'their meta').toEqual(ref.meta);
		expect(ours.terms, 'the terms').toEqual(ref.terms);
		expect(ours.relationships, "the posts' terms").toEqual(ref.relationships);

		// An author's archive under the Authors template (its conditions: the author, the administrators' role), logged in.
		await same_html('divi-tb-library-author', { [REF]: '/author/admin/', [OURS]: '/author/admin/' }, cookies, { [REF]: made(REF), [OURS]: made(OURS) });

		// The saved template's preview, as the app's iframe opens it (its nonce from the page's data blob).
		const preview = async (base: string, cookie: string) => {
			const html = await (await fetch2(base + PATH, { headers: { cookie } })).text();
			const nonce = /"et_pb_preview_nonce":"([0-9a-f]{10})"/.exec(html)?.[1] ?? '';
			return `/?et_pb_preview=true&et_pb_preview_nonce=${nonce}&iframe_id=et-fb-preview-test-1&item_id=${items[base].template}`;
		};
		await same_html('divi-tb-library-preview', { [REF]: await preview(REF, cookies[REF]), [OURS]: await preview(OURS, cookies[OURS]) }, cookies, { [REF]: made(REF), [OURS]: made(OURS) });
		await compare(browser, 'divi-theme-builder-library-preview', async (page, base) => {
			await login(page, base);
			await page.goto(base + PATH);
			const nonce = await page.evaluate(() => (globalThis as unknown as { et_theme_builder_bundle: { config: { nonces: Record<string, string> } } }).et_theme_builder_bundle.config.nonces.et_pb_preview_nonce);
			await page.goto(`${base}/?et_pb_preview=true&et_pb_preview_nonce=${nonce}&iframe_id=et-fb-preview-test-1&item_id=${items[base].template}`);
			await page.waitForLoadState('networkidle');
			await page.evaluate('document.fonts.ready');
			await page.waitForTimeout(1000);
		});
	} finally {
		for (const base of [REF, OURS]) putBack(base, before[base]);
		execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
	}
});
