// Feature 13f: Divi's import and export (Portability.php, the Theme Builder's api.php), Divi active, side by side with the
// reference, through the ajax actions the dialogs and the Theme Builder app post (et_core_portability_export / _import and the
// download, et_theme_builder_api_export_theme_builder / _step / _download, _import_theme_builder / _step), with each site's own
// nonces. Every answer and every exported file is compared byte for byte once the hosts and the timestamps are put aside; the
// rows the imports write (options, posts, their meta and terms, attachments) are compared the same way, then the pages they
// change are compared on the public site.
// - The Theme Builder: a fixture export (a default template with a global header and footer) imported in its steps, the
//   templates it answers saved as the app saves them (et_theme_builder_api_save); the layouts' rows and the home page compared;
//   then those templates exported in steps and downloaded.
// - Options: the Customizer's (et_divi_mods, with Additional CSS), the Theme Options' (epanel, with a logo image that is
//   already in the Media Library, and Google API settings) and the Role Editor's (et_pb_roles) imported; et_divi and the rows they touch compared and the home page;
//   then every options context exported: the Role Editor's, the Theme Options' (temporary ones too), the Customizer's.
// - Layouts: a builder layout (et_builder: an image, a preset, a global color) imported into a page (replace), the page
//   compared; a layout exported from posted content. The Divi Library: a fixture export of two layouts (categories with a
//   parent, tags, meta, a featured image, a gallery, seven images: two pages of five) imported in its pages; the posts, their
//   meta and terms and the attachments compared; then the Library exported (two pages of images) and downloaded.
// Before each part both sites' next post and term ids are made the same (the reference's AUTO_INCREMENT, our sqlite_sequence),
// so the new rows' ids match. Afterwards the rows are put back: the posts, meta, terms and options the test made or changed
// (not with KEEP=1, while porting).
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { compare, OURS, REF } from './compare';
import { d1, sql, wpcli } from './sites';

test.setTimeout(1_800_000);
const SITES = [REF, OURS];
const mask = ['#wp-admin-bar-wp-logo'];

// ---- Talking to a site as the dialogs do ----

type Session = { base: string; cookie: string; nonces: Record<string, string>; tb: Record<string, string> };
async function request(s: Pick<Session, 'base' | 'cookie'>, path: string, init: RequestInit = {}) {
	// (a socket the test process kept alive from an earlier spec can be closed by the server as it is reused: tried once more)
	const go = () => fetch(s.base + path, { redirect: 'manual', ...init, headers: { cookie: s.cookie, ...(init.headers as Record<string, string> ?? {}) } });
	return go().catch(() => go());
}
async function session(base: string): Promise<Session> {
	// (the login too: after beforeAll's request and the snapshot's wp-cli calls, which block the event loop past the reference's
	// keep-alive timeout, the kept-alive socket is closed under it: "other side closed")
	const res = await request({ base, cookie: 'wordpress_test_cookie=WP%20Cookie%20check' }, '/wp-login.php', { method: 'POST', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }) });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	const s: Session = { base, cookie, nonces: {}, tb: {} };
	await request(s, '/wp-admin/themes.php?activated=true'); // Divi's one-time migrations, as after an activation
	const library = await (await request(s, '/wp-admin/edit.php?post_type=et_pb_layout')).text();
	const localized = /var etCorePortability = (\{.*?\});/s.exec(library);
	if (!localized) throw new Error(`${base}: no etCorePortability on the Divi Library page`);
	s.nonces = (JSON.parse(localized[1]) as { nonces: Record<string, string> }).nonces;
	return s;
}
// The Theme Builder app's nonces (its page's data blob).
async function tb_nonces(s: Session) {
	const page = await (await request(s, '/wp-admin/admin.php?page=et_theme_builder')).text();
	for (const action of ['et_theme_builder_api_export_theme_builder', 'et_theme_builder_api_import_theme_builder', 'et_theme_builder_api_save']) {
		const m = new RegExp(`"${action}":"(\\w+)"`).exec(page);
		if (!m) throw new Error(`${s.base}: no ${action} nonce on the Theme Builder page`);
		s.tb[action] = m[1];
	}
}
// jQuery.param(): nested objects and arrays as PHP's bracketed names.
function param(data: Record<string, unknown>, prefix = '', out: [string, string][] = []): [string, string][] {
	for (const [k, v] of Object.entries(data)) {
		const name = prefix ? `${prefix}[${k}]` : k;
		if (Array.isArray(v)) v.forEach((x, i) => (x && typeof x === 'object' ? param(x as Record<string, unknown>, `${name}[${i}]`, out) : out.push([`${name}[]`, String(x)])));
		else if (v && typeof v === 'object') param(v as Record<string, unknown>, name, out);
		else out.push([name, v === null || v === undefined ? '' : String(v)]);
	}
	return out;
}
// An ajax call: [status, content type, body].
async function ajax(s: Session, data: Record<string, unknown>, file?: { name: string; body: string }): Promise<[number, string, string]> {
	let body: URLSearchParams | FormData;
	if (file) {
		body = new FormData();
		for (const [k, v] of param(data)) body.append(k, v);
		body.append('file', new Blob([file.body], { type: 'application/json' }), file.name);
	} else {
		body = new URLSearchParams(param(data));
	}
	const res = await request(s, '/wp-admin/admin-ajax.php', { method: 'POST', body });
	return [res.status, res.headers.get('content-type') ?? '', await res.text()];
}
const json = (answer: [number, string, string]) => JSON.parse(answer[2]) as Record<string, unknown> & { data?: Record<string, unknown> };
// An answer as both sites' can be compared: no host, no timestamp.
const norm = (s: string, base: string) => s.replaceAll(base, 'SITE').replaceAll(base.replaceAll('/', '\\/'), 'SITE').replace(/\d{16,}/g, 'TS')
	// (the answers' timestamp, hrtime's nanoseconds: fewer than 16 digits on a reference up less than 11.6 days)
	.replace(/(timestamp\\*":\\*")\d+/g, '$1TS');
// Each site's answers to the same steps, identical.
function same(label: string, answers: Map<string, string>) {
	const [a, o] = [norm(answers.get(REF)!, REF), norm(answers.get(OURS)!, OURS)];
	if (a === o) return;
	const i = [...a].findIndex((c, n) => c !== o[n]);
	expect(o.slice(Math.max(0, i - 300), i + 300), `${label}: ours differs at ${i}`).toBe(a.slice(Math.max(0, i - 300), i + 300));
	expect(o, label).toBe(a);
}

// The dialog's export: et_core_portability_export, page after page while images are paginated, then the download; the
// answers, then the file.
async function export_context(s: Session, context: string, extra: Record<string, unknown> = {}): Promise<{ answers: string[]; file: string }> {
	const answers: string[] = [];
	let data: Record<string, unknown> = { action: 'et_core_portability_export', nonce: s.nonces.export, content: false, timestamp: 0, post: '', context, page: 1, selection: false, ...extra };
	let r: ReturnType<typeof json>;
	for (;;) {
		const answer = await ajax(s, data);
		answers.push(answer.join(' '));
		r = json(answer);
		if (r.page === undefined) break;
		data = { ...data, page: Number(r.page) + 1, timestamp: r.timestamp };
	}
	const timestamp = (r.data as { timestamp: string }).timestamp;
	const download = await request(s, `/wp-admin/?et_core_portability=1&context=${context}&name=${encodeURIComponent(encodeURIComponent('Export'))}&nonce=${s.nonces.export}&timestamp=${timestamp}`);
	answers.push(`${download.status} ${download.headers.get('content-type')} ${download.headers.get('content-disposition')}`);
	return { answers, file: await download.text() };
}
// The dialog's import: et_core_portability_import with the file, then again (no file) for each page of images.
async function import_context(s: Session, context: string, file: string, extra: Record<string, unknown> = {}): Promise<string[]> {
	const answers: string[] = [];
	let data: Record<string, unknown> = { action: 'et_core_portability_import', nonce: s.nonces.import, content: false, timestamp: 0, post: '', context, page: 1, include_global_presets: false, ...extra };
	let answer = await ajax(s, data, { name: 'fixture.json', body: file });
	for (;;) {
		answers.push(answer.join(' '));
		const r = json(answer);
		if (r.page === undefined) break;
		data = { ...data, page: Number(r.page) + 1, timestamp: r.timestamp, file: null };
		answer = await ajax(s, data);
	}
	return answers;
}

// ---- Rows ----

function rows(base: string, query: string): Record<string, string>[] {
	const list = base === REF
		? JSON.parse(wpcli('eval', `global $wpdb; echo json_encode($wpdb->get_results(base64_decode('${Buffer.from(query).toString('base64')}'), ARRAY_A));`)) as Record<string, unknown>[]
		: d1(query);
	return list.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? 'NULL' : String(v)])));
}
const one = (base: string, query: string) => Number(Object.values(rows(base, query)[0] ?? {})[0] ?? 0);
// The same rows on both sites (hosts put aside).
function same_rows(label: string, query: string) {
	same(label, new Map(SITES.map(base => [base, JSON.stringify(rows(base, query), null, 1)])));
}

// Options as they are, and putting them back.
type OptionRow = { option_value: string; autoload: string } | null;
function get_options(base: string, names: string[]): Record<string, OptionRow> {
	return Object.fromEntries(names.map(name => [name, (rows(base, `SELECT option_value, autoload FROM wp_options WHERE option_name = '${name}'`)[0] as OptionRow) ?? null]));
}
function put_options(base: string, saved: Record<string, OptionRow>) {
	if (base === REF) {
		wpcli('eval', `global $wpdb; foreach (json_decode(base64_decode('${Buffer.from(JSON.stringify(saved)).toString('base64')}'), true) as $n => $row) { $wpdb->delete($wpdb->options, ['option_name' => $n]); if ($row) $wpdb->insert($wpdb->options, ['option_name' => $n, 'option_value' => $row['option_value'], 'autoload' => $row['autoload']]); } wp_cache_flush();`);
		return;
	}
	for (const [name, row] of Object.entries(saved)) {
		d1(`DELETE FROM wp_options WHERE option_name = '${name}'`);
		if (row) d1(`INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('${name}', '${row.option_value.replace(/'/g, "''")}', '${row.autoload}')`);
	}
}
// What the imports write or the pages' first views change.
const OPTIONS = ['et_divi', 'theme_mods_Divi', 'et_pb_role_settings', 'et_google_api_settings', 'et_divi_builder_global_presets_ng', 'et_divi_builder_presets_history_meta',
	'et_divi_builder_presets_history_item_0', '_et_core_portability_temp_files', '_et_builder_gf_feature_cache', '_et_builder_da_feature_cache'];

// Both sites' next post, term and term_taxonomy ids made the same (past both sites' own), so the rows the test makes match.
function align_ids() {
	for (const [table, id] of [['wp_posts', 'ID'], ['wp_terms', 'term_id'], ['wp_term_taxonomy', 'term_taxonomy_id']]) {
		const next = Math.max(...SITES.map(base => one(base, `SELECT MAX(${id}) FROM ${table}`)), one(OURS, `SELECT seq FROM sqlite_sequence WHERE name = '${table}'`),
			Number(rows(REF, `SHOW TABLE STATUS LIKE '${table}'`)[0]?.Auto_increment ?? 0)) + 10;
		sql(REF, `ALTER TABLE ${table} AUTO_INCREMENT = ${next}`);
		d1(`UPDATE sqlite_sequence SET seq = ${next - 1} WHERE name = '${table}'`);
	}
}
// The posts, meta and terms past those ids, and the options, put back.
type Before = { posts: number; terms: number; tts: number; options: Record<string, OptionRow> };
const snapshot = (base: string): Before => ({
	posts: one(base, 'SELECT MAX(ID) FROM wp_posts'), terms: one(base, 'SELECT MAX(term_id) FROM wp_terms'), tts: one(base, 'SELECT MAX(term_taxonomy_id) FROM wp_term_taxonomy'),
	options: get_options(base, OPTIONS),
});
function put_back(base: string, before: Before) {
	if (process.env.KEEP === '1') return; // (while porting: the rows left to look at)
	sql(base, `DELETE FROM wp_term_relationships WHERE object_id > ${before.posts} OR term_taxonomy_id > ${before.tts}`);
	sql(base, `DELETE FROM wp_postmeta WHERE post_id > ${before.posts}`);
	sql(base, `DELETE FROM wp_posts WHERE ID > ${before.posts}`);
	sql(base, `DELETE FROM wp_term_taxonomy WHERE term_taxonomy_id > ${before.tts}`);
	sql(base, `DELETE FROM wp_termmeta WHERE term_id > ${before.terms}`);
	sql(base, `DELETE FROM wp_terms WHERE term_id > ${before.terms}`);
	sql(base, "DELETE FROM wp_options WHERE option_name LIKE '\\_transient\\_%et\\_theme\\_builder\\_%' OR option_name LIKE '\\_transient\\_timeout\\_%et\\_theme\\_builder\\_%'");
	put_options(base, before.options);
	if (base === REF) wpcli('cache', 'flush');
}
// The reference's rows on our site (the same starting point).
function copy_options(names: string[]) {
	put_options(OURS, get_options(REF, names));
}

// ---- Fixtures ----

const b64 = (file: string) => readFileSync(`tests/fixtures/${file}`).toString('base64');
// A small PNG of one color (more images than the fixtures have).
const png = (rgb: [number, number, number]) => {
	const img = new PNG({ width: 24, height: 16 });
	for (let i = 0; i < img.data.length; i += 4) img.data.set([...rgb, 255], i);
	return PNG.sync.write(img).toString('base64');
};
const EXAMPLE = 'https://example.test/wp-content/uploads/2025/06';
// A module's attributes as the Visual Builder saves them.
const DEFAULTS = '_builder_version="4.27.6" _module_preset="default" global_colors_info="{}"';
const module = (inner: string) => `[et_pb_section fb_built="1" ${DEFAULTS}][et_pb_row ${DEFAULTS}][et_pb_column type="4_4" ${DEFAULTS}]${inner}[/et_pb_column][/et_pb_row][/et_pb_section]`;

// The Theme Builder: a default template with a global header and footer.
const TB_FIXTURE = JSON.stringify({
	context: 'et_theme_builder',
	templates: [{ title: 'Default Website Template', autogenerated_title: false, default: true, enabled: true, use_on: [], exclude_from: [],
		layouts: { header: { id: 9301, enabled: true }, body: { id: 0, enabled: true }, footer: { id: 9302, enabled: true } },
		description: '<span class="et-cloud-app-layout-desc-item-global">Default Website Template</span>' }],
	layouts: Object.fromEntries([[9301, 'et_header_layout', 'Header from the fixture'], [9302, 'et_footer_layout', 'Footer from the fixture']].map(([id, type, text]) => [id, {
		context: 'et_builder', data: { [id]: module(`[et_pb_text ${DEFAULTS}]<p>${text}</p>[/et_pb_text]`) }, images: [], post_title: 'Theme Builder Layout', post_type: type,
		theme_builder: { is_global: true }, global_colors: null, post_meta: [{ key: '_et_pb_use_builder', value: 'on' }, { key: '_et_pb_show_page_creation', value: 'on' }],
	}])),
	presets: {}, has_default_template: true, has_global_layouts: true,
});
// The Customizer's settings, with Additional CSS.
const MODS_FIXTURE = JSON.stringify({
	context: 'et_divi_mods',
	data: {
		// (what a real export carries: Divi's one-time migrations' flags, which the import would otherwise drop)
		static_css_custom_css_safety_check_done: true, presets_storage_migrated_flag: true, builder_global_presets_history_migrated: true, '2_5_flush_rewrite_rules': 'done',
		et_flush_rewrite_rules_library: '4.27.6', divi_previous_installed_version: '', divi_latest_installed_version: '4.27.6', divi_skip_font_subset_force: true,
		et_pb_clear_templates_cache: true, builder_custom_defaults: {}, customizer_settings_migrated_flag: true, builder_custom_defaults_unmigrated: false,
		divi_email_provider_credentials_migrated: true, custom_defaults_migrated_flag: true, divi_1_3_images: 'checked', et_pb_layouts_updated: true,
		library_removed_legacy_layouts: true, divi_2_4_documentation_message: 'triggered',
		accent_color: '#e02b20', link_color: '#e02b20', font_color: '#333333', header_color: '#222222', body_font_size: 16, body_header_size: 32, primary_nav_bg: '#f5f2ea', wp_custom_css: '.et_pb_text p { letter-spacing: 1px; }' },
	presets: '', global_colors: '', images: [], thumbnails: [],
});
// The Theme Options: a logo (the Media Library's logo.png, the same file: it is reused), the footer's social icons, Google API.
const EPANEL_FIXTURE = JSON.stringify({
	context: 'epanel',
	data: { divi_logo: `${EXAMPLE}/logo.png`, divi_show_facebook_icon: 'false', divi_show_twitter_icon: 'on', divi_disable_toptier: 'on', et_google_api_settings: { enqueue_google_maps_script: 'on', use_google_fonts: 'on', api_key: 'from-the-file' } },
	presets: '', global_colors: '', images: { [`${EXAMPLE}/logo.png`]: { encoded: b64('logo.png'), url: `${EXAMPLE}/logo.png` } }, thumbnails: [],
});
// The Role Editor's settings: two roles' switches.
const ROLES_FIXTURE = JSON.stringify({
	context: 'et_pb_roles',
	data: { editor: { ab_testing: 'off', et_pb_accordion: 'off', save_library: 'off' }, author: { use_visual_builder: 'off', edit_colors: 'off' } },
	presets: '', global_colors: '', images: [], thumbnails: [],
});
// A builder layout: a text in a color that is a global color, its preset, and an image.
const LAYOUT_FIXTURE = JSON.stringify({
	context: 'et_builder',
	data: { 9201: module(`[et_pb_text _builder_version="4.27.6" _module_preset="9a1b2c3d-0000-4000-8000-000000000001" background_color="#3f6d8a" global_colors_info="{%22gcid-port-blue%22:%5B%22background_color%22%5D}"]<p>Imported layout</p>[/et_pb_text][et_pb_image src="${EXAMPLE}/sunset.jpg" ${DEFAULTS}][/et_pb_image]`) },
	presets: { et_pb_text: { default: '9a1b2c3d-0000-4000-8000-000000000001', presets: { '9a1b2c3d-0000-4000-8000-000000000001': { name: 'Text Portability', version: '4.27.6', settings: { text_font_size: '18px' } } } } },
	global_colors: [['gcid-port-blue', { color: '#3f6d8a', active: 'yes' }]],
	images: { [`${EXAMPLE}/sunset.jpg`]: { encoded: b64('sunset.jpg'), url: `${EXAMPLE}/sunset.jpg` } }, thumbnails: [],
});
// The Divi Library: two layouts, seven images (two pages of five), a featured image, a gallery by ids.
const COLORS: [number, number, number][] = [[200, 40, 40], [40, 160, 60], [40, 70, 200], [220, 180, 30], [140, 40, 160]];
const LIBRARY_IMAGES = Object.fromEntries([
	...COLORS.map((rgb, i) => [`${EXAMPLE}/swatch-${i + 1}.png`, { encoded: png(rgb), url: `${EXAMPLE}/swatch-${i + 1}.png` }]),
	[`${EXAMPLE}/harbour.jpg`, { encoded: b64('harbour.jpg'), url: `${EXAMPLE}/harbour.jpg`, id: 801 }],
	[`${EXAMPLE}/gallery-2.png`, { encoded: png([10, 10, 10]), url: `${EXAMPLE}/gallery-2.png`, id: 802 }],
]);
const term = (name: string, slug: string, taxonomy: string, parent: string | 0 = 0, all_parents: Record<string, unknown> = {}) => ({ name, slug, taxonomy, parent, all_parents, description: '' });
const LIBRARY_FIXTURE = JSON.stringify({
	context: 'et_builder_layouts',
	data: {
		9102: {
			ID: 9102, post_date: '2026-11-20 10:00:00', post_date_gmt: '2026-11-20 10:00:00',
			post_content: module(`[et_pb_gallery gallery_ids="801,802" ${DEFAULTS}][/et_pb_gallery][et_pb_image src="${EXAMPLE}/swatch-4.png" ${DEFAULTS}][/et_pb_image][et_pb_image src="${EXAMPLE}/swatch-5.png" ${DEFAULTS}][/et_pb_image]`),
			post_title: 'Portability gallery', post_excerpt: '', post_status: 'publish', comment_status: 'closed', ping_status: 'closed', post_password: '', post_name: 'portability-gallery',
			to_ping: '', pinged: '', post_modified: '2026-11-20 10:00:00', post_modified_gmt: '2026-11-20 10:00:00', post_content_filtered: '', post_parent: 0, menu_order: 0,
			post_type: 'et_pb_layout', post_mime_type: '', comment_count: '0', filter: 'raw',
			post_meta: { _et_pb_built_for_post_type: ['page'], _et_pb_use_builder: ['on'], _et_builder_version: ['VB|Divi|4.27.6'], _thumbnail_id: ['777'] },
			terms: { 1: term('layout', 'layout', 'layout_type'), 2: term('not_global', 'not_global', 'scope'), 3: term('Portability heroes', 'portability-heroes', 'layout_category', 'portability-sections', { 'portability-sections': { name: 'Portability sections', description: '', parent: 0 } }), 4: term('bright', 'bright', 'layout_tag') },
		},
		9101: {
			ID: 9101, post_date: '2026-11-19 09:00:00', post_date_gmt: '2026-11-19 09:00:00',
			post_content: module(`[et_pb_image src="${EXAMPLE}/swatch-1.png" ${DEFAULTS}][/et_pb_image][et_pb_image src="${EXAMPLE}/swatch-2.png" ${DEFAULTS}][/et_pb_image][et_pb_image src="${EXAMPLE}/swatch-3.png" ${DEFAULTS}][/et_pb_image][et_pb_text ${DEFAULTS}]<p>Hero text</p>[/et_pb_text]`),
			post_title: 'Portability hero', post_excerpt: '', post_status: 'publish', comment_status: 'closed', ping_status: 'closed', post_password: '', post_name: 'portability-hero',
			to_ping: '', pinged: '', post_modified: '2026-11-19 09:00:00', post_modified_gmt: '2026-11-19 09:00:00', post_content_filtered: '', post_parent: 0, menu_order: 0,
			post_type: 'et_pb_layout', post_mime_type: '', comment_count: '0', filter: 'raw',
			post_meta: { _et_pb_built_for_post_type: ['page'], _et_pb_use_builder: ['on'] },
			terms: { 1: term('layout', 'layout', 'layout_type'), 2: term('not_global', 'not_global', 'scope'), 5: term('Portability sections', 'portability-sections', 'layout_category') },
		},
	},
	presets: '', global_colors: '',
	images: LIBRARY_IMAGES,
	// (a small image: a big one gets a -scaled copy, which each image library encodes its own way, and that copy is exported)
	thumbnails: { 777: { [`${EXAMPLE}/featured.png`]: { encoded: png([90, 120, 30]), url: `${EXAMPLE}/featured.png`, id: 777 } } },
});

// The rows the imports make: posts past `after` (their dates when they are not attachments or revisions, dated now; `dated`
// false: none, all made now), their meta
// (not the attachments' metadata: image libraries write their sizes' file sizes differently), their terms.
const POST_COLUMNS = 'ID, post_title, post_name, post_content, post_excerpt, post_status, comment_status, ping_status, post_password, post_parent, menu_order, post_type, post_mime_type, guid';
function same_posts(label: string, after: number, dated = true) {
	const date = (column: string) => (dated ? `CASE WHEN post_type IN ('attachment', 'revision') THEN '' ELSE ${column} END` : "''");
	same_rows(`${label}: posts`, `SELECT ${POST_COLUMNS}, ${date('post_date')} AS d, ${date('post_date_gmt')} AS dg FROM wp_posts WHERE ID > ${after} ORDER BY ID`);
	same_rows(`${label}: meta`, `SELECT post_id, meta_key, meta_value FROM wp_postmeta WHERE post_id > ${after} AND meta_key NOT IN ('_wp_attachment_metadata', '_edit_lock') ORDER BY post_id, meta_key, meta_value`);
	same_rows(`${label}: terms`, `SELECT r.object_id, tt.term_taxonomy_id, t.term_id, t.name, t.slug, tt.taxonomy, tt.description, tt.parent, tt.count FROM wp_term_relationships r
		JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id WHERE r.object_id > ${after} ORDER BY r.object_id, tt.term_taxonomy_id`);
}

test.beforeAll(async () => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	// The request after an activation finishes the switch and goes on to Divi's Dashboard (et_onboarding_trigger_redirect):
	// a request of its own, so the logins that follow are not that one.
	for (const base of SITES) await fetch(`${base}/wp-login.php`, { redirect: 'manual' });
});
test.afterAll(() => execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' }));

test('Divi portability: the Theme Builder', async ({ browser }) => {
	const before = new Map(SITES.map(base => [base, snapshot(base)]));
	try {
		const sessions = new Map<string, Session>();
		for (const base of SITES) { const s = await session(base); await tb_nonces(s); sessions.set(base, s); }
		copy_options(['et_divi', 'theme_mods_Divi']);
		align_ids();
		// The import: the file, then its steps (one per layout); the templates it answers saved as the app saves them.
		const answers = new Map<string, string>();
		const templates = new Map<string, Record<string, unknown>[]>();
		for (const base of SITES) {
			const s = sessions.get(base)!;
			const nonce = s.tb.et_theme_builder_api_import_theme_builder;
			const out: string[] = [];
			const start = await ajax(s, { action: 'et_theme_builder_api_import_theme_builder', nonce, override_default_website_template: '1', import_presets: '0', incoming_layout_duplicate_decision: '' }, { name: 'templates.json', body: TB_FIXTURE });
			out.push(start.join(' '));
			const { id, steps } = json(start).data as { id: string; steps: number };
			let last: Record<string, unknown> = {};
			for (let step = 0; step < steps; step++) {
				const answer = await ajax(s, { action: 'et_theme_builder_api_import_theme_builder_step', nonce, id, step, chunk: 0 });
				out.push(answer.join(' ').replace(id, 'ID'));
				last = json(answer).data!;
			}
			answers.set(base, out.join('\n').replace(id, 'ID'));
			templates.set(base, last.templates as Record<string, unknown>[]);
			const save = await ajax(s, {
				action: 'et_theme_builder_api_save', nonce: s.tb.et_theme_builder_api_save, live: '1', first_request: '1', last_request: '1', hasDefault: '0',
				templates: (last.templates as Record<string, unknown>[]).map(t => ({
					id: 'unsaved_default', title: t.title, autogenerated_title: t.autogenerated_title ? '1' : '0', default: t.default ? '1' : '0', enabled: t.enabled ? '1' : '0',
					layouts: Object.fromEntries(Object.entries(t.layouts as Record<string, { id: number; enabled: boolean }>).map(([k, l]) => [k, { id: String(l.id), enabled: l.enabled ? '1' : '0' }])),
				})),
			});
			expect(json(save).success, `${base}: the templates saved`).toBe(true);
		}
		same('the Theme Builder import', answers);
		const after = before.get(REF)!.posts;
		same_posts('the Theme Builder import', Math.max(after, before.get(OURS)!.posts), false);
		// The home page with the imported header and footer.
		await compare(browser, 'divi-portability-tb-home', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/`); await page.waitForLoadState('load'); }
			await page.evaluate('document.fonts.ready');
		}, { mask });

		// The export of those templates: its steps, then the download.
		const exports = new Map<string, string>();
		for (const base of SITES) {
			const s = sessions.get(base)!;
			const nonce = s.tb.et_theme_builder_api_export_theme_builder;
			const live = rows(base, "SELECT p.ID FROM wp_posts p WHERE p.post_type = 'et_template' AND p.post_status = 'publish' ORDER BY p.ID DESC LIMIT 1")[0].ID;
			const meta = (key: string) => rows(base, `SELECT meta_value FROM wp_postmeta WHERE post_id = ${live} AND meta_key = '${key}'`)[0]?.meta_value ?? '0';
			const header = meta('_et_header_layout_id'), footer = meta('_et_footer_layout_id');
			const start = await ajax(s, {
				action: 'et_theme_builder_api_export_theme_builder', nonce,
				templates: [{ id: live, title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: { id: header, enabled: '1' }, body: { id: '0', enabled: '1' }, footer: { id: footer, enabled: '1' } } }],
				global_layouts: { header, body: '0', footer },
			});
			const out = [start.join(' ')];
			const { id, steps } = json(start).data as { id: string; steps: number };
			for (let step = 0; step < steps; step++) out.push((await ajax(s, { action: 'et_theme_builder_api_export_theme_builder_step', nonce, id, step, chunk: 0 })).join(' '));
			const download = await request(s, `/wp-admin/admin-ajax.php?action=et_theme_builder_api_export_theme_builder_download&nonce=${nonce}&id=${id}&filename=${encodeURIComponent('My templates')}`);
			out.push(`${download.status} ${download.headers.get('content-type')} ${download.headers.get('content-disposition')}`, await download.text());
			exports.set(base, out.join('\n').replaceAll(id, 'ID'));
		}
		same('the Theme Builder export', exports);
		// The template saved without its layouts: the save clears the pages' dynamic assets files (remove_static_resources).
		for (const base of SITES) {
			const s = sessions.get(base)!;
			const off = { id: '0', enabled: '1' };
			await ajax(s, { action: 'et_theme_builder_api_save', nonce: s.tb.et_theme_builder_api_save, live: '1', first_request: '1', last_request: '1', hasDefault: '0',
				templates: [{ id: 'unsaved_default', title: 'Default Website Template', autogenerated_title: '0', default: '1', enabled: '1', layouts: { header: off, body: off, footer: off } }] });
		}
	} finally {
		for (const base of SITES) put_back(base, before.get(base)!);
	}
});

test('Divi portability: options', async ({ browser }) => {
	const before = new Map(SITES.map(base => [base, snapshot(base)]));
	const css = new Map(SITES.map(base => [base, rows(base, "SELECT ID, post_content FROM wp_posts WHERE post_type = 'custom_css'")]));
	const sessions = new Map<string, Session>();
	// Each site's Customizer settings as they were, exported first: imported back at the end, which also empties et-cache (its
	// Customizer CSS files, written by the views of the imported settings), as the Additional CSS it writes does.
	const original = new Map<string, string>();
	try {
		for (const base of SITES) sessions.set(base, await session(base));
		copy_options(['et_divi', 'theme_mods_Divi', 'et_google_api_settings', 'et_pb_role_settings']);
		align_ids();
		for (const base of SITES) original.set(base, (await export_context(sessions.get(base)!, 'et_divi_mods')).file);
		// The imports: the Customizer's, the Theme Options', the Role Editor's.
		for (const [context, file] of [['et_divi_mods', MODS_FIXTURE], ['epanel', EPANEL_FIXTURE], ['et_pb_roles', ROLES_FIXTURE]]) {
			const answers = new Map<string, string>();
			for (const base of SITES) answers.set(base, (await import_context(sessions.get(base)!, context, file)).join('\n'));
			same(`the ${context} import`, answers);
			// The home page viewed: its init (et_sync_custom_css_options, which the reference's wp-cli reads below run too).
			for (const base of SITES) await fetch(`${base}/`).catch(() => fetch(`${base}/`)); // (once more: see request())
			for (const name of ['et_divi', 'theme_mods_Divi', 'et_google_api_settings', 'et_pb_role_settings', '_et_core_portability_temp_files']) {
				same(`${name} after the ${context} import`, new Map(SITES.map(base => [base, JSON.stringify(get_options(base, [name]))])));
			}
			same_rows(`the Additional CSS after the ${context} import`, "SELECT post_title, post_name, post_status, post_content FROM wp_posts WHERE post_type = 'custom_css'");
		}
		same_posts('the options imports', Math.max(before.get(REF)!.posts, before.get(OURS)!.posts));
		await compare(browser, 'divi-portability-options-home', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/`); await page.waitForLoadState('load'); }
			await page.evaluate('document.fonts.ready');
		}, { mask });
		// The exports: each options context.
		for (const context of ['et_pb_roles', 'epanel', 'epanel_temp', 'et_divi_mods']) {
			const answers = new Map<string, string>();
			for (const base of SITES) {
				const { answers: a, file } = await export_context(sessions.get(base)!, context);
				answers.set(base, `${a.join('\n')}\n${file}`);
			}
			same(`the ${context} export`, answers);
		}
	} finally {
		for (const base of SITES) if (original.has(base)) await import_context(sessions.get(base)!, 'et_divi_mods', original.get(base)!);
		for (const base of SITES) {
			put_back(base, before.get(base)!);
			for (const row of css.get(base)!) sql(base, `UPDATE wp_posts SET post_content = '${row.post_content.replace(/'/g, "''")}' WHERE ID = ${row.ID}`);
			if (!css.get(base)!.length) sql(base, "DELETE FROM wp_posts WHERE post_type = 'custom_css'");
			if (base === REF) wpcli('cache', 'flush');
		}
	}
});

test('Divi portability: layouts and the Divi Library', async ({ browser }) => {
	const before = new Map(SITES.map(base => [base, snapshot(base)]));
	const contact = new Map(SITES.map(base => [base, rows(base, "SELECT ID, post_content FROM wp_posts WHERE post_type = 'page' AND post_name = 'contact'")[0]]));
	try {
		const sessions = new Map<string, Session>();
		for (const base of SITES) sessions.set(base, await session(base));
		copy_options(['et_divi', 'theme_mods_Divi']);
		align_ids();
		const after = Math.max(before.get(REF)!.posts, before.get(OURS)!.posts);

		// A builder layout imported into the Contact page (replace), as the backend builder's dialog does.
		const answers = new Map<string, string>();
		for (const base of SITES) answers.set(base, (await import_context(sessions.get(base)!, 'et_builder', LAYOUT_FIXTURE, { post: contact.get(base)!.ID, replace: '1' })).join('\n'));
		same('the et_builder import', answers);
		same_rows('the page the layout went into', "SELECT post_content FROM wp_posts WHERE post_type = 'page' AND post_name = 'contact'");
		same('et_divi after the et_builder import', new Map(SITES.map(base => [base, JSON.stringify(get_options(base, ['et_divi']))])));
		await compare(browser, 'divi-portability-layout-page', async (page, base) => {
			for (let i = 0; i < 2; i++) { await page.goto(`${base}/contact/`); await page.waitForLoadState('load'); }
			await page.evaluate('document.fonts.ready');
		}, { mask });
		// A layout exported from the content the builder posts (the page's, with its image).
		const exported = new Map<string, string>();
		for (const base of SITES) {
			const content = rows(base, "SELECT post_content FROM wp_posts WHERE post_type = 'page' AND post_name = 'contact'")[0].post_content;
			const { answers: a, file } = await export_context(sessions.get(base)!, 'et_builder', { content, post: contact.get(base)!.ID });
			exported.set(base, `${a.join('\n')}\n${file}`);
		}
		same('the et_builder export', exported);

		// The Divi Library: the import (two pages of images), its rows; then the export (two pages) and its file.
		const library = new Map<string, string>();
		for (const base of SITES) library.set(base, (await import_context(sessions.get(base)!, 'et_builder_layouts', LIBRARY_FIXTURE)).join('\n'));
		same('the Divi Library import', library);
		same_posts('the imports', after);
		same_rows('the new terms', `SELECT t.term_id, t.name, t.slug, tt.taxonomy, tt.description, tt.parent, tt.count FROM wp_terms t JOIN wp_term_taxonomy tt ON tt.term_id = t.term_id WHERE t.term_id > ${Math.max(before.get(REF)!.terms, before.get(OURS)!.terms)} ORDER BY t.term_id`);
		const library_export = new Map<string, string>();
		for (const base of SITES) {
			const { answers: a, file } = await export_context(sessions.get(base)!, 'et_builder_layouts');
			library_export.set(base, `${a.join('\n')}\n${file}`);
		}
		same('the Divi Library export', library_export);
		// Only the selected layouts.
		const selected = new Map<string, string>();
		for (const base of SITES) {
			const { answers: a, file } = await export_context(sessions.get(base)!, 'et_builder_layouts', { selection: JSON.stringify({ 'cb-select-9101': '9101' }) });
			selected.set(base, `${a.join('\n')}\n${file}`);
		}
		same('the Divi Library export of one layout', selected);
	} finally {
		for (const base of SITES) {
			put_back(base, before.get(base)!);
			const row = contact.get(base)!;
			sql(base, `UPDATE wp_posts SET post_content = '${row.post_content.replace(/'/g, "''")}' WHERE ID = ${row.ID}`);
			if (base === REF) wpcli('cache', 'flush');
		}
	}
});
