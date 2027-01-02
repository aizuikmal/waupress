// BINA's settings sweep: every setting of every builder module, set to values other than its default, rendered on the
// reference and on ours, the HTML and the builder's CSS compared.
//   [BINA_VERSION=4.10] npx tsx tools/bina-sweep.ts [--module=<regex>] [--field=<regex>] [--group=12] [--variants] [--keep]
// For each module (module-fields.json, `npm run upstream bina-fields`) and each of its settings, a few sample values (each
// select option, a bigger number, colours, text, an image); --variants adds the tablet / phone / hover / sticky values.
//   1. One page on ours with every sample: ours lists the settings it does not render yet (X-Wau-Not-Ported: list, src/index.ts)
//      instead of stopping, so one request sorts them.
//   2. The settings ours renders, a group per page, made on both sites (builder pages: `_et_pb_use_builder` on), viewed twice
//      (Divi writes its caches on the first view), the page and the et-cache CSS it links normalised (tools/htmldiff.ts) and
//      compared; a group that differs is split until each differing setting stands alone.
// Results: tests/out/bina-sweep/<module>.json and a summary line per module (identical / differs / not ported / error).
// Needs both sites up with Divi active (the tool activates it and puts ipsum back after). The pages go again after (--keep: left).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalise } from './htmldiff';
import { exec_file, query } from './local-site';

const ROOT = new URL('..', import.meta.url).pathname;
const REF = process.env.REF_URL ?? 'http://localhost:8081';
const OURS = process.env.OURS_URL ?? 'http://localhost:8084';
const arg = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => process.argv.includes(`--${name}`);
const MODULE_RE = new RegExp(arg('module') ?? '');
const FIELD_RE = new RegExp(arg('field') ?? '');
const GROUP = Number(arg('group') ?? 12);
const OUT = join(ROOT, 'tests/out/bina-sweep');

type Field = { type: string; default?: unknown; default_on_front?: unknown; options?: string[]; mobile_options?: boolean; hover?: unknown; sticky?: boolean; default_unit?: string; allowed_units?: string[] };
type Module = { type: string; fields: Record<string, Field> };
const MODULES = (JSON.parse(readFileSync(join(ROOT, 'src/wp-content/themes/Divi/includes/builder/module-fields.json'), 'utf8')) as { modules: Record<string, Module> }).modules;

// ---- The pages each module is tried on ----

// BINA_VERSION: the builder version the pages say they were saved by (an older one tries the settings migrations).
const V = `_builder_version="${process.env.BINA_VERSION ?? '4.27.6'}" _module_preset="default"`;
const LOGO = '/wp-content/themes/Divi/images/logo.png';
const wrap = (m: string) => `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}]${m}[/et_pb_column][/et_pb_row][/et_pb_section]`;
const wrap_fullwidth = (m: string) => `[et_pb_section fb_built="1" fullwidth="on" ${V}]${m}[/et_pb_section]`;
const TEXT = '<h2>Heading two</h2><h3>Heading three</h3><p>A paragraph with a <a href="https://example.com/">link</a>.</p><ul><li>One</li><li>Two</li></ul><ol><li>First</li></ol><blockquote><p>Quoted.</p></blockquote>';
// slug -> one instance of the module, {A} where the setting goes (a child module inside its parent).
const BASE: Record<string, string> = {
	et_pb_section: `[et_pb_section fb_built="1" {A} ${V}][et_pb_row ${V}][et_pb_column type="4_4" ${V}][et_pb_text ${V}]${TEXT}[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`,
	et_pb_row: `[et_pb_section fb_built="1" ${V}][et_pb_row {A} ${V}][et_pb_column type="1_2" ${V}][et_pb_text ${V}]<p>Left.</p>[/et_pb_text][/et_pb_column][et_pb_column type="1_2" ${V}][et_pb_text ${V}]<p>Right.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`,
	et_pb_row_inner: `[et_pb_section fb_built="1" specialty="on" ${V}][et_pb_column type="1_2" specialty_columns="2" ${V}][et_pb_row_inner {A} ${V}][et_pb_column_inner type="1_2" saved_specialty_column_type="1_2" ${V}][et_pb_text ${V}]<p>Left.</p>[/et_pb_text][/et_pb_column_inner][et_pb_column_inner type="1_2" saved_specialty_column_type="1_2" ${V}][et_pb_text ${V}]<p>Right.</p>[/et_pb_text][/et_pb_column_inner][/et_pb_row_inner][/et_pb_column][et_pb_column type="1_2" ${V}][et_pb_text ${V}]<p>Side.</p>[/et_pb_text][/et_pb_column][/et_pb_section]`,
	et_pb_column: `[et_pb_section fb_built="1" ${V}][et_pb_row ${V}][et_pb_column type="1_2" {A} ${V}][et_pb_text ${V}]<p>Left.</p>[/et_pb_text][/et_pb_column][et_pb_column type="1_2" ${V}][et_pb_text ${V}]<p>Right.</p>[/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]`,
	et_pb_text: wrap(`[et_pb_text {A} ${V}]${TEXT}[/et_pb_text]`),
	et_pb_image: wrap(`[et_pb_image src="${LOGO}" alt="Logo" {A} ${V}][/et_pb_image]`),
	et_pb_button: wrap(`[et_pb_button button_url="https://example.com/" button_text="Read more" {A} ${V}][/et_pb_button]`),
	et_pb_blurb: wrap(`[et_pb_blurb title="A blurb" use_icon="on" font_icon="&#xe00a;||divi||400" {A} ${V}]<p>Its words.</p>[/et_pb_blurb]`),
	et_pb_divider: wrap(`[et_pb_divider {A} ${V}][/et_pb_divider]`),
	et_pb_code: wrap(`[et_pb_code {A} ${V}]<p>Some code output.</p>[/et_pb_code]`),
	et_pb_cta: wrap(`[et_pb_cta title="A call" button_url="https://example.com/" button_text="Go" {A} ${V}]<p>To action.</p>[/et_pb_cta]`),
	et_pb_toggle: wrap(`[et_pb_toggle title="A question" {A} ${V}]<p>An answer.</p>[/et_pb_toggle]`),
	et_pb_accordion: wrap(`[et_pb_accordion {A} ${V}][et_pb_accordion_item title="One" open="on" ${V}]<p>One.</p>[/et_pb_accordion_item][et_pb_accordion_item title="Two" ${V}]<p>Two.</p>[/et_pb_accordion_item][/et_pb_accordion]`),
	et_pb_accordion_item: wrap(`[et_pb_accordion ${V}][et_pb_accordion_item title="One" open="on" {A} ${V}]<p>One.</p>[/et_pb_accordion_item][et_pb_accordion_item title="Two" ${V}]<p>Two.</p>[/et_pb_accordion_item][/et_pb_accordion]`),
	et_pb_tabs: wrap(`[et_pb_tabs {A} ${V}][et_pb_tab title="One" ${V}]<p>One.</p>[/et_pb_tab][et_pb_tab title="Two" ${V}]<p>Two.</p>[/et_pb_tab][/et_pb_tabs]`),
	et_pb_tab: wrap(`[et_pb_tabs ${V}][et_pb_tab title="One" {A} ${V}]<p>One.</p>[/et_pb_tab][et_pb_tab title="Two" ${V}]<p>Two.</p>[/et_pb_tab][/et_pb_tabs]`),
	et_pb_testimonial: wrap(`[et_pb_testimonial author="Jane Doe" job_title="Editor" company_name="Example" url="https://example.com/" portrait_url="${LOGO}" {A} ${V}]<p>Kind words.</p>[/et_pb_testimonial]`),
	et_pb_social_media_follow: wrap(`[et_pb_social_media_follow {A} ${V}][et_pb_social_media_follow_network social_network="facebook" url="https://www.facebook.com/" background_color="#3b5998" ${V}]facebook[/et_pb_social_media_follow_network][/et_pb_social_media_follow]`),
	et_pb_social_media_follow_network: wrap(`[et_pb_social_media_follow ${V}][et_pb_social_media_follow_network social_network="facebook" url="https://www.facebook.com/" background_color="#3b5998" {A} ${V}]facebook[/et_pb_social_media_follow_network][/et_pb_social_media_follow]`),
	et_pb_fullwidth_header: wrap_fullwidth(`[et_pb_fullwidth_header title="Welcome" subhead="A subhead" button_one_text="Start" button_one_url="https://example.com/" {A} ${V}]<p>Words.</p>[/et_pb_fullwidth_header]`),
	et_pb_slider: wrap(`[et_pb_slider {A} ${V}][et_pb_slide heading="First" button_text="More" button_link="https://example.com/" ${V}]<p>One.</p>[/et_pb_slide][et_pb_slide heading="Second" ${V}]<p>Two.</p>[/et_pb_slide][/et_pb_slider]`),
	et_pb_fullwidth_slider: wrap_fullwidth(`[et_pb_fullwidth_slider {A} ${V}][et_pb_slide heading="First" button_text="More" button_link="https://example.com/" ${V}]<p>One.</p>[/et_pb_slide][et_pb_slide heading="Second" ${V}]<p>Two.</p>[/et_pb_slide][/et_pb_fullwidth_slider]`),
	et_pb_slide: wrap(`[et_pb_slider ${V}][et_pb_slide heading="First" button_text="More" button_link="https://example.com/" {A} ${V}]<p>One.</p>[/et_pb_slide][/et_pb_slider]`),
	et_pb_contact_form: wrap(`[et_pb_contact_form title="Write" captcha="off" _unique_id="2c0a6f1e-6f1c-4b8e-9a51-0d3c2f1b7e10" {A} ${V}][et_pb_contact_field field_id="Name" field_title="Name" ${V}][/et_pb_contact_field][/et_pb_contact_form]`),
	et_pb_contact_field: wrap(`[et_pb_contact_form captcha="off" _unique_id="2c0a6f1e-6f1c-4b8e-9a51-0d3c2f1b7e11" ${V}][et_pb_contact_field field_id="Name" field_title="Name" {A} ${V}][/et_pb_contact_field][/et_pb_contact_form]`),
	et_pb_menu: wrap(`[et_pb_menu {M}{A} ${V}][/et_pb_menu]`),
	et_pb_number_counter: wrap(`[et_pb_number_counter title="Sites" number="75" {A} ${V}][/et_pb_number_counter]`),
	et_pb_circle_counter: wrap(`[et_pb_circle_counter title="Coverage" number="80" {A} ${V}][/et_pb_circle_counter]`),
	et_pb_counters: wrap(`[et_pb_counters {A} ${V}][et_pb_counter percent="80" ${V}]Design[/et_pb_counter][/et_pb_counters]`),
	et_pb_counter: wrap(`[et_pb_counters ${V}][et_pb_counter percent="80" {A} ${V}]Design[/et_pb_counter][/et_pb_counters]`),
	et_pb_countdown_timer: wrap(`[et_pb_countdown_timer title="Ended" date_time="2020-01-01 00:00" {A} ${V}][/et_pb_countdown_timer]`),
	et_pb_heading: wrap(`[et_pb_heading title="A heading" {A} ${V}][/et_pb_heading]`),
	et_pb_icon: wrap(`[et_pb_icon font_icon="&#xe00a;||divi||400" {A} ${V}][/et_pb_icon]`),
	et_pb_search: wrap(`[et_pb_search {A} ${V}][/et_pb_search]`),
	et_pb_sidebar: wrap(`[et_pb_sidebar {A} ${V}][/et_pb_sidebar]`),
	et_pb_team_member: wrap(`[et_pb_team_member name="Jane Doe" position="Editor" image_url="${LOGO}" facebook_url="https://www.facebook.com/" {A} ${V}]<p>About Jane.</p>[/et_pb_team_member]`),
	et_pb_pricing_tables: wrap(`[et_pb_pricing_tables {A} ${V}][et_pb_pricing_table title="Basic" sum="10" button_url="https://example.com/" button_text="Buy" ${V}]+ One\n- Two[/et_pb_pricing_table][/et_pb_pricing_tables]`),
	et_pb_pricing_table: wrap(`[et_pb_pricing_tables ${V}][et_pb_pricing_table title="Basic" sum="10" button_url="https://example.com/" button_text="Buy" {A} ${V}]+ One\n- Two[/et_pb_pricing_table][/et_pb_pricing_tables]`),
	et_pb_blog: wrap(`[et_pb_blog posts_number="2" {A} ${V}][/et_pb_blog]`),
	et_pb_post_title: wrap(`[et_pb_post_title {A} ${V}][/et_pb_post_title]`),
	et_pb_post_nav: wrap(`[et_pb_post_nav {A} ${V}][/et_pb_post_nav]`),
	et_pb_comments: wrap(`[et_pb_comments {A} ${V}][/et_pb_comments]`),
	et_pb_login: wrap(`[et_pb_login title="Log in" {A} ${V}]<p>Members.</p>[/et_pb_login]`),
	et_pb_map: wrap(`[et_pb_map address="Kuala Lumpur" address_lat="3.139" address_lng="101.6869" {A} ${V}][/et_pb_map]`),
	et_pb_portfolio: wrap(`[et_pb_portfolio {A} ${V}][/et_pb_portfolio]`),
	et_pb_filterable_portfolio: wrap(`[et_pb_filterable_portfolio {A} ${V}][/et_pb_filterable_portfolio]`),
	et_pb_audio: wrap(`[et_pb_audio title="A song" artist_name="Someone" {A} ${V}][/et_pb_audio]`),
	et_pb_video: wrap(`[et_pb_video src="https://example.com/video.mp4" {A} ${V}][/et_pb_video]`),
	et_pb_gallery: wrap(`[et_pb_gallery gallery_ids="" {A} ${V}][/et_pb_gallery]`),
	et_pb_post_slider: wrap(`[et_pb_post_slider posts_number="2" {A} ${V}][/et_pb_post_slider]`),
	et_pb_fullwidth_post_slider: wrap_fullwidth(`[et_pb_fullwidth_post_slider posts_number="2" {A} ${V}][/et_pb_fullwidth_post_slider]`),
	et_pb_fullwidth_code: wrap_fullwidth(`[et_pb_fullwidth_code {A} ${V}]<p>Code.</p>[/et_pb_fullwidth_code]`),
	et_pb_fullwidth_image: wrap_fullwidth(`[et_pb_fullwidth_image src="${LOGO}" {A} ${V}][/et_pb_fullwidth_image]`),
	et_pb_fullwidth_menu: wrap_fullwidth(`[et_pb_fullwidth_menu {M}{A} ${V}][/et_pb_fullwidth_menu]`),
	et_pb_fullwidth_map: wrap_fullwidth(`[et_pb_fullwidth_map address="Kuala Lumpur" address_lat="3.139" address_lng="101.6869" {A} ${V}][/et_pb_fullwidth_map]`),
	et_pb_fullwidth_post_title: wrap_fullwidth(`[et_pb_fullwidth_post_title {A} ${V}][/et_pb_fullwidth_post_title]`),
	et_pb_fullwidth_portfolio: wrap_fullwidth(`[et_pb_fullwidth_portfolio {A} ${V}][/et_pb_fullwidth_portfolio]`),
	et_pb_fullwidth_post_content: wrap_fullwidth(`[et_pb_fullwidth_post_content {A} ${V}][/et_pb_fullwidth_post_content]`),
	et_pb_post_content: wrap(`[et_pb_post_content {A} ${V}][/et_pb_post_content]`),
	et_pb_signup: wrap(`[et_pb_signup title="Subscribe" mailchimp_list="Main|abc123" {A} ${V}][/et_pb_signup]`),
	et_pb_signup_custom_field: wrap(`[et_pb_signup title="Subscribe" mailchimp_list="Main|abc123" use_custom_fields="on" ${V}][et_pb_signup_custom_field field_id="Phone" field_title="Phone" {A} ${V}][/et_pb_signup_custom_field][/et_pb_signup]`),
	et_pb_video_slider: wrap(`[et_pb_video_slider {A} ${V}][et_pb_video_slider_item src="https://example.com/video.mp4" image_src="${LOGO}" ${V}][/et_pb_video_slider_item][et_pb_video_slider_item src="https://example.com/video2.mp4" ${V}][/et_pb_video_slider_item][/et_pb_video_slider]`),
	et_pb_video_slider_item: wrap(`[et_pb_video_slider ${V}][et_pb_video_slider_item src="https://example.com/video.mp4" {A} ${V}][/et_pb_video_slider_item][/et_pb_video_slider]`),
};

// The data a module needs on both sites, made before it is swept and removed after: `tokens` replace their {NAME} in its pages
// (each site's own ids), `ids` are what view() numbers in the pages (the ids each site gave them, in the same order).
type Setup = { tokens: Record<string, Record<string, string>>; ids: Record<string, number[]>; remove(): Promise<void> };
const SETUPS: Record<string, (sessions: Record<string, Session>) => Promise<Setup>> = {};
// The Menu modules: a menu with a page (with a sub-menu item under it) and a custom link, made over REST on both sites, as
// tests/rest-menus.spec.ts makes one. Its id goes in every case ({M}: menu_id), but in the cases of the menu_id setting itself.
async function rest(base: string, s: Session, method: string, path: string, data?: unknown): Promise<{ id: number }> {
	const res = await fetch_retry(`${base}/wp-json${path}`, { method, headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: data === undefined ? undefined : JSON.stringify(data) });
	if (!res.ok) throw new Error(`${method} ${base}${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
	return res.json() as Promise<{ id: number }>;
}
const MENU_NAME = 'BINA Sweep Menu';
async function remove_sweep_menus(sessions: Record<string, Session>) {
	for (const base of [REF, OURS]) {
		const s = sessions[base];
		const menus = (await (await fetch_retry(`${base}/wp-json/wp/v2/menus?per_page=100&_fields=id,name`, { headers: { cookie: s.cookie, 'X-WP-Nonce': s.nonce } })).json()) as { id: number; name: string }[];
		for (const m of menus.filter(m => m.name === MENU_NAME)) await rest(base, s, 'DELETE', `/wp/v2/menus/${m.id}?force=true`);
	}
}
async function menu_setup(sessions: Record<string, Session>): Promise<Setup> {
	const tokens: Setup['tokens'] = {}, ids: Setup['ids'] = {}, pages: Record<string, number> = {}, menus: Record<string, number> = {};
	try {
		for (const base of [REF, OURS]) {
			const s = sessions[base];
			pages[base] = (await rest(base, s, 'POST', '/wp/v2/pages', { title: 'Sweep menu page', slug: 'bina-sweep-menu-page', content: '<p>A page in the menu.</p>', status: 'publish', date_gmt: '2026-12-01T10:00:00' })).id;
			menus[base] = (await rest(base, s, 'POST', '/wp/v2/menus', { name: MENU_NAME })).id;
			const page_item = (await rest(base, s, 'POST', '/wp/v2/menu-items', { menus: menus[base], type: 'post_type', object: 'page', object_id: pages[base], status: 'publish', menu_order: 1 })).id;
			const link_item = (await rest(base, s, 'POST', '/wp/v2/menu-items', { menus: menus[base], title: 'Sweep link', url: 'https://example.com/sweep-link', status: 'publish', menu_order: 2 })).id;
			const sub_item = (await rest(base, s, 'POST', '/wp/v2/menu-items', { menus: menus[base], title: 'Sweep sub link', url: 'https://example.com/sweep-sub-link', parent: page_item, status: 'publish', menu_order: 3 })).id;
			tokens[base] = { M: `menu_id="${menus[base]}" ` };
			ids[base] = [pages[base], page_item, link_item, sub_item];
		}
	} catch (e) {
		await remove();
		throw e;
	}
	async function remove() {
		for (const base of [REF, OURS]) {
			if (menus[base]) await rest(base, sessions[base], 'DELETE', `/wp/v2/menus/${menus[base]}?force=true`);
			if (pages[base]) await rest(base, sessions[base], 'DELETE', `/wp/v2/pages/${pages[base]}?force=true`);
		}
	}
	return { tokens, ids, remove };
}
SETUPS.et_pb_menu = SETUPS.et_pb_fullwidth_menu = menu_setup;
let setup: Setup | null = null;

// ---- Sample values ----

// Settings the sweep leaves alone: the content itself, the admin label, and what needs other data to mean anything.
const SKIP_TYPES = new Set(['tiny_mce', 'codemirror', 'textarea_html', 'skip', 'computed', 'hidden', 'display_conditions', 'composite', 'date_picker', 'categories', 'select_with_option_groups', 'warning', 'sortable_list', 'conditional_logic', 'options_list']);
const SKIP_FIELDS = new Set(['content', 'raw_content', 'admin_label', '__video_background']);
const num = (v: unknown) => (typeof v === 'string' ? /^(-?[\d.]+)([a-z%]*)$/.exec(v) : null);
function samples(name: string, f: Field): string[] {
	const def = typeof f.default === 'string' ? f.default : typeof f.default_on_front === 'string' ? f.default_on_front : '';
	const others = (f.options ?? []).filter(o => o !== def && o !== '');
	switch (f.type) {
		case 'select': case 'select_animation': case 'multiple_buttons': case 'text_align': case 'align': case 'select_box_shadow': case 'yes_no_button':
		case 'select-pattern': case 'select-mask': case 'select_divider': case 'presets_shadow': case 'presets': case 'divider': case 'select_icon_style':
			return others.length <= 3 ? others : [others[0], others[Math.floor(others.length / 2)], others[others.length - 1]];
		case 'range': {
			const m = num(def);
			if (m) return [`${Number(m[1]) ? Math.round(Number(m[1]) * 2 * 100) / 100 : 10}${m[2] || f.default_unit || ''}`];
			return [`${name.includes('opacity') ? '50%' : name.includes('duration') || name.includes('delay') ? '500ms' : `23${f.default_unit ?? 'px'}`}`];
		}
		case 'color': case 'color-alpha': return ['#e02b20', 'rgba(11,31,58,0.5)'];
		case 'text': case 'textarea': return [name === 'module_id' ? 'sweep-id' : name === 'module_class' ? 'sweep-class' : name.endsWith('_url') ? 'https://example.com/sweep' : 'Sweep text'];
		case 'upload': return [LOGO];
		case 'custom_margin': case 'custom_padding': return ['10px|20px|30px|40px|false|false'];
		case 'font': return ['|700|on||||||', 'Georgia||||||||'];
		case 'border-radius': return ['on|10px|10px|10px|10px'];
		case 'gradient-stops': return ['#2b87da 0%|#29c4a9 100%'];
		case 'position': return ['center'];
		case 'multiple_checkboxes': return ['on|off|off'];
		case 'select_icon': return ['&#xe03c;||divi||400', '&#xf0f4;||fa||900']; // (a Divi icon, a Font Awesome one: its stylesheet too)
		case 'motion': return ['10|30|70|90|2||-2']; // (an empty part takes the default's; the effect is switched on in cases_of)
		default: return [];
	}
}

// Settings whose output is random on both sites: the attributes that make it the same every time, added to each of their cases.
// The Gallery's random order is ORDER BY RAND() (RANDOM() on ours), so its sample has one image (the first image both sites have),
// whose order is the same every time: the random query itself is still made and its output compared.
const PINNED: Record<string, Record<string, () => string>> = {
	et_pb_gallery: { gallery_orderby: () => ` gallery_ids="${one_image()}"` },
};
let first_image: number | undefined;
function one_image(): number {
	if (first_image !== undefined) return first_image;
	const ref = JSON.parse(wpcli(['post', 'list', '--post_type=attachment', '--post_status=inherit', '--post_mime_type=image', '--orderby=ID', '--order=ASC', '--posts_per_page=-1', '--field=ID', '--format=json']) || '[]') as number[];
	const ours = new Set(query("SELECT ID FROM wp_posts WHERE post_type = 'attachment' AND post_status = 'inherit' AND post_mime_type LIKE 'image/%'").map(r => Number(r.ID)));
	first_image = ref.map(Number).find(id => ours.has(id));
	if (first_image === undefined) throw new Error('The sweep needs an image both sites have (the same ID), for the Gallery\'s random order.');
	return first_image;
}

type Case = { field: string; attrs: string; parent?: string }; // (parent: the attributes of a child module's parent)
function cases_of(slug: string): { cases: Case[]; skipped: string[] } {
	const cases: Case[] = [], skipped: string[] = [];
	for (const [name, f] of Object.entries(MODULES[slug].fields)) {
		if (SKIP_FIELDS.has(name) || SKIP_TYPES.has(f.type) || !FIELD_RE.test(name)) continue;
		const values = samples(name, f);
		if (!values.length) { skipped.push(`${name} (${f.type})`); continue; }
		// A scroll effect's value prints only with the effect on.
		const on = (f.type === 'motion' ? ` ${name}_enable="on"` : name === 'enable_grid_motion' ? ' scroll_fade_enable="on"' : '') // (grid motion: with an effect for the children)
			+ (PINNED[slug]?.[name]?.() ?? '');
		for (const v of values) cases.push({ field: name, attrs: `${name}="${v}"${on}` });
		// A global color (Divi's own primary color, from the Customizer: no saved colors needed), with the info the builder saves.
		const gc = (v: string) => `${name}="${v}" global_colors_info="{%22gcid-primary-color%22:%91%22${name}%22%93}"`;
		if (f.type === 'color' || f.type === 'color-alpha') cases.push({ field: name, attrs: gc('gcid-primary-color') });
		if (f.type === 'gradient-stops') cases.push({ field: name, attrs: gc('gcid-primary-color 0%|#29c4a9 100%') });
		if (flag('variants')) {
			const [a, b = a] = values;
			if (f.mobile_options) cases.push({ field: `${name}_tablet`, attrs: `${name}="${a}" ${name}_tablet="${b}" ${name}_phone="${a}" ${name}_last_edited="on|phone"${on}` });
			if (f.hover === 'tabs') cases.push({ field: `${name}__hover`, attrs: `${name}="${a}" ${name}__hover="${b}" ${name}__hover_enabled="on|hover"` });
			// (a child module has no sticky_position of its own: it is in a sticky parent)
			const own = 'sticky_position' in MODULES[slug].fields;
			if (f.sticky) cases.push({ field: `${name}__sticky`, attrs: `${own ? 'sticky_position="top" ' : ''}${name}="${a}" ${name}__sticky="${b}" ${name}__sticky_enabled="on|sticky"`, ...(own ? {} : { parent: 'sticky_position="top"' }) });
		}
	}
	return { cases, skipped };
}

// ---- The sites ----

async function fetch_retry(url: string, init?: RequestInit): Promise<Response> {
	try { return await fetch(url, init); } catch { await new Promise(r => setTimeout(r, 2000)); return fetch(url, init); }
}
type Session = { cookie: string; nonce: string };
async function session(base: string): Promise<Session> {
	const login = () => fetch_retry(`${base}/wp-login.php`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ log: 'admin', pwd: 'admin', testcookie: '1' }), headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	let res = await login();
	if (res.headers.get('location')?.includes('et_onboarding')) res = await login();
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	await fetch_retry(`${base}/wp-admin/themes.php?activated=true`, { headers: { cookie } });
	return { cookie, nonce: await (await fetch_retry(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
}
// wp-cli on the reference; `input` goes to its stdin (a round of pages is too long for an argument).
const wpcli = (args: string[], input = '') => execFileSync('docker', ['compose', '-f', join(ROOT, 'reference/compose.yml'), 'run', '--rm', '-T', 'cli', 'wp', ...args],
	{ encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).trim();

let page_count = 0;
// Builder pages, made on a site: the reference in one wp-cli run, ours over REST with their meta in one statement. The same
// slug on both sites (`slug`: the pages already made on the other one), since the slug shows (the title, Divi's page menus).
async function make_pages(base: string, s: Session, contents: string[], slugs?: string[]): Promise<{ id: number; slug: string }[]> {
	const pages = contents.map((content, i) => ({ slug: slugs?.[i] ?? `bina-sweep-${++page_count}`, content: content.replace(/\{([A-Z]+)\}/g, (all, name) => setup?.tokens[base]?.[name] ?? '') }));
	if (base === REF) {
		const ids = JSON.parse(wpcli(['--user=admin', 'eval', `$out = []; foreach (json_decode(file_get_contents('php://stdin'), true) as $p) { $id = wp_insert_post(['post_type' => 'page', 'post_status' => 'publish', 'post_title' => $p['slug'], 'post_name' => $p['slug'], 'post_content' => $p['content'], 'post_date_gmt' => '2026-12-01 10:00:00', 'post_date' => '2026-12-01 10:00:00'], true); $GLOBALS['wpdb']->update($GLOBALS['wpdb']->posts, ['post_modified' => '2026-12-01 10:00:00', 'post_modified_gmt' => '2026-12-01 10:00:00'], ['ID' => $id]); clean_post_cache($id); update_post_meta($id, '_et_pb_use_builder', 'on'); $out[] = $id; } echo json_encode($out);`], JSON.stringify(pages))) as number[];
		return pages.map((p, i) => ({ id: ids[i], slug: p.slug }));
	}
	// Ours: the rows wp_insert_post() writes for a page, straight into the database (over REST the page would be rendered for the
	// answer, and a setting that is not ported yet would stop it there).
	const made: { id: number; slug: string }[] = [];
	const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
	const date = q('2026-12-01 10:00:00');
	// (as a file: a page's content is longer than a statement the local D1 takes on the command line)
	const file = join(OUT, `pages-${process.pid}.sql`);
	writeFileSync(file, pages.map(p => `INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_password, post_name, to_ping, pinged,
		post_modified, post_modified_gmt, post_content_filtered, post_parent, guid, menu_order, post_type, post_mime_type, comment_count)
		VALUES (1, ${date}, ${date}, ${q(p.content)}, ${q(p.slug)}, '', 'publish', 'closed', 'closed', '', ${q(p.slug)}, '', '', ${date}, ${date}, '', 0, '', 0, 'page', '', 0);`).join('\n'));
	exec_file(file);
	for (const p of pages) {
		const id = Number(query(`SELECT ID FROM wp_posts WHERE post_name = ${q(p.slug)} AND post_type = 'page' ORDER BY ID DESC LIMIT 1`)[0].ID);
		made.push({ id, slug: p.slug });
	}
	query(`UPDATE wp_posts SET guid = '${OURS}/?page_id=' || ID WHERE ID IN (${made.map(p => p.id).join(',')})`);
	query(`INSERT INTO wp_postmeta (post_id, meta_key, meta_value) VALUES ${made.map(p => `(${p.id}, '_et_pb_use_builder', 'on')`).join(', ')}`);
	return made;
}
async function remove_pages(base: string, ids: number[], always = false) {
	if (!ids.length || (flag('keep') && !always)) return;
	if (base === REF) { wpcli(['eval', `foreach ([${ids.join(',')}] as $id) wp_delete_post($id, true);`]); return; }
	const list = ids.join(',');
	for (const t of ['wp_postmeta WHERE post_id', 'wp_posts WHERE ID']) query(`DELETE FROM ${t} IN (${list})`);
}

// The page as compared: the second view, with the et-cache stylesheets it links appended, normalised as tools/htmldiff.ts does.
// `others`: the round's other pages ("ref:ours" ids), shown as #R<n> (a Blog module of pages lists them, with each site's ids).
async function view(base: string, slug: string, ids: string, headers: Record<string, string> = {}, others: string[] = []): Promise<{ status: number; text: string }> {
	await fetch_retry(`${base}/${slug}/`, { headers });
	const res = await fetch_retry(`${base}/${slug}/`, { headers });
	let text = await res.text();
	for (const [, href] of text.matchAll(/<link [^>]*href=['"]([^'"]*\/et-cache\/[^'"]+\.css)[^'"]*['"]/g)) {
		const css = await (await fetch_retry(href.startsWith('http') ? href : `${base}${href}`)).text();
		text += `\n<!-- ${href.replace(/\?.*$/, '')} -->\n${css.replace(/\}/g, '}\n')}`;
	}
	// The page's id as #1 where it stands as the page's id (its body classes, links, REST and shortlinks, its et-cache folder and
	// files), not any number that happens to be the same (a colour, a width).
	const side = base === REF ? 0 : 1;
	const id_re = (id: string) => new RegExp(`(page-id-|postid-|post-|[?&;]p=|page_id=|pages/|et-cache/|et-cache\\\\/|et-divi-dynamic-|et-core-unified-(?:deferred-|cpt-|vb-)?|-tb-\\d+-|"(?:id|ID|postId|post_id|page_id)":"?)${id}(?![0-9])`, 'g');
	let numbered = normalise(`${res.status}\n${text}`, base, []).replace(id_re(ids.split(':')[side]), '$1#1');
	for (const [n, other] of others.entries()) if (other !== ids) numbered = numbered.replace(id_re(other.split(':')[side]), `$1#R${n}`);
	// (the round's other sweep pages show in Divi's page menu, with each site's own ids; the Login form's field ids are uniqid()s)
	// (the ids of the module's own data, numbered: its menu items and the page in its menu)
	let text_ids = numbered;
	(setup?.ids[base] ?? []).forEach((made_id, k) => { text_ids = text_ids.replace(new RegExp(`(menu-item-|et_pb_menu_page_id-|page-item-|page_id=|page-id-|postid-)${made_id}(?![0-9])`, 'g'), `$1#M${k + 1}`); });
	return { status: res.status, text: text_ids.replace(/page-item-\d+/g, 'page-item-N').replace(/\b(user_(?:login|pass)_)[0-9a-f]{13}\b/g, '$1UNIQID') };
}
// The lines only one side has; a long line's pair shown around where they part.
function diff(a: string, b: string): string[] {
	const x = a.split('\n'), y = b.split('\n');
	const xs = new Set(x), ys = new Set(y);
	const removed = x.filter(l => !ys.has(l)), added = y.filter(l => !xs.has(l));
	const out: string[] = [];
	for (let i = 0; i < Math.max(removed.length, added.length); i++) {
		const r = removed[i], o = added[i];
		if (r !== undefined && o !== undefined && (r.length > 200 || o.length > 200)) {
			let k = 0;
			while (k < r.length && r[k] === o[k]) k++;
			const from = Math.max(0, k - 80);
			out.push(`~ …${r.slice(from, k)}[ref: ${r.slice(k, k + 120)}] [ours: ${o.slice(k, k + 120)}]`);
			continue;
		}
		if (r !== undefined) out.push(`- ${r}`);
		if (o !== undefined) out.push(`+ ${o}`);
	}
	return out;
}

// ---- The sweep ----

type Result = { field: string; attrs: string; status: 'identical' | 'differs' | 'not_ported' | 'error'; detail?: string[] };
async function sweep_module(slug: string, sessions: Record<string, Session>): Promise<{ results: Result[]; skipped: string[] }> {
	const { cases, skipped } = cases_of(slug);
	const results: Result[] = [];
	// (a child module's parent: the first module of its page that is not a section, row or column)
	const instance = (c: Case) => {
		const m = BASE[slug].replace('{M}', /^menu_id="/.test(c.attrs) ? '' : '{M}').replace('{A}', c.attrs);
		return c.parent ? m.replace(/\[(et_pb_(?!section|row|column)\w+) /, `[$1 ${c.parent} `) : m;
	};
	const content = (cs: Case[]) => cs.map(instance).join('');
	// 1. What ours does not render yet: a page with every case, ours listing instead of stopping; a page that still stops (a
	// throw past the settings check) is split in halves until the case that stops it stands alone.
	const sort = async (group: Case[]): Promise<void> => {
		const [page] = await make_pages(OURS, sessions[OURS], [content(group)]);
		const res = await fetch_retry(`${OURS}/${page.slug}/`, { headers: { 'x-wau-not-ported': 'list' } });
		const text = await res.text();
		await remove_pages(OURS, [page.id]);
		const error = /^wau-error: ([\s\S]*)$/.exec(text)?.[1];
		if (res.status === 500 && error !== undefined) {
			if (group.length === 1) { results.push({ ...group[0], status: 'error', detail: [error] }); return; }
			const half = Math.ceil(group.length / 2);
			await sort(group.slice(0, half)); await sort(group.slice(half));
			return;
		}
		const listed = JSON.parse(/<!-- wau-not-ported (.*) -->\s*$/.exec(text)?.[1] ?? '[]') as string[];
		const refused = new Set(listed.map(l => /\] (\S+?)="/.exec(l)?.[1] ?? ''));
		for (const c of group) {
			const names = [...c.attrs.matchAll(/(\S+?)="/g)].map(m => m[1]);
			if (names.some(n => refused.has(n))) results.push({ ...c, status: 'not_ported', detail: listed.filter(l => names.some(n => l.includes(`] ${n}="`))).slice(0, 2) });
		}
	};
	// (60 cases a page: a page is one statement, and the local D1 takes about 100 KB in one)
	for (let i = 0; i < cases.length; i += 60) await sort(cases.slice(i, i + 60));
	const rendered = cases.filter(c => !results.some(r => r.attrs === c.attrs));
	// 2. The cases ours renders, compared with the reference a group per page, all of a round's pages made at once on each site; the
	// groups that differ are split in halves for the next round, until each differing case stands alone.
	let round: Case[][] = [];
	for (let i = 0; i < rendered.length; i += GROUP) round.push(rendered.slice(i, i + GROUP));
	while (round.length) {
		const refs = await make_pages(REF, sessions[REF], round.map(content));
		const ours = await make_pages(OURS, sessions[OURS], round.map(content), refs.map(p => p.slug));
		const next: Case[][] = [];
		for (const [i, group] of round.entries()) {
			const ids = `${refs[i].id}:${ours[i].id}`;
			const others = refs.map((p, j) => `${p.id}:${ours[j].id}`);
			const [a, b] = await Promise.all([view(REF, refs[i].slug, ids, {}, others), view(OURS, ours[i].slug, ids, {}, others)]);
			const d = diff(a.text, b.text);
			if (!d.length) for (const c of group) results.push({ ...c, status: 'identical' });
			else if (group.length === 1) results.push({ ...group[0], status: 'differs', detail: d.slice(0, 12) });
			else { const half = Math.ceil(group.length / 2); next.push(group.slice(0, half), group.slice(half)); }
		}
		await remove_pages(REF, refs.map(p => p.id)); await remove_pages(OURS, ours.map(p => p.id));
		round = next;
	}
	return { results, skipped };
}

const modules = Object.keys(BASE).filter(slug => MODULE_RE.test(slug) && MODULES[slug]);
execFileSync('npx', ['tsx', join(ROOT, 'tools/activate-theme.ts'), 'Divi'], { stdio: 'inherit' });
mkdirSync(OUT, { recursive: true });
const sessions = { [REF]: await session(REF), [OURS]: await session(OURS) };
// The sweep's own pages an earlier run left (stopped part-way, or --keep): removed first, as they would show in the page menus.
const left_ref = wpcli(['post', 'list', '--post_type=page', '--post_status=any', '--s=bina-sweep-', '--fields=ID,post_name', '--format=json']);
await remove_pages(REF, (JSON.parse(left_ref || '[]') as { ID: number; post_name: string }[]).filter(p => p.post_name.startsWith('bina-sweep-')).map(p => p.ID), true);
await remove_sweep_menus(sessions);
await remove_pages(OURS, query("SELECT ID FROM wp_posts WHERE post_type = 'page' AND post_name LIKE 'bina-sweep-%'").map(r => Number(r.ID)), true);
const totals = { identical: 0, differs: 0, not_ported: 0, error: 0 };
try {
	for (const slug of modules) {
		const started = Date.now();
		setup = SETUPS[slug] ? await SETUPS[slug](sessions) : null;
		let swept: Awaited<ReturnType<typeof sweep_module>>;
		try { swept = await sweep_module(slug, sessions); } finally { await setup?.remove(); setup = null; }
		const { results, skipped } = swept;
		const count = (s: Result['status']) => results.filter(r => r.status === s).length;
		for (const s of Object.keys(totals) as Result['status'][]) totals[s] += count(s);
		writeFileSync(join(OUT, `${slug}.json`), JSON.stringify({ slug, results, skipped }, null, 1) + '\n');
		console.log(`${slug.padEnd(36)} identical ${String(count('identical')).padStart(4)}  differs ${String(count('differs')).padStart(4)}  not ported ${String(count('not_ported')).padStart(4)}  error ${String(count('error')).padStart(3)}  no sample ${String(skipped.length).padStart(3)}  ${Math.round((Date.now() - started) / 1000)}s`);
	}
} finally {
	execFileSync('npx', ['tsx', join(ROOT, 'tools/activate-theme.ts'), 'ipsum'], { stdio: 'inherit' });
}
console.log(`total: identical ${totals.identical}, differs ${totals.differs}, not ported ${totals.not_ported}, error ${totals.error} (details in tests/out/bina-sweep/)`);
