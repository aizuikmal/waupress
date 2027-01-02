// ← wp-content/themes/Divi/includes/builder/core.php: the builder's helpers the theme's pages ask (is this post built
// with the builder, are its styles wrapped for a custom post type).
import { parse_str, serialize, type PhpValue } from '../../../../../php';
import type { WP } from '../../../../../wp-settings';
import type { ThemeAjaxRequest } from '../../../../../wp-admin/admin-ajax';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { sanitize_text_field, wpautop, wptexturize } from '../../../../../wp-includes/formatting';
import { delete_transient, get_option, get_transient, update_option } from '../../../../../wp-includes/option';
import { wp_verify_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, add_filter, apply_filters } from '../../../../../wp-includes/plugin';
import { add_shortcode_condition, do_shortcode, shortcode_tag_names, shortcode_unautop } from '../../../../../wp-includes/shortcodes';
import { et_get_option, et_update_option, php_empty } from '../../epanel/custom_functions';
import { add_post_meta, add_post_type_support, get_post, get_post_meta, register_post_type, theme_post_types, wp_insert_post, type PostTypeObject } from '../../../../../wp-includes/post';
import { get_taxonomy, get_the_terms, register_taxonomy, wp_insert_term, wp_set_object_terms } from '../../../../../wp-includes/taxonomy';
import { get_editable_roles, get_user_meta, get_user_role } from '../../../../../wp-includes/user';
import { ajax_die, et_core_get_saved_google_fonts, et_core_get_websafe_fonts, et_core_parse_google_fonts_json, et_core_use_google_fonts, ksort, php_json, type EtFont } from '../../core/functions';
import { esc_html } from '../../../../../html';
import { get_edit_post_link } from '../../../../../wp-includes/link-template';
import { THEME } from '../../theme';
import type { Post } from '../../../../../wp-includes/class-wp-query';

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_pagebuilder_used 4.27.6
export async function et_pb_is_pagebuilder_used(wp: WP, page_id: number): Promise<boolean> {
	if ((await get_post_meta(wp, page_id, '_et_pb_use_builder')) === 'on') return true;
	const type = page_id ? (await get_post(wp, page_id))?.post_type : undefined;
	return type === 'et_pb_layout' || type === 'layout';
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_ab_get_subjects 4.27.6 (as an array, no prefix, not for the cron task)
export async function et_pb_ab_get_subjects(wp: WP, post_id: number): Promise<string[]> {
	let subjects_data = await get_post_meta(wp, post_id, '_et_pb_ab_subjects');
	const { et_fb_is_enabled } = await import('./frontend-builder/init');
	// Get autosave/draft subjects if post hasn't been published.
	if (!subjects_data && await et_fb_is_enabled(wp) && wp.globals.post?.post_status !== 'publish') subjects_data = await get_post_meta(wp, post_id, '_et_pb_ab_subjects_draft');
	// Convert into array.
	return String(subjects_data ?? '').split(',');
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
// two taxonomies: the labels and flags the admin menu, the toolbar, the Menus screen and the REST API read)
register_post_type(THEME, {
	name: 'project', public: true, publicly_queryable: true, capability_type: 'post', hierarchical: false, has_archive: true, show_ui: true, show_in_nav_menus: true,
	menu_position: null, query_var: true, show_in_rest: true, rewrite: { slug: 'project', with_front: false },
	supports: ['title', 'author', 'editor', 'thumbnail', 'excerpt', 'comments', 'revisions', 'custom-fields'],
	labels: {
		name: 'Projects', singular_name: 'Project', add_new: 'Add New', add_new_item: 'Add New Project', edit_item: 'Edit Project', new_item: 'New Project',
		all_items: 'All Projects', view_item: 'View Project', search_items: 'Search Projects', not_found: 'Nothing found', not_found_in_trash: 'Nothing found in Trash',
		parent_item_colon: '',
	},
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
	name: 'project_category', object_type: ['project'], hierarchical: true, show_ui: true, show_admin_column: true, query_var: true, show_in_rest: true,
	labels: {
		name: 'Project Categories', singular_name: 'Project Category', search_items: 'Search Categories', all_items: 'All Categories', parent_item: 'Parent Category',
		parent_item_colon: 'Parent Category:', edit_item: 'Edit Category', update_item: 'Update Category', add_new_item: 'Add New Category',
		new_item_name: 'New Category Name', menu_name: 'Categories', not_found: 'You currently don&#039;t have any project categories.', // esc_html__
	},
});
register_taxonomy(THEME, {
	name: 'project_tag', object_type: ['project'], hierarchical: false, show_ui: true, show_admin_column: true, query_var: true, show_in_rest: true,
	labels: {
		name: 'Project Tags', singular_name: 'Project Tag', search_items: 'Search Tags', all_items: 'All Tags', parent_item: 'Parent Tag', parent_item_colon: 'Parent Tag:',
		edit_item: 'Edit Tag', update_item: 'Update Tag', add_new_item: 'Add New Tag', new_item_name: 'New Tag Name', menu_name: 'Tags',
	},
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

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_get_current_user_role 4.27.6
// @ports wp-includes/class-wp-user.php WP_User::get_role_caps 7.2 (roles: the keys of the user's capabilities that are registered roles)
// The current user's first role, or the one et_pb_determine_current_user_role() finds ('' for none).
async function et_pb_get_current_user_role(wp: WP): Promise<string> {
	if (!wp.user) return '';
	const caps = await get_user_meta(wp.db, wp.user.ID, 'wp_capabilities');
	const registered = await get_editable_roles(wp); // $wp_roles->is_role()
	const user_roles = caps && typeof caps === 'object' ? Object.keys(caps).filter(r => Object.hasOwn(registered, r)) : [];
	return user_roles.length ? user_roles[0] : et_pb_determine_current_user_role(wp);
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_determine_current_user_role 4.27.6
// The first of the builder's roles the current user can (current_user_can( $role )), or '' (PHP: null).
async function et_pb_determine_current_user_role(wp: WP): Promise<string> {
	for (const [role] of await et_pb_get_all_roles_list(wp)) if (await current_user_can(wp, role)) return role;
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_is_allowed 4.27.6 (`role` empty: the current user's; no
// multisite)
export async function et_pb_is_allowed(wp: WP, capabilities: string | string[], role = ''): Promise<boolean> {
	const saved = await et_pb_get_role_settings(wp);
	if (role === '') role = await et_pb_get_current_user_role(wp);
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
// wp-admin pages et_builder_should_load_framework lists, not on an ajax request framework.php returns from. Decided on init 0, by
// et_setup_builder: framework.ts)
add_shortcode_condition(THEME, (wp, tag) => !tag.startsWith('et_pb_') || wp.globals.et_builder_framework_loaded !== false);

// @ports wp-content/themes/Divi/includes/builder/framework.php 4.27.6 (its ajax block: an admin-ajax.php request, outside the
// Customizer, for none of the builder's actions returns from framework.php there, so et_builder_load_framework() never runs:
// builder/functions.php, BlockEditorIntegration.php and the frontend builder's files are not loaded (their hooks: BUILDER_FRAMEWORK),
// nor the modules (their shortcodes); core.php, Settings.php, History.php and the Library loaded before it. A heartbeat loads it
// when it carries data[et]; et_load_builder_modules=1 forces it. No Easy Digital Downloads, WooCommerce or WPML; no memory limit,
// no ajax cache (et_builder_ajax_use_cache))
const BUILDER_LOAD_REQUESTS = [
	'et_pb_get_backbone_template', 'et_pb_get_backbone_templates', 'et_pb_process_computed_property', 'et_fb_ajax_render_shortcode', 'et_fb_ajax_save',
	'et_fb_get_shortcode_from_fb_object', 'et_fb_get_html_from_shortcode', 'et_fb_ajax_drop_autosave', 'et_fb_get_saved_layouts', 'et_fb_save_layout',
	'et_fb_get_cloud_item_content', 'et_fb_update_layout', 'et_pb_execute_content_shortcodes', 'et_pb_ab_builder_data', 'et_pb_create_ab_tables',
	'et_pb_update_stats_table', 'et_pb_ab_clear_cache', 'et_pb_ab_clear_stats', 'et_fb_prepare_shortcode', 'et_fb_process_imported_content',
	'et_fb_get_saved_templates', 'et_fb_retrieve_builder_data', 'et_fb_update_builder_assets', 'et_pb_process_custom_font',
	'et_builder_email_add_account', 'et_builder_email_remove_account', 'et_builder_email_get_lists', 'et_builder_save_settings', 'save_epanel',
	'save_epanel_temp', 'et_builder_library_get_layout', 'et_builder_library_update_terms', 'et_builder_toggle_cloud_status',
	'et_builder_library_save_temp_layout', 'et_builder_library_remove_temp_layout', 'et_builder_library_clear_temp_presets',
	'et_builder_library_update_item', 'et_builder_library_convert_item', 'et_theme_builder_library_update_item',
	'et_theme_builder_library_save_temp_layout', 'et_theme_builder_library_remove_temp_layout', 'et_theme_builder_library_get_preset_items',
	'et_theme_builder_library_get_set_items', 'et_builder_library_upload_thumbnail', 'et_builder_library_get_cloud_token',
	'et_builder_library_get_layouts_data', 'et_theme_builder_library_get_items_data', 'et_theme_builder_library_update_terms',
	'et_theme_builder_library_get_item', 'et_fb_fetch_attachments', 'et_pb_get_saved_templates', 'et_builder_resolve_post_content',
	'et_builder_activate_bfb_auto_draft', 'et_builder_toggle_bfb', 'et_fb_error_report', 'et_core_portability_import', 'et_core_version_rollback',
	'update-theme', 'et_safe_mode_update', 'et_core_portability_export', 'et_core_portability_import_default_presets',
	'et_builder_migrate_module_customizer_phase_two', 'et_builder_save_global_presets_history', 'et_builder_retrieve_global_presets_history',
	'et_theme_builder_api_export_theme_builder_step', 'et_theme_builder_api_import_theme_builder_step', 'et_pb_submit_subscribe_form',
	'et_builder_get_woocommerce_tabs', 'et_builder_global_colors_save', 'et_builder_default_colors_update', 'et_builder_ajax_save_domain_token',
	'et_fb_fetch_before_after_components', 'et_code_snippets_library_get_items', 'et_builder_global_colors_get', 'et_update_customizer_fonts',
	'et_ai_shortcode_string_to_object'];
// $_REQUEST's posted form, read once per request from a copy of the request (the ajax handler reads the request itself later).
const forms = new WeakMap<WP, Promise<FormData | null>>();
const request_form = (wp: WP): Promise<FormData | null> => {
	if (!forms.has(wp)) forms.set(wp, wp.req.method === 'POST' ? wp.req.clone().formData().catch(() => null) : Promise.resolve(null));
	return forms.get(wp)!;
};
const framework_returns = new WeakMap<WP, boolean>();
export async function et_builder_framework_returns_early(wp: WP): Promise<boolean> {
	if (framework_returns.has(wp)) return framework_returns.get(wp)!;
	let returns = false;
	if (wp.url.pathname === '/wp-admin/admin-ajax.php') {
		const form = await request_form(wp);
		const posted = (name: string) => (form?.get(name) as string | null) ?? null;
		if (!(await is_customize_ajax(wp))) {
			const action = posted('action');
			const force_builder_load = posted('et_load_builder_modules') === '1';
			const has_et_data = [...(form?.keys() ?? []), ...wp.url.searchParams.keys()].some(k => k === 'data[et]' || k.startsWith('data[et]['));
			returns = action === 'heartbeat' ? !has_et_data : !force_builder_load && !(await et_builder_load_on_ajax(wp));
		}
	}
	framework_returns.set(wp, returns);
	return returns;
}

// @ports wp-content/themes/Divi/cloud/cloud-app.php ET_Cloud_App::updateAjaxCallsList 4.27.6
// @ports wp-content/themes/Divi/ai-app/ai-app.php ET_AI_App::update_ajax_calls_list 4.27.6
// (core.php loads cloud-app.php and ai-app.php where the framework loads, before framework.php's ajax block. Each returns its
// own list in place of the one it is given, so the last one added wins: the AI's; the onboarding's, added on after_setup_theme
// before them, is lost, so its ajax actions do not load the framework)
add_filter('et_builder_load_requests', 'ET_Cloud_App::updateAjaxCallsList', () => ({ action: ['et_cloud_update_tokens'] }), 10, THEME);
add_filter('et_builder_load_requests', 'ET_AI_App::update_ajax_calls_list', () => ({ action: ['et_builder_update_et_account_local', 'et_ai_upload_image', 'et_ai_layout_save_defaults', 'et_ai_shortcode_string_to_object'] }), 10, THEME);

// $_POST, and $_REQUEST ($_GET, then $_POST over it)
const request_field = async (wp: WP, name: string) => ((await request_form(wp))?.get(name) as string | null) ?? wp.url.searchParams.get(name);
const is_customize_ajax = async (wp: WP) => (await request_field(wp, 'wp_customize')) === 'on'; // is_customize_preview()

// framework.php's ET_BUILDER_LOAD_ON_AJAX: an admin-ajax.php request, outside the Customizer, whose $_REQUEST has a value of
// the builder's list: the default ajax request exceptions, then the third parties' (et_builder_load_requests: built-in exceptions
// are not removable) and the legacy action-only list (et_builder_load_actions). init.php then loads view.php and assets.php for it.
const load_on_ajax = new WeakMap<WP, Promise<boolean>>();
export function et_builder_load_on_ajax(wp: WP): Promise<boolean> {
	if (!load_on_ajax.has(wp)) load_on_ajax.set(wp, (async () => {
		if (wp.url.pathname !== '/wp-admin/admin-ajax.php' || await is_customize_ajax(wp)) return false;
		const requests: Record<string, string[]> = { action: [...BUILDER_LOAD_REQUESTS] };
		const custom = await apply_filters(wp, 'et_builder_load_requests', {} as Record<string, string[]>);
		for (const [query_string, values] of Object.entries(custom ?? {})) requests[query_string] = [...values, ...(requests[query_string] ?? [])];
		const load_actions = await apply_filters(wp, 'et_builder_load_actions', [] as string[]);
		if (load_actions.length) requests.action = [...load_actions, ...requests.action];
		for (const [query_string, values] of Object.entries(requests)) {
			if (!Array.isArray(values)) continue;
			const value = await request_field(wp, query_string);
			if (value !== null && values.includes(value)) return true;
		}
		return false;
	})());
	return load_on_ajax.get(wp)!;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_should_load_framework 4.27.6 (no WP-CLI, imports,
// WPML; the backend builder is off: et_bfb_settings is not ported)
// `portability`: the answer the et_builder portability's `view` gets. On a builder page with the backend builder on, the
// reference's block editor loads no builder modules (no shortcodes in mceViewL10n) yet shows the builder's import/export
// dialog: the view is worked out without the backend builder's exception there (as seen on the reference; the PHP reason
// is not pinned down). The classic screen keeps the exception (no dialog).
export async function et_builder_should_load_framework(wp: WP, portability = false): Promise<boolean> {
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
	const bfb_settings = await get_option(wp, 'et_bfb_settings', false);
	const is_bfb = (await et_pb_is_allowed(wp, 'use_visual_builder')) && !!bfb_settings && typeof bfb_settings === 'object' && (bfb_settings as Record<string, PhpValue>).enable_bfb === 'on';
	const is_bfb_used = (await get_post_meta(wp, post_id, '_et_pb_use_builder')) === 'on' && is_bfb;
	const is_edit_page_not_bfb = ['post-new.php', 'post.php'].includes(pagenow) && ((portability && wp.globals.use_block_editor !== false) || !is_bfb_used);
	const page = q.get('page');
	const is_role_editor_page = pagenow === 'admin.php' && page === 'et_divi_role_editor';
	const is_theme_builder_page = pagenow === 'admin.php' && page === 'et_theme_builder';
	const is_import_page = pagenow === 'admin.php' && q.get('import') === 'wordpress';
	const is_edit_layout_category_page = pagenow === 'edit-tags.php' && ['layout_category', 'layout_tag', 'layout_pack'].includes(q.get('taxonomy') ?? '');
	return is_edit_library_page || is_role_editor_page || is_edit_layout_category_page || is_import_page || is_edit_page_not_bfb || is_extra_builder || is_theme_builder_page;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_bfb_activated 4.27.6
export async function et_builder_bfb_activated(wp: WP): Promise<boolean> {
	const settings = await get_option(wp, 'et_bfb_settings', false);
	return !!settings && typeof settings === 'object' && (settings as Record<string, PhpValue>).enable_bfb === 'on';
}
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_bfb_enabled 4.27.6
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_filter_bfb_enabled 4.27.6 (the theme's filter on it)
export async function et_builder_bfb_enabled(wp: WP): Promise<boolean> {
	let enabled = await et_builder_bfb_activated(wp);
	const admin = wp.url.pathname.startsWith('/wp-admin/');
	const pagenow = wp.url.pathname.slice('/wp-admin/'.length) || 'index.php';
	if (admin && !['post.php', 'post-new.php', 'admin-ajax.php'].includes(pagenow)) enabled = false;
	else if (!admin && !wp.url.searchParams.has('et_bfb')) enabled = false;
	else if (!(await et_pb_is_allowed(wp, 'use_visual_builder'))) enabled = false;
	return enabled;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_show_bfb_welcome_modal 4.27.6 (once, after the backend
// builder was turned on: the classic screen of a post using the builder; added as core.php loads, before the
// portabilities' modals, which ET_Core_Portability adds on admin_init)
add_action('admin_footer', 'et_builder_show_bfb_welcome_modal', async (wp: WP) => {
	if (!(await et_builder_bfb_enabled(wp))) return '';
	if (!['/wp-admin/post.php', '/wp-admin/post-new.php'].includes(wp.url.pathname)) return '';
	if (wp.globals.use_block_editor !== false) return ''; // use_block_editor_for_post_type( get_post_type() )
	const post = wp.globals.post as unknown as Post | undefined;
	if (!post || !(await et_pb_is_pagebuilder_used(wp, post.ID))) return '';
	if (php_empty(await get_transient(wp, 'et_builder_show_bfb_welcome_modal'))) return '';
	await et_fb_delete_builder_assets(wp);
	await et_fb_delete_builder_assets(wp);
	await delete_transient(wp, 'et_builder_show_bfb_welcome_modal');
	return `		<div class="et-core-modal-overlay et-builder-bfb-welcome-modal" style="z-index: 9999999999;">
			<div class="et-core-modal">
				<div class="et-core-modal-header">
					<h3 class="et-core-modal-title">${esc_html('Welcome To The New Builder')}</h3>
				</div>

				<div class="et-core-modal-content">
					<p>${esc_html('You are now using the latest Divi Builder experience! This new version of the builder comes with many interface enhancements that were previously only available in the Visual Builder. It also improves performance and takes advantage of the latest builder technology. You can still switch back to the Classic Builder in your Divi Theme Options, however, we recommend familiarizing yourself with the new version and everything it has to offer.')}</p>
					<p><a href="https://www.elegantthemes.com/blog/theme-releases/introducing-the-new-divi-builder-experience" target="_blank">${esc_html('Learn more about the new experience here.')}</a></p>
				</div>

				<div class="et_pb_prompt_buttons">
					<a href="#" class="et-core-modal-action" data-et-core-modal="close">${esc_html('Start Building')}</a>
				</div>
			</div>
		</div> );
		<script>
			jQuery(function() {
				etCore.modalOpen(jQuery('.et-builder-bfb-welcome-modal').first());
			});
		</script>
		`;
}, 10, THEME);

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

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_fonts 4.27.6 (websafe fonts first: prepend_standard_fonts)
export async function et_builder_get_fonts(wp: WP): Promise<Record<string, EtFont>> {
	if (!(await et_core_use_google_fonts(wp))) return et_builder_get_websafe_fonts();
	return ksort({ ...et_builder_get_websafe_fonts(), ...(await et_builder_get_google_fonts(wp)) });
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_websafe_font_stack 4.27.6
export function et_builder_get_websafe_font_stack(type = 'sans-serif'): string {
	return ({ 'sans-serif': 'Helvetica, Arial, Lucida, sans-serif', serif: 'Georgia, "Times New Roman", serif', cursive: 'cursive' } as Record<string, string>)[type] ?? type;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_old_fonts_mapping 4.27.6
export const et_builder_old_fonts_mapping = (): Record<string, { parent_font: string; styles: string }> => ({
	'Raleway Light': { parent_font: 'Raleway', styles: '300' }, 'Roboto Light': { parent_font: 'Roboto', styles: '100' },
	'Source Sans Pro Light': { parent_font: 'Source Sans Pro', styles: '300' }, 'Lato Light': { parent_font: 'Lato', styles: '300' },
	'Open Sans Light': { parent_font: 'Open Sans', styles: '300' },
});

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_font_family 4.27.6 (no uploaded fonts: they throw)
export async function et_builder_get_font_family(wp: WP, font_name: string, use_important = false): Promise<string> {
	if (font_name === '--et_global_heading_font' || font_name === '--et_global_body_font') {
		font_name = String(await et_get_option(wp, font_name === '--et_global_heading_font' ? 'heading_font' : 'body_font', ''));
	}
	const user_fonts = await et_builder_get_custom_fonts(wp);
	if (user_fonts && typeof user_fonts === 'object' && font_name in user_fonts) throw new Error("BINA's uploaded fonts (et_uploaded_fonts) are not ported yet.");
	const fonts = await et_builder_get_fonts(wp);
	const removed_fonts_mapping = et_builder_old_fonts_mapping();
	let font_style = '', font_weight = '';
	const font_name_ms = fonts[font_name]?.add_ms_version !== undefined ? `'${font_name} MS', ` : '';
	if (removed_fonts_mapping[font_name]) ({ styles: font_style, parent_font: font_name } = removed_fonts_mapping[font_name]);
	if (font_style !== '') font_weight = ` font-weight: ${esc_html(font_style)};`;
	return `font-family: '${esc_html(font_name)}', ${font_name_ms}${fonts[font_name] ? et_builder_get_websafe_font_stack(fonts[font_name].type) : 'sans-serif'}${use_important ? ' !important' : ''};${font_weight}`;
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

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_maybe_wrap_css_selector 4.27.6 (whether selectors are wrapped,
// outside a Theme Builder layout's rendering: the current post's builder content of a custom post type or a Theme Builder layout;
// not the builder plugin, no custom post type archives (Divi's project archive is not ported); the wrapping is customizer-css.ts's)
export async function et_builder_should_wrap_css_selectors(wp: WP): Promise<boolean> {
	const { get_theme_builder_layout_id } = await import('./class-et-builder-element'); // (loaded late: this module loads early)
	if (get_theme_builder_layout_id(wp)) throw new Error("BINA's builder selectors wrapped inside a Theme Builder layout are not ported yet.");
	const post = wp.globals.post; // get_the_ID() / get_post_type() of post 0
	if (!post || !(await et_pb_is_pagebuilder_used(wp, post.ID))) return false;
	if (post.post_content.includes('<!-- wp:divi/layout')) throw new Error("BINA's Divi Layout block (has_block divi/layout) is not ported yet.");
	return et_builder_is_post_type_custom(post.post_type);
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_force_regenerate_templates 4.27.6 (et_fb_delete_builder_assets:
// no builder assets in et-cache yet, 10h)
const et_pb_force_regenerate_templates = async (wp: WP) => { await et_update_option(wp, 'et_pb_clear_templates_cache', true); };
add_action('customize_save_after', 'et_pb_force_regenerate_templates', et_pb_force_regenerate_templates, 10, THEME);
for (const hook of ['created_term', 'edited_term', 'delete_term']) add_action(hook, 'et_pb_force_regenerate_templates', et_pb_force_regenerate_templates, 10, THEME);

// ---- The wrappers around builder content ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_builder_inner_content_class 4.27.6 (the
// et_builder_inner_content_class filter)
export async function et_builder_add_builder_inner_content_class(wp: WP, classes: string[]): Promise<string[]> {
	const page_custom_gutter = String(await get_post_meta(wp, wp.globals.post?.ID ?? 0, '_et_pb_gutter_width'));
	return [...classes, `et_pb_gutters${['1', '2', '3', '4'].includes(page_custom_gutter) ? page_custom_gutter : '3'}`];
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_content_opening_wrapper 4.27.6 (no filters,
// not the builder plugin)
export const et_builder_get_builder_content_opening_wrapper = () => '<div id="et-boc" class="et-boc">\n\t\t\t\n\t\t';
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_content_closing_wrapper 4.27.6
export const et_builder_get_builder_content_closing_wrapper = () => '\n\t\t\t\n\t\t</div>\n\t\t';

// The element and class a layout's wrapper has, by the post type it renders (a Theme Builder layout's, or a post's).
const LAYOUT_WRAPPERS: Record<string, [string, string]> = { et_header_layout: ['header', 'et-l--header'], et_body_layout: ['div', 'et-l--body'], et_footer_layout: ['footer', 'et-l--footer'] };
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_layout_opening_wrapper 4.27.6 (no et_builder_layout_id /
// et_builder_layout_class filters; `post_type`: the current post's by default)
export const et_builder_get_layout_opening_wrapper = async (wp: WP, post_type = wp.globals.post?.post_type ?? '') => {
	const [el, layout_class] = LAYOUT_WRAPPERS[post_type] ?? ['div', 'et-l--post'];
	return `<${el} class="et-l ${layout_class}">\n\t\t\t<div class="${(await et_builder_add_builder_inner_content_class(wp, ['et_builder_inner_content'])).join(' ')}">\n\t\t`;
};
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_layout_closing_wrapper 4.27.6
export const et_builder_get_layout_closing_wrapper = (wp: WP, post_type = wp.globals.post?.post_type ?? '') =>
	`\n\t\t</div>\n\t</${(LAYOUT_WRAPPERS[post_type] ?? ['div'])[0]}>\n\t`;

// @ports wp-content/themes/Divi/includes/builder/core.php is_et_pb_preview 4.27.6 ($wp_query->get( 'et_pb_preview' ): the query var
// functions.php's et_pb_register_preview_endpoint adds, from the URL)
export const is_et_pb_preview = (wp: WP) => wp.url.searchParams.get('et_pb_preview') === 'true' && wp.url.searchParams.has('et_pb_preview_nonce');

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_builder_content_wrapper 4.27.6 (not the builder plugin; on
// the_content and et_builder_render_layout)
async function et_builder_add_builder_content_wrapper(wp: WP, content: string): Promise<string> {
	const post = wp.globals.post;
	const post_id = post?.ID ?? 0;
	const is_bfb_new_page = wp.url.searchParams.get('is_new_page') === '1';
	if (post?.post_content.includes('<!-- wp:divi/layout')) throw new Error("BINA's Divi Layout block (has_block divi/layout) is not ported yet.");
	if (!(await et_pb_is_pagebuilder_used(wp, post_id)) && !is_et_pb_preview(wp) && !is_bfb_new_page) return content;
	// Divi builder layout should only be used in singular template unless we are rendering a theme builder layout as they
	// can appear on any page.
	if (!wp.globals.wp_query?.is_singular && !is_bfb_new_page && !et_theme_builder_is_layout_post_type(post?.post_type ?? '')) return content;
	content = await et_builder_get_layout_opening_wrapper(wp) + content + et_builder_get_layout_closing_wrapper(wp);
	// et_builder_add_outer_content_wrap: a custom post type's builder content (not a Theme Builder layout's), or the Visual Builder.
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	const in_vb = await (await import('./frontend-builder/init')).et_core_is_fb_enabled(wp);
	const { is_theme_builder_layout } = await import('./class-et-builder-element'); // (loaded late: this module loads early)
	const is_custom_post_type = await et_builder_post_is_of_custom_post_type(wp, wp.globals.wp_query?.is_singular ? post_id : 0) && !is_theme_builder_layout(wp);
	if (await apply_filters(wp, 'et_builder_add_outer_content_wrap', is_custom_post_type || in_vb)) {
		content = et_builder_get_builder_content_opening_wrapper() + content + et_builder_get_builder_content_closing_wrapper();
	}
	return content;
}
add_filter('the_content', 'et_builder_add_builder_content_wrapper', et_builder_add_builder_content_wrapper, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_render_layout 4.27.6
// Its filters, as core.php, functions.php and framework.php add them: the_content's WordPress callbacks without do_blocks
// (capital_P_dangit 11, wptexturize, wpautop, shortcode_unautop, prepend_attachment, do_shortcode 11, the image tags 12;
// convert_smilies (20) as the_content has it here: not ported), the wrapper above, the builder's own (in their files).
export const et_builder_render_layout = (wp: WP, content: string) => apply_filters(wp, 'et_builder_render_layout', content);
add_filter('et_builder_render_layout', 'capital_P_dangit', async (_wp: WP, content: string) => (await import('../../../../../wp-includes/post-template')).capital_P_dangit(content), 11, THEME);
add_filter('et_builder_render_layout', 'wptexturize', async (wp: WP, content: string) =>
	wptexturize(content, shortcode_tag_names(wp), await apply_filters(wp, 'no_texturize_shortcodes', ['code'])), 10, THEME);
add_filter('et_builder_render_layout', 'wpautop', (_wp: WP, content: string) => wpautop(content), 10, THEME);
add_filter('et_builder_render_layout', 'shortcode_unautop', (wp: WP, content: string) => shortcode_unautop(wp, content), 10, THEME);
add_filter('et_builder_render_layout', 'prepend_attachment', async (wp: WP, content: string) =>
	(wp.globals.post?.post_type === 'attachment' ? (await import('../../../../../wp-includes/post-template')).prepend_attachment(wp, wp.globals.post, content) : content), 10, THEME);
add_filter('et_builder_render_layout', 'do_shortcode', (wp: WP, content: string) => do_shortcode(wp, content), 11, THEME);
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_filter_content_image_tags 4.27.6 (wp_filter_content_tags)
// core.php's remove_filter( 'the_content', 'wp_filter_content_tags' ) asks for priority 10 while WordPress added it at 12, so it
// removes nothing: on the_content the image tags are filtered twice (WordPress's, then this one on what it left), and the
// second pass, counting the same images again in the loop, makes the ones past the threshold lazy.
const et_builder_filter_content_image_tags = async (wp: WP, content: string) =>
	(await import('../../../../../wp-includes/media')).wp_filter_content_tags(wp, content, 'the_content');
add_filter('the_content', 'et_builder_filter_content_image_tags', et_builder_filter_content_image_tags, 12, THEME);
add_filter('et_builder_render_layout', 'et_builder_filter_content_image_tags', et_builder_filter_content_image_tags, 12, THEME);
// (core.php adds the wrapper after the filters above: it runs after wpautop)
add_filter('et_builder_render_layout', 'et_builder_add_builder_content_wrapper', et_builder_add_builder_content_wrapper, 10, THEME);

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

// ---- Saved layouts (the Divi Library) ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_get_registered_post_type_options 4.27.6 (the names: public types with
// an editor, not the Library's; WordPress's post and page, then the theme's)
export const et_get_registered_post_type_names = (wp: WP): string[] =>
	['post', 'page', ...theme_post_types(wp).filter((t: PostTypeObject) => t.public && (t.supports ?? ['title', 'editor']).includes('editor') && !['et_pb_layout', 'layout'].includes(t.name)).map(t => t.name)];

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_enabled_builder_post_types 4.27.6 (Divi's
// et_pb_post_type_integration option, then the defaults on; registered, public types only)
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_post_types 4.27.6
export async function et_builder_get_builder_post_types(wp: WP): Promise<string[]> {
	const stored = await et_get_option(wp, 'et_pb_post_type_integration', []);
	const options = new Map<string, string>(stored && typeof stored === 'object' ? Object.entries(stored as Record<string, PhpValue>).map(([k, v]) => [k, String(v)]) : []);
	for (const type of ['page', 'post', 'project', 'et_pb_layout']) if (!options.has(type)) options.set(type, 'on');
	const registered = et_get_registered_post_type_names(wp);
	return [...options].filter(([type, state]) => state === 'on' && registered.includes(type)).map(([type]) => type);
}

// What et_pb_retrieve_templates gives for each layout: the PHP array, in its key order.
export type LibraryTemplate = Map<string, PhpValue>;

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_retrieve_templates 4.27.6 (no Divi modules' icons: a module item
// with a module type throws, as do a global module's unsynced options)
export async function et_pb_retrieve_templates(wp: WP, layout_type = 'layout', module_width = '', is_global = 'false', specialty_query = '0', post_type: string | string[] = 'post', _deprecated = '', boundaries: [number, number] | [] = []): Promise<LibraryTemplate[]> {
	const { wp_query } = await import('../../../../../wp-includes/class-wp-query'); // (loaded late: this module loads early)
	type Q = Parameters<typeof wp_query>[1];
	const similar = et_get_registered_post_type_names(wp);
	const types = typeof post_type === 'string' && similar.includes(post_type) ? similar : [post_type].flat();
	let meta_query: NonNullable<Q['meta_query']>, tax_query: NonNullable<Q['tax_query']>;
	if (layout_type === 'layout') {
		meta_query = [types.includes('all') && types.length === 1 ? { key: '_et_pb_built_for_post_type', compare: 'NOT IN', value: ['layout'] } : { key: '_et_pb_built_for_post_type', compare: 'IN', value: types }];
		tax_query = [{ taxonomy: 'layout_type', terms: ['section', 'row', 'module', 'fullwidth_section', 'specialty_section', 'fullwidth_module'], operator: 'NOT IN', hierarchical: false }];
	} else {
		meta_query = [];
		if (specialty_query !== '0') meta_query.push({ key: '_et_pb_row_layout', compare: 'IN', value: specialty_query === '3' ? ['4_4', '1_2,1_2', '1_3,1_3,1_3'] : ['4_4', '1_2,1_2'] });
		// et_pb_show_all_layouts_built_for_post_type: post, page and project share their items
		const built_for = typeof post_type === 'string' && ['post', 'page', 'project'].includes(post_type) ? ['post', 'page', 'project'] : types;
		meta_query.push({ key: '_et_pb_built_for_post_type', compare: 'IN', value: built_for });
		tax_query = [{ taxonomy: 'layout_type', terms: [layout_type], hierarchical: false }];
		if (module_width !== '') tax_query.push({ taxonomy: 'module_width', terms: [module_width], hierarchical: false });
		if (is_global !== 'all') tax_query.push({ taxonomy: 'scope', terms: ['global'], operator: is_global === 'global' ? 'IN' : 'NOT IN', hierarchical: false });
	}
	const [start_from, limit_to] = boundaries.length ? boundaries : [0, -1];
	const { posts } = await wp_query(wp, { post_type: 'et_pb_layout', post_status: '', posts_per_page: limit_to, offset: start_from, meta_query, tax_query });
	const templates: LibraryTemplate[] = [];
	for (const post of posts) {
		const module_type = layout_type === 'module' ? String(await get_post_meta(wp, post.ID, '_et_pb_module_type')) : '';
		if (module_type !== '') throw new Error(`Divi's Library items of a module type (${module_type}: et_pb_is_allowed, the module's icon) are not ported yet.`);
		const terms = async (taxonomy: string) => (await get_the_terms(wp, [post.ID], taxonomy)).get(post.ID) ?? [];
		const categories = (await terms('layout_category')).map(t => esc_html(t.slug));
		const scope = (await terms('scope'))[0]?.slug ?? 'non_global';
		const row_layout = layout_type === 'row' ? String(await get_post_meta(wp, post.ID, '_et_pb_row_layout')) : '';
		const layouts_type = layout_type === 'layout' ? ((await get_post_meta(wp, post.ID, '_et_pb_predefined_layout')) === 'on' ? 'predefined' : 'library') : '';
		const applicability = layout_type === 'layout' ? String(await get_post_meta(wp, post.ID, '_et_pb_layout_applicability')) : '';
		if (layout_type === 'module' && is_global !== 'false' && await get_post_meta(wp, post.ID, '_et_pb_excluded_global_options')) {
			throw new Error("Divi's Library: a global module's unsynced options are not ported yet.");
		}
		templates.push(new Map<string, PhpValue>([
			['ID', post.ID], ['title', esc_html(post.post_title)], ['shortcode', post.post_content], ['is_global', esc_html(scope)], ['layout_type', esc_html(layout_type)],
			['applicability', esc_html(applicability)], ['layouts_type', esc_html(layouts_type)], ['module_type', esc_html(module_type)], ['categories', categories],
			['row_layout', esc_html(row_layout)], ['unsynced_options', []],
		]));
	}
	return templates;
}

// @ports wp-includes/post.php wp_set_post_terms 7.2 (any taxonomy: a string is a comma-separated list, a hierarchical taxonomy's
// values are term ids; an unregistered taxonomy is skipped, as its WP_Error is)
export async function wp_set_post_terms_any(wp: WP, post_id: number, terms: PhpValue | number[], taxonomy: string, append = false) {
	const tax = get_taxonomy(wp, taxonomy);
	if (!tax) return;
	let list: (number | string)[] = !terms || (Array.isArray(terms) && !terms.length) ? []
		: Array.isArray(terms) ? terms.map(t => (typeof t === 'number' ? t : String(t)))
			: typeof terms === 'object' ? Object.values(terms).map(String) : String(terms).replace(/^[ \n\t\r\0\x0B,]+|[ \n\t\r\0\x0B,]+$/g, '').split(',');
	if (tax.hierarchical) list = [...new Set(list.map(t => (typeof t === 'number' ? t : parseInt(t, 10) || 0)))];
	await wp_set_object_terms(wp, post_id, list, taxonomy, append);
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_create_layout 4.27.6
export async function et_pb_create_layout(wp: WP, name: string, content: string, meta: [string, string][] = [], tax_input: [string, PhpValue | number[]][] = [], new_category = '', new_tag = '', post_status = 'publish'): Promise<number | undefined> {
	const layout_id = await wp_insert_post(wp, { post_title: sanitize_text_field(name), post_content: content, post_status, post_type: 'et_pb_layout' });
	for (const [key, value] of meta) await add_post_meta(wp, layout_id, key, sanitize_text_field(value));
	const tax = new Map(tax_input);
	for (const [names, taxonomy] of [[new_category, 'layout_category'], [new_tag, 'layout_tag']] as const) {
		if (names === '') continue;
		for (const term_name of names.split(',')) { // multiple terms could be provided
			const made = await wp_insert_term(wp, term_name, taxonomy);
			if (!('error' in made)) tax.set(taxonomy, [...((tax.get(taxonomy) as number[] | undefined) ?? []), made.term_id]);
		}
	}
	if (!tax.size) return undefined;
	for (const [taxonomy, terms] of tax) await wp_set_post_terms_any(wp, layout_id, terms, taxonomy);
	return layout_id;
}

export type SubmitLayoutArgs = {
	layout_type: string; layout_selected_cats: string; layout_selected_tags?: string; built_for_post_type: string; layout_new_cat: string; layout_new_tag: string;
	columns_layout: string; module_type: string; layout_scope: string; layout_location?: string; module_width: string; layout_content: string; layout_name: string;
};
// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_submit_layout 4.27.6
export async function et_pb_submit_layout(wp: WP, args: SubmitLayoutArgs): Promise<string> {
	const ids = (list: string | undefined) => (list ? list.split(',').map(v => parseInt(v, 10) || 0) : []);
	const meta: [string, string][] = [];
	if (args.layout_type === 'row' && args.columns_layout !== '0') meta.push(['_et_pb_row_layout', args.columns_layout]);
	if (args.layout_type === 'module') {
		meta.push(['_et_pb_module_type', args.module_type]);
		if (args.layout_scope === 'global') meta.push(['_et_pb_excluded_global_options', '[]']); // unsynced options: none for a new module
	}
	meta.push(['_et_pb_built_for_post_type', args.built_for_post_type]);
	const tax_input: [string, PhpValue | number[]][] = [
		['scope', args.layout_scope], ['layout_type', args.layout_type], ['module_width', args.module_width],
		['layout_category', ids(args.layout_selected_cats)], ['layout_tag', ids(args.layout_selected_tags)], ['layout_location', sanitize_text_field(args.layout_location ?? 'local')],
	];
	const id = await et_pb_create_layout(wp, args.layout_name, args.layout_content, meta, tax_input, args.layout_new_cat, args.layout_new_tag);
	// esc_url_raw( get_edit_post_link() ): the display link, its &amp; kept
	return php_json(new Map<string, PhpValue>([['post_id', Number(id) || 0], ['edit_link', get_edit_post_link(wp, Number(id) || 0)]]));
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_add_new_layout 4.27.6 (the Divi Library list's "Add New Layout"
// modal: its fields as JSON in et_layout_options; the answer is the new layout's id and edit link)
add_action('wp_ajax_et_pb_add_new_layout', 'et_pb_add_new_layout', async (wp: WP, r: ThemeAjaxRequest) => {
	const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
	if (!wp_verify_nonce(wp, str(r.post.et_admin_load_nonce) || null, 'et_admin_load_nonce')) return ajax_die(r, '-1');
	if (!(await current_user_can(wp, 'edit_posts'))) return ajax_die(r, '-1');
	const fields_data = str(r.post.et_layout_options).trim();
	if (!fields_data) return ajax_die(r, '');
	let fields: { field_id: string; field_val: PhpValue }[] = [];
	try { fields = JSON.parse(fields_data.replaceAll('\\', '')) ?? []; } catch { fields = []; } // str_replace( '\\', '', … ): every backslash goes
	const data = new Map<string, string>();
	for (const field of Array.isArray(fields) ? fields : []) data.set(String(field.field_id), str(field.field_val));
	if (!data.size) return ajax_die(r, '');
	const get = (key: string, fallback: string) => sanitize_text_field(data.get(key) ?? fallback); // et_()->array_get_sanitized()
	const set = (key: string, fallback: string) => (data.get(key) && data.get(key) !== '0' ? sanitize_text_field(data.get(key)!) : fallback); // ! empty()
	let layout_type = get('new_template_type', 'layout');
	const is_global = layout_type !== 'layout' && (data.get('et_pb_template_global') ?? 'not_global') === 'global'; // layouts are never global
	const args: SubmitLayoutArgs = {
		layout_type, layout_selected_cats: set('selected_cats', ''), layout_selected_tags: set('selected_tags', ''), built_for_post_type: set('et_builder_layout_built_for_post_type', 'page'),
		layout_new_cat: set('et_pb_new_cat_name', ''), layout_new_tag: set('et_pb_new_tag_name', ''), columns_layout: set('et_columns_layout', '0'), module_type: set('et_module_type', 'et_pb_unknown'),
		layout_scope: is_global ? 'global' : 'not_global', layout_location: get('et_pb_template_cloud', 'local'), module_width: 'regular',
		layout_content: data.get('template_shortcode') && data.get('template_shortcode') !== '0' ? data.get('template_shortcode')! : '', layout_name: set('et_pb_new_template_name', ''),
	};
	// the new layout's first shortcode
	const initial: Record<string, [string, Partial<SubmitLayoutArgs>?]> = {
		row: ['[et_pb_row template_type="row"][/et_pb_row]'],
		section: ['[et_pb_section template_type="section"][et_pb_row][/et_pb_row][/et_pb_section]'],
		module: ['[et_pb_module_placeholder selected_tabs="all"]'],
		fullwidth_module: ['[et_pb_fullwidth_module_placeholder selected_tabs="all"]', { module_width: 'fullwidth', layout_type: 'module' }],
		fullwidth_section: ['[et_pb_section template_type="section" fullwidth="on"][/et_pb_section]', { layout_type: 'section' }],
		specialty_section: ['[et_pb_section template_type="section" specialty="on" skip_module="true" specialty_placeholder="true"][/et_pb_section]', { layout_type: 'section' }],
	};
	if (initial[layout_type]) { args.layout_content = initial[layout_type][0]; Object.assign(args, initial[layout_type][1] ?? {}); layout_type = args.layout_type; }
	const { apply_filters } = await import('../../../../../wp-includes/plugin');
	return ajax_die(r, await et_pb_submit_layout(wp, await apply_filters(wp, 'et_pb_new_layout_args', args)));
}, 10, THEME);
// ---- The Visual Builder's autosave (heartbeat) ----

type HeartbeatData = Record<string, PhpValue>;
const hb_rec = (v: PhpValue | undefined): HeartbeatData => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const hb_str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
// A request cookie's value ($_COOKIE).
const cookie_of = (wp: WP, name: string) => {
	for (const part of (wp.req.headers.get('cookie') ?? '').split(/;\s*/)) {
		const i = part.indexOf('=');
		if (i > 0 && decodeURIComponent(part.slice(0, i)) === name) return decodeURIComponent(part.slice(i + 1));
	}
	return '';
};

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_autosave 4.27.6 (the author's own unlocked draft is updated, else the
// user's autosave revision; edit_post's other fields are not posted by the Visual Builder)
async function et_fb_autosave(wp: WP, post_data: HeartbeatData): Promise<number | Error> {
	const { get_post: post_of, wp_check_post_lock, wp_update_post, wp_save_post_revision, wp_get_post_autosave, wp_delete_post_revision } = await import('../../../../../wp-includes/post');
	// (imported here: functions.ts adds hooks when it loads, after this file)
	const { et_fb_current_user_can_save, et_fb_process_to_shortcode } = await import('./functions');
	const { wp_verify_nonce } = await import('../../../../../wp-includes/pluggable');
	const { sanitize_text_field } = await import('../../../../../wp-includes/formatting');
	const post_id = Math.trunc(Number(hb_str(post_data.post_id))) || 0;
	if (!wp_verify_nonce(wp, hb_str(post_data.et_fb_autosave_nonce) || null, 'et_fb_autosave_nonce')) return new Error('Error while saving.');
	const post = await post_of(wp, post_id);
	if (!post || !(await et_fb_current_user_can_save(wp, post_id))) return new Error('Sorry, you are not allowed to edit this item.');
	// (the heartbeat's data is unslashed already: no stripslashes() needed, as in PHP)
	const shortcode_data = JSON.parse(hb_str(post_data.content) || 'null') as PhpValue;
	const content = await et_fb_process_to_shortcode(wp, shortcode_data, { post_type: sanitize_text_field(hb_str(post_data.post_type)) });
	const status = post.post_status === 'auto-draft' ? 'draft' : post.post_status;
	if (hb_str(post_data.post_title) !== '' || hb_str(post_data.excerpt) !== '') throw new Error("BINA's Visual Builder autosave of other post fields (edit_post) is not ported yet.");
	if (!(await wp_check_post_lock(wp, post.ID)) && wp.user?.ID === post.post_author && (post.post_status === 'auto-draft' || post.post_status === 'draft')) {
		// edit_post( wp_slash( $post_data ) ): the draft itself.
		await wp_update_post(wp, post.ID, { post_content: content, post_status: status }, true);
		return post.ID;
	}
	// wp_create_post_autosave(): one per user, replaced (the same content as the post: no new autosave, the old one deleted).
	const old = await wp_get_post_autosave(wp, post.ID, wp.user?.ID ?? 0);
	const ws = (v: string) => v.replace(/\s+/g, ' ');
	if (old) await wp_delete_post_revision(wp, old.ID);
	if (ws(content) === ws(post.post_content)) return 0;
	return (await wp_save_post_revision(wp, post.ID, true, { post_content: content })) ?? 0;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_autosave_builder_settings 4.27.6 (A/B testing keys throw)
async function et_pb_autosave_builder_settings(wp: WP, post_id: number, builder_settings: HeartbeatData): Promise<boolean> {
	if (!Object.keys(builder_settings).length) return false;
	if ('et_pb_use_ab_testing' in builder_settings || 'et_pb_ab_subjects' in builder_settings) throw new Error("BINA's A/B testing settings autosave is not ported yet.");
	const { update_post_meta } = await import('../../../../../wp-includes/post');
	const key = `_et_builder_settings_autosave_${wp.user?.ID ?? 0}`;
	const saved = await get_post_meta(wp, post_id, key);
	// wp_parse_args( new, saved ): the saved keys first, the new values over them, new keys last.
	const merged = saved && typeof saved === 'object' && !Array.isArray(saved) ? { ...saved, ...builder_settings } : builder_settings;
	await update_post_meta(wp, post_id, key, merged);
	return true;
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_heartbeat_autosave 4.27.6
add_filter('heartbeat_received', 'et_fb_heartbeat_autosave', async (wp: WP, response: HeartbeatData, data: HeartbeatData, _screen_id: string, post_fields: HeartbeatData = {}) => {
	const { current_user_can, can_post } = await import('../../../../../wp-includes/capabilities');
	if (!(await current_user_can(wp, 'edit_posts'))) return response;
	const autosave = hb_rec(data.et_fb_autosave);
	if (!Object.keys(autosave).length) return response;
	const post_id = Math.abs(parseInt(hb_str(autosave.post_id), 10) || 0);
	const post = post_id ? await get_post(wp, post_id) : null;
	if (!post || !(await can_post(wp, post, 'edit'))) return response;
	const et = hb_rec(data.et);
	const has_focus = hb_str(post_fields.has_focus) === 'true'; // $_POST['has_focus']
	const force_autosave = hb_str(et.force_autosave) === 'true';
	const editor_1 = hb_str(et.built_by) === 'fb' ? 'fb' : 'bb';
	const editor_2 = editor_1 === 'fb' ? 'bb' : 'fb';
	const autosavable = !!cookie_of(wp, `et-editing-post-${post_id}-${editor_1}`) && !cookie_of(wp, `et-editor-available-post-${post_id}-${editor_2}`);
	if (!has_focus && !force_autosave && !autosavable) {
		response.et_fb_autosave = { success: false, message: 'Not saved, editor out of focus' };
		return response;
	}
	const saved = await et_fb_autosave(wp, autosave);
	const builder_settings = hb_rec(autosave.builder_settings);
	if (!(saved instanceof Error) && Object.keys(builder_settings).length) {
		response.et_pb_autosave_builder_settings = { success: await et_pb_autosave_builder_settings(wp, post_id, builder_settings), message: 'Builder settings synced' };
	}
	if (saved instanceof Error) response.et_fb_autosave = { success: false, message: saved.message };
	else if (!saved) response.et_fb_autosave = { success: false, message: 'Error while saving.' };
	else {
		const { current_time_mysql, mysql2date } = await import('../../../../../wp-includes/functions');
		const offset = Number(wp.options.get('gmt_offset') ?? 0) || 0;
		response.et_fb_autosave = { success: true, message: `Draft saved at ${mysql2date('g:i:s a', current_time_mysql(offset))}.` };
	}
	return response;
}, 499, THEME);

// ---- Global colors ----

type GlobalColor = { color?: string; active?: string; replaced_with?: string };
type GlobalColors = Record<string, GlobalColor>;
const global_colors_cache = new WeakMap<WP, GlobalColors | false>();
const as_colors = (v: PhpValue): GlobalColors | false => (v && typeof v === 'object' && !Array.isArray(v) ? v as unknown as GlobalColors : false);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_all_global_colors 4.27.6
export async function et_builder_get_all_global_colors(wp: WP, include_customizer = false): Promise<GlobalColors | false> {
	if (!include_customizer) return as_colors(await et_get_option(wp, 'et_global_colors'));
	const color = async (name: string, d: string) => String(await et_get_option(wp, name, d));
	const saved = { ...(as_colors(await et_get_option(wp, 'et_global_colors')) || {}) };
	// Remove customizer global colors if exist for any reason.
	for (const key of ['gcid-primary-color', 'gcid-secondary-color', 'gcid-heading-color', 'gcid-body-color']) delete saved[key];
	return {
		'gcid-primary-color': { color: await color('accent_color', '#2ea3f2'), active: 'yes' },
		'gcid-secondary-color': { color: await color('secondary_accent_color', '#2ea3f2'), active: 'yes' },
		'gcid-heading-color': { color: await color('header_color', '#666666'), active: 'yes' },
		'gcid-body-color': { color: await color('font_color', '#666666'), active: 'yes' },
		...saved,
	};
}

// The global colors with the Customizer's, read once per request (the module renders read them synchronously after).
export async function load_global_colors(wp: WP) {
	if (!global_colors_cache.has(wp)) global_colors_cache.set(wp, await et_builder_get_all_global_colors(wp, true));
}
export function global_colors(wp: WP): GlobalColors | false {
	const colors = global_colors_cache.get(wp);
	if (colors === undefined) throw new Error('load_global_colors() first');
	return colors;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_global_color_info 4.27.6
export function et_builder_get_global_color_info(wp: WP, color_id: string): GlobalColor | null {
	const colors = global_colors(wp);
	if (!colors || !Object.keys(colors).length || !(color_id in colors)) return null;
	// if replaced value exists, return color info with that replaced id.
	const replaced = colors[color_id]?.replaced_with;
	if (replaced !== undefined && replaced !== null) return colors[replaced] ?? null;
	return colors[color_id];
}

// A value's global color ids replaced by their colors (substrings: gradient stops hold several), as process_global_colors() and
// ET_Builder_Module_Helper_Background::get_color_value() do.
export function replace_global_colors(wp: WP, value: string): string {
	const colors = global_colors(wp);
	if (!colors) return value;
	for (const [gcid, details] of Object.entries(colors)) if (value.includes(gcid)) value = value.replaceAll(gcid, String(details?.color ?? ''));
	return value;
}

// @ports wp-content/themes/Divi/includes/builder/compat/early.php et_builder_on_wp 4.27.6
// @ports wp-content/themes/Divi/includes/builder/compat/early.php et_builder_set_loading_attr_threshold_by_atf_content 4.27.6
// The page's lazy loading threshold: the count of images above the fold the dynamic assets saved (more than one), else WordPress's.
add_action('wp', 'et_builder_on_wp', async (wp: WP) => {
	const post = wp.globals.post;
	if (!post) return;
	const post_threshold = Math.abs(Math.trunc(Number(await get_post_meta(wp, post.ID, '_et_builder_dynamic_assets_loading_attr_threshold'))) || 0); // absint()
	if (post_threshold > 1) wp.globals.omit_loading_attr_threshold = post_threshold;
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_multiply_value_has_unit 4.27.6
// A value with its unit multiplied ("24px" x 0.5: "12px"); min_value false: any number, else the min_value when the number is not above it.
export function et_builder_multiply_value_has_unit(value: string, multiplier: number, min_value: number | false = false): string {
	const number = Number(/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(value)?.[0] ?? 0); // (float) $value
	// (a float as PHP prints it: precision 14)
	const php_float_string = (n: number) => (!Number.isFinite(n) ? '0' : Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(14))));
	const unit = value.replaceAll(php_float_string(number), '');
	const should_calculate = min_value === false || min_value < number;
	const product = should_calculate ? number * multiplier : min_value;
	return php_float_string(product) + unit;
}
