// ← wp-content/themes/Divi/includes/builder/core.php: the builder's helpers the theme's pages ask (is this post built
// with the builder, are its styles wrapped for a custom post type).
import { parse_str, serialize, type PhpValue } from '../../../../../php';
import type { WP } from '../../../../../wp-settings';
import type { ThemeAjaxRequest } from '../../../../../wp-admin/admin-ajax';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../wp-includes/formatting';
import { delete_transient, get_option, update_option } from '../../../../../wp-includes/option';
import { wp_verify_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, add_filter } from '../../../../../wp-includes/plugin';
import { add_shortcode_condition } from '../../../../../wp-includes/shortcodes';
import { et_get_option, et_update_option, php_empty } from '../../epanel/custom_functions';
import { add_post_type_support, get_post, get_post_meta, register_post_type } from '../../../../../wp-includes/post';
import { register_taxonomy } from '../../../../../wp-includes/taxonomy';
import { get_editable_roles, get_user_role } from '../../../../../wp-includes/user';
import { et_core_get_saved_google_fonts, et_core_get_websafe_fonts, et_core_parse_google_fonts_json, et_core_use_google_fonts, type EtFont } from '../../core/functions';
import { THEME } from '../../theme';

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_pagebuilder_used 4.27.6
export async function et_pb_is_pagebuilder_used(wp: WP, page_id: number): Promise<boolean> {
	if ((await get_post_meta(wp, page_id, '_et_pb_use_builder')) === 'on') return true;
	const type = page_id ? (await get_post(wp, page_id))?.post_type : undefined;
	return type === 'et_pb_layout' || type === 'layout';
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_default_post_types 4.27.6
const DEFAULT_POST_TYPES = ['post', 'page', 'project', 'et_pb_layout'];

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_should_wrap_styles 4.27.6 (no custom post types are
// registered here: only a post of another type built with the builder)
export async function et_builder_should_wrap_styles(wp: WP): Promise<boolean> {
	const post = wp.globals.post;
	if (!post || !wp.globals.wp_query?.is_singular || DEFAULT_POST_TYPES.includes(post.post_type)) return false;
	return et_pb_is_pagebuilder_used(wp, post.ID);
}

// @ports wp-content/themes/Divi/includes/builder/core.php wp_img_tag_add_auto_sizes 4.27.6 (Divi turns WordPress's
// auto-sizes off: it lazy-loads its own way)
add_filter('wp_img_tag_add_auto_sizes', '__return_false', () => false, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_posttypes 4.27.6 (the project post type and its
// two taxonomies: the labels and flags the admin menu, the toolbar and the Menus screen read)
register_post_type(THEME, {
	name: 'project', public: true, capability_type: 'post', hierarchical: false, has_archive: true, show_ui: true, show_in_nav_menus: true, menu_position: null,
	supports: ['title', 'author', 'editor', 'thumbnail', 'excerpt', 'comments', 'revisions', 'custom-fields'],
	labels: { name: 'Projects', singular_name: 'Project', add_new_item: 'Add New Project', all_items: 'All Projects', search_items: 'Search Projects' },
});
// Divi's other post types, registered with their screens (the Library, the Theme Builder, Code Snippets, Theme Options' library):
// for now their features only, so their posts keep revisions as in PHP (ET_Builder_Post_Type_Layout, ET_Builder_TBItem_Library's
// et_tb_item, ET_Code_Snippet, ET_Theme_Options, et_theme_builder_register_template_post_types' header/body/footer layouts).
for (const [type, ...features] of [
	['et_pb_layout', 'editor', 'excerpt', 'revisions', 'thumbnail', 'title'],
	['et_tb_item', 'editor', 'excerpt', 'revisions', 'thumbnail', 'title'],
	['et_code_snippet', 'editor', 'excerpt', 'revisions', 'thumbnail', 'title'],
	['et_theme_options', 'editor', 'excerpt', 'revisions', 'thumbnail', 'title'],
	['et_header_layout', 'title', 'editor', 'author', 'revisions', 'comments'],
	['et_body_layout', 'title', 'editor', 'author', 'revisions', 'comments'],
	['et_footer_layout', 'title', 'editor', 'author', 'revisions', 'comments'],
]) add_post_type_support(THEME, type, ...features);
register_taxonomy(THEME, {
	name: 'project_category', object_type: ['project'], hierarchical: true, show_ui: true,
	labels: { name: 'Project Categories', singular_name: 'Project Category', search_items: 'Search Categories', all_items: 'All Categories', menu_name: 'Categories' },
});
register_taxonomy(THEME, {
	name: 'project_tag', object_type: ['project'], hierarchical: false, show_ui: true,
	labels: { name: 'Project Tags', singular_name: 'Project Tag', search_items: 'Search Tags', all_items: 'All Tags', menu_name: 'Tags' },
});

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_maybe_enable_inline_styles 4.27.6 (core.php runs it when it
// loads, on Divi's first request with a new core version)
export async function et_builder_maybe_enable_inline_styles(wp: WP) {
	await et_update_option(wp, 'static_css_custom_css_safety_check_done', true);
	// Dynamic import: this file loads early, its static imports must not change which modules load first.
	const { wp_get_custom_css } = await import('../../../../../wp-includes/class-wp-customize-manager');
	if (!(await wp_get_custom_css(wp))) return;
	// This site has Custom CSS that existed prior to v3.0.54 which could contain syntax errors: inline styles for the builder.
	await et_update_option(wp, 'et_pb_css_in_footer', 'on');
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_email_maybe_migrate_accounts 4.27.6 (ET_Builder_Module_Signup::get_lists
// runs it when the modules load with all their data. MailChimp keys and AWeber tokens saved by older versions, which it moves
// into email provider accounts, are not ported yet: they throw)
export async function et_builder_email_maybe_migrate_accounts(wp: WP) {
	const saved = await get_option(wp, 'et_pb_builder_options');
	// (array) get_option(): false becomes array( false ), a scalar array( <it> ).
	const builder_options: Record<string, PhpValue> = saved && typeof saved === 'object' ? (Array.isArray(saved) ? Object.fromEntries(saved.map((v, i) => [String(i), v])) : { ...saved }) : saved === null ? {} : { 0: saved };
	const builder_migrated = builder_options.email_provider_credentials_migrated !== undefined && builder_options.email_provider_credentials_migrated !== null;
	const divi_migrated = (await et_get_option(wp, 'divi_email_provider_credentials_migrated', false)) !== false;
	if (builder_migrated && divi_migrated) return;
	const filled = (v: PhpValue | undefined) => v !== undefined && v !== null && v !== false && v !== '' && v !== '0' && v !== 0 && !(Array.isArray(v) && !v.length);
	const credentials = [
		[builder_options.newsletter_main_mailchimp_key, builder_options.aweber_consumer_key, builder_options.aweber_consumer_secret, builder_options.aweber_access_key, builder_options.aweber_access_secret],
		await Promise.all(['divi_mailchimp_api_key', 'divi_aweber_consumer_key', 'divi_aweber_consumer_secret', 'divi_aweber_access_key', 'divi_aweber_access_secret'].map(n => et_get_option(wp, n))),
	];
	for (const [mailchimp, ...aweber] of credentials) {
		if (filled(mailchimp) || aweber.every(filled)) throw new Error("Divi's migration of saved MailChimp / AWeber credentials into email accounts is not ported yet.");
	}
	await et_update_option(wp, 'et_pb_clear_templates_cache', true); // et_pb_force_regenerate_templates(): no builder assets to delete here
	builder_options.email_provider_credentials_migrated = true;
	await update_option(wp, 'et_pb_builder_options', builder_options);
	await et_update_option(wp, 'divi_email_provider_credentials_migrated', true);
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_get_role_settings 4.27.6
const et_pb_get_role_settings = async (wp: WP) => (await get_option(wp, 'et_pb_role_settings', {})) as Record<string, Record<string, PhpValue>>;

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_allowed 4.27.6 (`role` empty: the current user's; no
// multisite)
export async function et_pb_is_allowed(wp: WP, capabilities: string | string[], role = ''): Promise<boolean> {
	const saved = await et_pb_get_role_settings(wp);
	if (role === '') role = wp.user ? await get_user_role(wp.db, wp.user.ID) : ''; // et_pb_get_current_user_role
	if (!role) return false;
	const dangerous = ['theme_builder', 'read_dynamic_content_custom_fields'];
	const allowlist = ['administrator', 'et_support_elevated', 'et_support'];
	for (const capability of [capabilities].flat()) {
		const value = saved && typeof saved === 'object' ? (saved[role] as Record<string, PhpValue> | undefined)?.[capability] : undefined;
		if (!php_empty(value)) return value === 'on';
		if (dangerous.includes(capability) && !allowlist.includes(role)) return false;
	}
	return true;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_get_all_roles_list 4.27.6 (the editable roles that can
// edit_posts, but not Support, as role => name; no editable_roles callbacks)
export async function et_pb_get_all_roles_list(wp: WP): Promise<[string, string][]> {
	const out: [string, string][] = [];
	for (const [role, data] of Object.entries(await get_editable_roles(wp))) {
		const edit_posts = (data.capabilities ?? {} as Record<string, unknown>)['edit_posts'] as unknown;
		const as_int = edit_posts === true ? 1 : typeof edit_posts === 'number' ? Math.trunc(edit_posts) : typeof edit_posts === 'string' ? parseInt(edit_posts, 10) || 0 : 0; // (int)
		if (!php_empty(edit_posts as PhpValue) && as_int === 1 && !['ET Support', 'ET Support - Elevated'].includes(data.name)) out.push([role, data.name]);
	}
	// fill the builder roles array with default roles if it's empty.
	return out.length ? out : [['administrator', 'Administrator'], ['editor', 'Editor'], ['author', 'Author'], ['contributor', 'Contributor']];
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_delete_builder_assets 4.27.6 (the Visual Builder's cached
// definitions, helpers and module data, and the image caches, are not made in et-cache here yet: nothing to unlink; the
// et_builder_ajax_cache_clear action: ET_Builder_Ajax_Cache::clear)
// @ports wp-content/themes/Divi/includes/builder/feature/AjaxCache.php ET_Builder_Ajax_Cache::clear 4.27.6
export async function et_fb_delete_builder_assets(wp: WP): Promise<void> {
	await delete_transient(wp, 'et_builder_ajax_cache');
}

// PHP's parse_str( $string, $result ) on a query string: "&"-separated pairs, names and values url-decoded ("+" is a space),
// pairs without a name skipped, spaces and dots in a name's base turned into underscores (an unclosed "[" too), at most
// max_input_vars (1000) pairs; bracketed names nest (php.ts parse_str).
function parse_query_string(str: string): Record<string, PhpValue> {
	// urldecode(): each run of %XX is bytes (read as UTF-8 here)
	const urldecode = (s: string) => s.replace(/\+/g, ' ')
		.replace(/(?:%[0-9a-fA-F]{2})+/g, m => new TextDecoder().decode(Uint8Array.from(m.slice(1).split('%').map(h => parseInt(h, 16)))));
	const entries: [string, string][] = [];
	for (const pair of str.split('&')) {
		if (entries.length >= 1000) break;
		const eq = pair.indexOf('=');
		let name = urldecode(eq < 0 ? pair : pair.slice(0, eq)).replace(/^ +/, '');
		const value = eq < 0 ? '' : urldecode(pair.slice(eq + 1));
		const bracket = name.indexOf('[');
		const base = bracket < 0 ? name : name.slice(0, bracket);
		if (base === '') continue;
		if (bracket >= 0 && name.indexOf(']', bracket) < 0) throw new Error(`Divi's role settings save: the name ${name} (an unclosed "[") is not supported.`);
		name = base.replace(/[ .]/g, '_') + (bracket < 0 ? '' : name.slice(bracket));
		entries.push([name, value]);
	}
	return parse_str(entries);
}
// A role or capability name PHP would keep as an integer key (a JavaScript object puts those first).
const integer_key = (k: string) => /^(0|-?[1-9]\d*)$/.test(k);

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_save_role_settings 4.27.6 (die( -1 ) prints nothing;
// wp_send_json: {"success":true}. update_option adds the option with autoload 'auto', or leaves it when it is the same)
add_action('wp_ajax_et_pb_save_role_settings', 'et_pb_save_role_settings', async (wp: WP, r: ThemeAjaxRequest) => {
	const nonce = r.post.et_pb_save_roles_nonce;
	if (nonce === undefined || nonce === null || !wp_verify_nonce(wp, typeof nonce === 'string' ? nonce : null, 'et_roles_nonce')) { r.died = { status: 200 }; return ''; }
	if (!(await current_user_can(wp, 'manage_options'))) { r.died = { status: 200 }; return ''; }
	// handle received data and convert json string to array ($_POST is slashed there: sanitize_text_field sees the slashes,
	// which str_replace then takes out with every other backslash; an array posted sanitizes to '').
	const posted = r.post.et_pb_options_all;
	const wp_slash = (s: string) => s.replace(/[\\'"\0]/g, c => (c === '\0' ? '\\0' : `\\${c}`));
	const data_json = typeof posted === 'string' ? sanitize_text_field(wp_slash(posted)).replaceAll('\\', '') : '';
	let data: PhpValue = null;
	try { data = JSON.parse(data_json) as PhpValue; } catch { data = null; } // json_decode( …, true ): null when it is not JSON
	const processed: Record<string, Record<string, PhpValue>> = {};
	// convert settings string for each role into array and save it into et_pb_role_settings option.
	if (!php_empty(data) && data && typeof data === 'object') { // foreach over a scalar: a warning, nothing
		const entries = Array.isArray(data) ? data.map((v, i) => [String(i), v] as const) : Object.entries(data);
		for (const [role, settings] of entries) {
			if (settings !== null && typeof settings === 'object') throw new Error("Divi's role settings save: a role's settings posted as an array, where PHP stops with a TypeError (parse_str).");
			const query = settings === null ? '' : settings === true ? '1' : settings === false ? '' : String(settings);
			for (const [capability, value] of Object.entries(parse_query_string(query))) {
				if (integer_key(role) || integer_key(capability)) throw new Error(`Divi's role settings save: the integer key ${integer_key(role) ? role : capability} is not supported (a JavaScript object would reorder it).`);
				(processed[role] ??= {})[capability] = value;
			}
		}
	}
	const raw = wp.options.has('et_pb_role_settings') ? wp.options.get('et_pb_role_settings')! : (await wp.db.prepare("SELECT option_value FROM wp_options WHERE option_name = 'et_pb_role_settings'").first<{ option_value: string }>())?.option_value ?? null;
	if (raw === null) { // add_option( …, $autoload null ): 'auto'
		await wp.db.prepare("INSERT INTO wp_options (option_name, option_value, autoload) VALUES ('et_pb_role_settings', ?, 'auto')").bind(serialize(processed)).run();
		wp.options.set('et_pb_role_settings', serialize(processed));
	} else if (raw !== serialize(processed)) await update_option(wp, 'et_pb_role_settings', processed);
	// set the flag to reload backbone templates and make sure all the role settings applied correctly right away.
	await et_update_option(wp, 'et_pb_clear_templates_cache', true);
	// Delete cached definitions / helpers.
	await et_fb_delete_builder_assets(wp);
	r.died = { status: 200, json: true };
	return JSON.stringify({ success: true });
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_portability_link 4.27.6 (`view`: as for et_core_portability_link)
export async function et_builder_portability_link(wp: WP, context: string, view: boolean, attributes: Record<string, string> = {}): Promise<string> {
	const caps: Record<string, string> = { et_builder: 'et_builder_portability', et_builder_layouts: 'et_builder_layouts_portability', et_divi_mods: 'et_divi_mods_portability', et_pb_roles: 'et_pb_roles_portability', epanel: 'epanel_portability' };
	const cap = caps[context] ?? '';
	if (cap && !(await et_pb_is_allowed(wp, cap))) return '';
	const { et_core_portability_link } = await import('../../core/components/Portability'); // (Portability.ts imports this file)
	return et_core_portability_link(wp, context, view, attributes);
}

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_framework 4.27.6 (the builder's shortcodes, its
// modules and ab-testing.php's [et_pb_split_track], exist only when the framework loads: always outside wp-admin, on the
// wp-admin pages et_builder_should_load_framework lists. wp-admin has no init action yet: decided as the first
// admin_enqueue_scripts callback, before anything prints the shortcodes' names)
add_shortcode_condition(THEME, (wp, tag) => !tag.startsWith('et_pb_') || wp.globals.et_builder_framework_loaded !== false);
add_action('admin_enqueue_scripts', 'et_builder_load_framework', async (wp: WP) => { wp.globals.et_builder_framework_loaded = await et_builder_should_load_framework(wp); }, -1e9, THEME);

// @ports wp-content/themes/Divi/includes/builder/framework.php 4.27.6 (its ajax block: an admin-ajax.php request, outside the
// Customizer, for none of the builder's actions returns from framework.php there, so et_builder_load_framework() never runs:
// builder/functions.php is not loaded and no wp_loaded callbacks are added; core.php, Settings.php, History.php and the Library
// loaded before it. A heartbeat loads it when it carries data[et]. The extra lists of et_builder_load_requests (Divi Cloud, AI,
// onboarding: each callback returns its own list) are not merged: their actions are not ported)
const BUILDER_LOAD_REQUESTS = ['et_pb_get_backbone_template', 'et_pb_get_backbone_templates', 'et_pb_process_computed_property', 'et_fb_ajax_render_shortcode',
	'et_fb_ajax_save', 'et_fb_get_shortcode_from_fb_object', 'et_fb_get_html_from_shortcode', 'et_fb_ajax_drop_autosave', 'et_fb_get_saved_layouts', 'et_fb_save_layout',
	'et_fb_get_cloud_item_content', 'et_fb_update_layout', 'et_pb_execute_content_shortcodes', 'et_pb_ab_builder_data', 'et_pb_create_ab_tables', 'et_pb_update_stats_table',
	'et_pb_ab_clear_cache', 'et_pb_ab_clear_stats', 'et_fb_prepare_shortcode', 'et_fb_process_imported_content', 'et_fb_get_saved_templates', 'et_fb_retrieve_builder_data',
	'et_fb_update_builder_assets', 'et_pb_process_custom_font', 'et_builder_email_add_account', 'et_builder_email_remove_account', 'et_builder_email_get_lists',
	'et_builder_save_settings', 'save_epanel', 'save_epanel_temp', 'et_builder_library_get_layout', 'et_builder_library_update_terms', 'et_builder_toggle_cloud_status',
	'et_builder_library_save_temp_layout', 'et_builder_library_remove_temp_layout', 'et_builder_library_clear_temp_presets', 'update-theme'];
const framework_returns = new WeakMap<WP, boolean>();
export async function et_builder_framework_returns_early(wp: WP): Promise<boolean> {
	if (framework_returns.has(wp)) return framework_returns.get(wp)!;
	let returns = false;
	if (wp.url.pathname === '/wp-admin/admin-ajax.php') {
		// $_REQUEST (the posted form read from a copy of the request: the ajax handler reads it again)
		const form = wp.req.method === 'POST' ? await wp.req.clone().formData().catch(() => null) : null;
		const field = (name: string) => (form?.get(name) as string | null) ?? wp.url.searchParams.get(name);
		if (field('wp_customize') !== 'on') { // is_customize_preview()
			const action = field('action');
			if (action === 'heartbeat') returns = !form || ![...form.keys()].some(k => k === 'data[et]' || k.startsWith('data[et]['));
			else returns = field('et_load_builder_modules') !== '1' && !BUILDER_LOAD_REQUESTS.includes(action ?? '');
		}
	}
	framework_returns.set(wp, returns);
	return returns;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_should_load_framework 4.27.6 (no WP-CLI, imports,
// WPML; the backend builder is off: et_bfb_settings is not ported)
export async function et_builder_should_load_framework(wp: WP): Promise<boolean> {
	const path = wp.url.pathname;
	if (!path.startsWith('/wp-admin/')) return true;
	const pagenow = path.slice('/wp-admin/'.length) || 'index.php';
	const q = wp.url.searchParams;
	const required = ['edit.php', 'post.php', 'post-new.php', 'admin.php', 'customize.php', 'edit-tags.php', 'admin-ajax.php', 'export.php', 'options-permalink.php', 'themes.php', 'revision.php', 'widgets.php', 'site-editor.php'];
	const specific = ['edit.php', 'post.php', 'post-new.php', 'admin.php', 'edit-tags.php'];
	if (!required.includes(pagenow)) return false;
	if (!specific.includes(pagenow)) return true;
	const post_id = Number(q.get('post') ?? 0) || 0;
	const post_type = post_id ? (await get_post(wp, post_id))?.post_type : undefined;
	const is_edit_library_page = ['edit.php', 'post.php', 'post-new.php'].includes(pagenow) && (q.get('post_type') === 'et_pb_layout' || post_type === 'et_pb_layout');
	const is_extra_builder = post_type === 'layout';
	const is_edit_page_not_bfb = ['post-new.php', 'post.php'].includes(pagenow);
	const page = q.get('page');
	const is_role_editor_page = pagenow === 'admin.php' && page === 'et_divi_role_editor';
	const is_theme_builder_page = pagenow === 'admin.php' && page === 'et_theme_builder';
	const is_import_page = pagenow === 'admin.php' && q.get('import') === 'wordpress';
	const is_edit_layout_category_page = pagenow === 'edit-tags.php' && ['layout_category', 'layout_tag', 'layout_pack'].includes(q.get('taxonomy') ?? '');
	return is_edit_library_page || is_role_editor_page || is_edit_layout_category_page || is_import_page || is_edit_page_not_bfb || is_extra_builder || is_theme_builder_page;
}

// ---- Fonts ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_websafe_fonts 4.27.6
export const et_builder_get_websafe_fonts = () => et_core_get_websafe_fonts();

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_font_weight_list 4.27.6
export const et_builder_get_font_weight_list = (): Record<string, string> => ({
	100: 'Thin', 200: 'Ultra Light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semi Bold', 700: 'Bold', 800: 'Ultra Bold', 900: 'Heavy',
});

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_custom_fonts 4.27.6
export async function et_builder_get_custom_fonts(wp: WP): Promise<PhpValue> {
	const fonts = await get_option(wp, 'et_uploaded_fonts', []);
	return fonts && typeof fonts === 'object' ? fonts : [];
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_google_fonts 4.27.6 (et_builder_google_fonts_sync
// fetches the list only with a Google API key, which these sites don't have: the saved cache, else the theme's list)
export async function et_builder_get_google_fonts(wp: WP): Promise<Record<string, EtFont>> {
	if (!(await et_core_use_google_fonts(wp))) return {};
	const cached = await get_option(wp, 'et_google_fonts_cache', []);
	const cache = cached && typeof cached === 'object' ? cached as Record<string, EtFont> : et_core_parse_google_fonts_json(cached);
	if (Object.keys(cache).length) return cache;
	return et_core_get_saved_google_fonts(wp);
}

// ---- Post types ----

// @ports wp-content/themes/Divi/includes/builder/feature/theme-builder/theme-builder.php et_theme_builder_is_layout_post_type 4.27.6
const et_theme_builder_is_layout_post_type = (type: string) => ['et_header_layout', 'et_body_layout', 'et_footer_layout'].includes(type);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_post_type_custom 4.27.6
const et_builder_is_post_type_custom = (type: string | undefined) => !!type && (!DEFAULT_POST_TYPES.includes(type) || et_theme_builder_is_layout_post_type(type));

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_post_is_of_custom_post_type 4.27.6
export async function et_builder_post_is_of_custom_post_type(wp: WP, post_id = 0): Promise<boolean> {
	if (post_id === 0) return !!wp.globals.wp_query?.is_singular && !DEFAULT_POST_TYPES.includes(wp.globals.post?.post_type ?? '');
	return et_builder_is_post_type_custom((await get_post(wp, post_id))?.post_type);
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_force_regenerate_templates 4.27.6 (et_fb_delete_builder_assets:
// no builder assets in et-cache yet, 10h; the term hooks it is also on are not fired here yet)
add_action('customize_save_after', 'et_pb_force_regenerate_templates', async (wp: WP) => { await et_update_option(wp, 'et_pb_clear_templates_cache', true); }, 10, THEME);

// ---- The wrappers around builder content ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_builder_inner_content_class 4.27.6 (the
// et_builder_inner_content_class filter)
async function et_builder_add_builder_inner_content_class(wp: WP, classes: string[]): Promise<string[]> {
	const page_custom_gutter = String(await get_post_meta(wp, wp.globals.post?.ID ?? 0, '_et_pb_gutter_width'));
	return [...classes, `et_pb_gutters${['1', '2', '3', '4'].includes(page_custom_gutter) ? page_custom_gutter : '3'}`];
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_content_opening_wrapper 4.27.6 (no filters,
// not the builder plugin)
const et_builder_get_builder_content_opening_wrapper = () => '<div id="et-boc" class="et-boc">\n\t\t\t\n\t\t';
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_content_closing_wrapper 4.27.6
const et_builder_get_builder_content_closing_wrapper = () => '\n\t\t\t\n\t\t</div>\n\t\t';

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_layout_opening_wrapper 4.27.6 (a post's layout: no
// Theme Builder layouts, no et_builder_layout_id / et_builder_layout_class filters)
export const et_builder_get_layout_opening_wrapper = async (wp: WP) =>
	`<div class="et-l et-l--post">\n\t\t\t<div class="${(await et_builder_add_builder_inner_content_class(wp, ['et_builder_inner_content'])).join(' ')}">\n\t\t`;
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_layout_closing_wrapper 4.27.6
export const et_builder_get_layout_closing_wrapper = () => '\n\t\t</div>\n\t</div>\n\t';

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_builder_content_wrapper 4.27.6 (no Theme Builder
// layouts, not the Visual Builder or the builder plugin)
add_filter('the_content', 'et_builder_add_builder_content_wrapper', async (wp: WP, content: string) => {
	const post = wp.globals.post;
	const post_id = post?.ID ?? 0;
	const is_bfb_new_page = wp.url.searchParams.get('is_new_page') === '1';
	if (wp.url.searchParams.has('et_pb_preview')) throw new Error("Divi's builder preview (is_et_pb_preview) is not ported yet.");
	if (post?.post_content.includes('<!-- wp:divi/layout')) throw new Error("BINA's Divi Layout block (has_block divi/layout) is not ported yet.");
	if (!(await et_pb_is_pagebuilder_used(wp, post_id)) && !is_bfb_new_page) return content;
	if (!wp.globals.wp_query?.is_singular && !is_bfb_new_page) return content;
	content = await et_builder_get_layout_opening_wrapper(wp) + content + et_builder_get_layout_closing_wrapper();
	// et_builder_add_outer_content_wrap: a custom post type's builder content.
	if (await et_builder_post_is_of_custom_post_type(wp, wp.globals.wp_query?.is_singular ? post_id : 0)) {
		content = et_builder_get_builder_content_opening_wrapper() + content + et_builder_get_builder_content_closing_wrapper();
	}
	return content;
}, 10, THEME);

// ---- The Code module and wpautop ----

// @ports wp-content/themes/Divi/includes/builder/core.php _et_pb_code_module_prep_content 4.27.6
function _et_pb_code_module_prep_content(content: string): string {
	// convert <br /> tags into placeholder so wpautop will leave them alone.
	content = content.replace(/<br[\s]?[/]?>/g, '<!–- [et_pb_br_holder] -–>');
	// convert <p> tag to <pee> tag, so wpautop will leave them alone, *and* so that we can clearly spot the <p> tags that
	// wpautop adds so we can quickly remove them.
	return content.replace(/<p /g, '<pee ').replace(/<p>/g, '<pee>').replace(/<\/p>/g, '</pee>');
}

// @ports wp-content/themes/Divi/includes/builder/core.php _et_pb_code_module_prep_content_regex_cb 4.27.6
const _et_pb_code_module_prep_content_regex_cb = (matches: string, inner: string) => (inner === '' ? matches : matches.replaceAll(inner, _et_pb_code_module_prep_content(inner)));

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_prep_code_module_for_wpautop 4.27.6
export function et_pb_prep_code_module_for_wpautop(content: string): string {
	content = content.replace(/\[et_pb_code(?:(?![^\]]*\/\])[^\]]*)\]([\s\S]*?)\[\/et_pb_code\]/gi, _et_pb_code_module_prep_content_regex_cb);
	return content.replace(/\[et_pb_fullwidth_code(?:(?![^\]]*\/\])[^\]]*)\]([\s\S]*?)\[\/et_pb_fullwidth_code\]/gi, _et_pb_code_module_prep_content_regex_cb);
}
