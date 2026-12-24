// ← wp-content/themes/Divi/onboarding/onboarding.php (and onboarding/functions.php): Divi's Dashboard (admin.php?page=et_onboarding,
// the first item of the Divi menu), reduced: the page as the reference prints it with no Elegant Themes account and no
// network for Divi's API. The page is <div id="et-onboarding"></div> and the onboarding app's bundle; what the Theme Builder
// adds to it (et_theme_builder_enqueue_scripts: the Theme Builder, Library, Cloud and AI apps' data) and the app's strings
// come from a reference dump (npm run upstream divi-dashboard -> onboarding/dashboard.json). The ajax the app fires on load
// reads local state (post counts, the onboarding's pages) or, for the account status, answers as the reference does when
// Elegant Themes cannot be reached. Nothing here calls home.
import type { PhpValue } from '../../../../php';
import type { ThemeAjaxRequest } from '../../../../wp-admin/admin-ajax';
import { add_submenu_page } from '../../../../wp-admin/includes/plugin';
import { wp_add_inline_script, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { sanitize_text_field } from '../../../../wp-includes/formatting';
import { delete_transient, get_option, get_transient, set_transient } from '../../../../wp-includes/option';
import { wp_create_nonce } from '../../../../wp-includes/pluggable';
import { add_action } from '../../../../wp-includes/plugin';
import { admin_url, type WP } from '../../../../wp-settings';
import { brand_theme_on } from '../../../../brand';
import { et_get_option, php_empty } from '../epanel/custom_functions';
import { apply_dumped_assets, fill_dumped, type DumpedAssets } from '../core/dumped-assets';
import { et_core_get_et_account, et_core_load_main_fonts, et_core_security_check, ET_CORE_VERSION, wp_send_json_error, wp_send_json_success } from '../core/functions';
import { et_pb_is_allowed } from '../includes/builder/core';
import { not_ported, THEME } from '../theme';
import dump from './dashboard.json' with { type: 'json' };

// What the reference dump holds (dashboard.json).
export type DashboardDump = {
	version: string; hook: string;
	i18n: { dashboard: Record<string, string>; result: Record<string, string> };
	react: DumpedAssets; load: DumpedAssets; theme_builder: DumpedAssets; theme_builder_inputs: Record<string, PhpValue>;
	footer: [priority: number, callback: string, html: string][]; hooks_added: Record<string, unknown>; admin_enqueue_scripts: string[];
};
export const DASHBOARD = dump as unknown as DashboardDump;
export const dashboard_dumped = () => {
	if (!DASHBOARD.version) throw new Error("BINA's Divi Dashboard is not dumped yet (npm run upstream divi-dashboard).");
};

const ONBOARDING_PAGE = 'divi_page_et_onboarding'; // add_submenu_page( 'et_divi_options', …, 'et_onboarding' )'s page hook
const template_directory_uri = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi`;
const ET_ONBOARDING_URI = (wp: WP) => `${template_directory_uri(wp)}/onboarding`;
const ET_COMMON_URL = (wp: WP) => `${template_directory_uri(wp)}/common/`; // with its slash: "{$common_scripts}" = ET_COMMON_URL . '/scripts'
const ET_BUILDER_PRODUCT_VERSION = '4.27.6';
// home_url() / get_bloginfo( 'url' ): the home option as it is (no trailing slash).
const home = (wp: WP) => (wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '');
// is_ssl() ? admin_url( 'admin-ajax.php' ) : admin_url( 'admin-ajax.php', 'http' )
const ajaxurl = (wp: WP) => (wp.url.protocol === 'https:' ? admin_url(wp, 'admin-ajax.php') : admin_url(wp, 'admin-ajax.php').replace(/^https:/, 'http:'));
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_et_onboarding_page 4.27.6
export const et_builder_is_et_onboarding_page = (wp: WP) => wp.url.pathname.startsWith('/wp-admin/') && wp.url.searchParams.get('page') === 'et_onboarding';

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::show_onboarding_notice_bubbles 4.27.6
export async function show_onboarding_notice_bubbles(wp: WP): Promise<number> {
	const api_key_status = await get_option(wp, 'et_account_api_key_status', false);
	const account_status = await get_option(wp, 'et_account_status', 'not_active');
	const options = (await get_option(wp, 'et_automatic_updates_options', [])) as Record<string, string> | [];
	if (!options || (Array.isArray(options) ? !options.length : !Object.keys(options).length) || (options as Record<string, string>).username === '') return 1;
	if (['expired', 'not_found'].includes(String(account_status))) return 1;
	if (api_key_status && ['not_active', 'deactivated', 'invalid'].includes(String(api_key_status))) return 1;
	return 0;
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::add_admin_submenu_item 4.27.6
// With the theme's branding on (src/brand.ts) the Dashboard is left out: it is about the vendor's licence and account.
export async function add_admin_submenu_item(wp: WP) {
	if (brand_theme_on(wp)) return;
	const bubbles = await show_onboarding_notice_bubbles(wp);
	return add_submenu_page(wp, 'et_divi_options', 'Dashboard', bubbles === 0 ? 'Dashboard' : `Dashboard <span class="awaiting-mod">${bubbles}</span>`,
		'manage_options', 'et_onboarding', onboarding_page, 0);
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::get_onboarding_helpers 4.27.6 (no WooCommerce; the
// i18n arrays from dashboard.json)
async function get_onboarding_helpers(wp: WP): Promise<Record<string, unknown>> {
	const n = (action: string) => wp_create_nonce(wp, action);
	return {
		i18n: DASHBOARD.i18n,
		ai_permission: await et_pb_is_allowed(wp, 'divi_ai'),
		ajaxurl: ajaxurl(wp), // given twice there: the second value, in the first one's place
		et_account: await et_core_get_et_account(wp),
		ai_server_url: 'https://ai.elegantthemes.com/api/v1',
		adminUrl: admin_url(wp),
		product_version: ET_BUILDER_PRODUCT_VERSION,
		enable_divi5_updates: await et_get_option(wp, 'et_enable_divi5_updates', 'off'),
		onboarding_url: ET_ONBOARDING_URI(wp),
		images_uri: `${ET_ONBOARDING_URI(wp)}/images/`,
		is_woocommerce_active: false,
		is_woocommerce_installed: false,
		site_info: {
			site_logo: await et_get_option(wp, 'divi_logo'),
			site_title: wp.options.get('blogname') ?? '',
			site_tagline: wp.options.get('blogdescription') ?? '',
			site_domain: home(wp),
			site_description: await et_get_option(wp, 'et_ai_layout_site_description'), // wp_unslash(): et_get_option's values carry no slashes here
		},
		nonces: {
			et_onboarding_overview_status: n('et_onboarding_overview_status'),
			et_onboarding_account_status: n('et_onboarding_account_status'),
			et_onboarding_result_list: n('et_onboarding_result_list'),
			et_onboarding_result_delete_page: n('et_onboarding_result_delete_page'),
			et_onboarding_nonce: n('et_onboarding-nonce'),
			updates: n('updates'),
			et_onboarding_create_menu_with_pages: n('et_onboarding_create_menu_with_pages'),
			et_onboarding_update_site_info: n('et_onboarding_update_site_info'),
			et_onboarding_upload_layout_image: n('et_onboarding_upload_layout_image'),
			et_onboarding_create_page: n('et_onboarding_create_page'),
			et_onboarding_update_et_account: n('et_onboarding_update_et_account'),
			et_onboarding_result_delete_menu: n('et_onboarding_result_delete_menu'),
			et_onboarding_result_delete_theme_builder_layout: n('et_onboarding_result_delete_theme_builder_layout'),
			et_onboarding_restore_pre_generation_state: n('et_onboarding_restore_pre_generation_state'),
			et_onboarding_clear_flag_meta: n('et_onboarding_clear_flag_meta'),
			et_onboarding_update_customizer: n('et_onboarding_update_customizer'),
			et_onboarding_activate_plugin: n('et_onboarding_activate_plugin'),
			et_onboarding_publish_new_pages: n('et_onboarding_publish_new_pages'),
			et_onboarding_is_woocommerce_installed: n('et_onboarding_is_woocommerce_installed'),
			et_onboarding_is_woocommerce_active: n('et_onboarding_is_woocommerce_active'),
			et_onboarding_enable_divi5_updates: n('et_onboarding_enable_divi5_updates'),
			et_onboarding_disable_divi5_updates: n('et_onboarding_disable_divi5_updates'),
		},
		current_site_url: home(wp),
		permissions: { et_onboarding_quick_sites: (await et_pb_is_allowed(wp, 'et_onboarding_quick_sites')) ? '1' : '0' },
	};
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::load_js 4.27.6 (on load-divi_page_et_onboarding; the
// theme's build exists, no ET_DEBUG; et_fb_enqueue_react's swap of WordPress's React for Divi's from dashboard.json)
async function load_js(wp: WP) {
	dashboard_dumped();
	et_core_load_main_fonts(wp);
	const { wp_enqueue_media } = await import('../../../../wp-includes/media');
	await wp_enqueue_media(wp);
	const { portability_assets } = await import('../core/components/Portability'); // (a module with its own hooks: not loaded earlier than before)
	portability_assets(wp); // et_core_portability_load( 'et_builder' )->assets()
	const build_dir_uri = `${ET_ONBOARDING_URI(wp)}/build`;
	wp_register_style(wp, 'et-onboarding-styles', `${build_dir_uri}/et-onboarding.bundle.css`, [], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-onboarding-styles');
	wp_register_script(wp, 'es6-promise', `${ET_COMMON_URL(wp)}/scripts/es6-promise.auto.min.js`, [], '4.2.2', true);
	wp_enqueue_script(wp, 'es6-promise');
	apply_dumped_assets(wp, DASHBOARD.react); // et_fb_enqueue_react()
	wp_register_script(wp, 'et-onboarding', `${build_dir_uri}/et-onboarding.bundle.js`, ['jquery', 'react', 'react-dom', 'es6-promise', 'wp-color-picker'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-onboarding');
	wp_add_inline_script(wp, 'et-onboarding', '_.noConflict(); _.noConflict();', 'after');
	wp_localize_script(wp, 'et-onboarding', 'et_onboarding_data', await get_onboarding_helpers(wp));
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::onboarding_page 4.27.6
// @ports wp-admin/admin.php 7.2 (the page hook's callback between admin-header.php and admin-footer.php)
async function onboarding_page(wp: WP): Promise<Response> {
	dashboard_dumped();
	const { admin_page } = await import('../../../../wp-admin/admin-header');
	const { wp_print_media_templates } = await import('../../../../wp-includes/media');
	return admin_page(wp, {
		title: 'Dashboard', hook_suffix: ONBOARDING_PAGE, screen_id: ONBOARDING_PAGE, parent_file: 'et_divi_options', submenu_file: 'et_onboarding',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' },
		load: () => load_js(wp),
		body: '\t\t<div id="et-onboarding"></div>\n\t\t',
		// admin_footer callbacks added while the page was made (dashboard.json: load_js's, then the Theme Builder's), by priority,
		// then as added; wp_print_media_templates (wp_enqueue_media in load_js) prints ours
		// (the et_builder portability's hooks, which wp-cli's run adds because it always loads the builder, are not on this page)
		late: async () => (DASHBOARD.footer.some(f => f[1] === 'wp_print_media_templates') ? DASHBOARD.footer : [[10, 'wp_print_media_templates', ''] as const, ...DASHBOARD.footer])
			.filter(([, name]) => !name.startsWith('ET_Core_Portability::'))
			.map(([p, name, h], i) => ({ p, i, h: name === 'wp_print_media_templates' ? wp_print_media_templates(wp) : fill_dumped(wp, h) }))
			.sort((a, b) => a.p - b.p || a.i - b.i).map(x => x.h).join(''),
	});
}

// ---- Ajax ----

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::get_post_count 4.27.6
// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::_get_meta_query 4.27.6 (as WP_Meta_Query joins it:
// COUNT(*) over the join, no DISTINCT)
async function get_post_count(wp: WP, post_type: string, use_meta: boolean): Promise<number> {
	const unused = post_type === 'et_template';
	const sql = 'SELECT COUNT(*) AS n FROM wp_posts'
		+ (use_meta ? ' INNER JOIN wp_postmeta ON (wp_posts.ID = wp_postmeta.post_id)' : '')
		+ (unused ? " LEFT JOIN wp_postmeta AS mt1 ON (wp_posts.ID = mt1.post_id AND mt1.meta_key = '_et_theme_builder_marked_as_unused')" : '')
		+ " WHERE wp_posts.post_type = ? AND wp_posts.post_status = 'publish'"
		+ (use_meta ? " AND wp_postmeta.meta_key = '_et_pb_use_builder' AND wp_postmeta.meta_value = 'on'" : '')
		+ (unused ? ' AND mt1.post_id IS NULL' : '');
	return (await wp.db.prepare(sql).bind(post_type).first<{ n: number }>())?.n ?? 0;
}
// et_core_security_check( $cap, $action, 'wp_nonce' ); et_core_die() (in ajax) when it fails.
const security = (wp: WP, r: ThemeAjaxRequest, cap: string, action: string) => et_core_security_check(wp, r, cap, action, 'wp_nonce');
const config_error = (r: ThemeAjaxRequest) => wp_send_json_error(r, { error: 'Configuration Error' });
const post_str = (r: ThemeAjaxRequest, k: string) => (typeof r.post[k] === 'string' ? (r.post[k] as string) : '');

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::get_overview_status 4.27.6 (et_core_cache_*: that cache
// lives for the request, so the count is made each time)
async function get_overview_status(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await security(wp, r, 'edit_posts', 'et_onboarding_overview_status'))) return config_error(r);
	const post_type = sanitize_text_field(post_str(r, 'post_type'));
	const use_meta = ['1', 'true', 'on', 'yes'].includes(post_str(r, 'use_meta').trim().toLowerCase()); // FILTER_VALIDATE_BOOLEAN
	if (!['post', 'page', 'et_template'].includes(post_type)) return wp_send_json_error(r);
	return wp_send_json_success(r, { [post_type]: await get_post_count(wp, post_type, use_meta) });
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::get_account_status 4.27.6 (the account data the transient
// keeps from an earlier check is answered; Elegant Themes is never asked: then the answer is the reference's when it cannot
// be reached, wp_send_json_error())
async function get_account_status(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await security(wp, r, 'manage_options', 'et_onboarding_account_status'))) return config_error(r);
	const username = sanitize_text_field(post_str(r, 'et_username'));
	const api_key = sanitize_text_field(post_str(r, 'et_api_key'));
	const force = r.post.et_force_update !== undefined ? sanitize_text_field(post_str(r, 'et_force_update')) : 'no';
	if (php_empty(username) || php_empty(api_key)) return wp_send_json_error(r);
	const cached = await get_transient(wp, 'et_onboarding_account_data');
	if (force === 'no' && !php_empty(cached)) {
		const c = cached as Record<string, PhpValue>;
		if (api_key === c?.api_key && username === c?.username) return wp_send_json_success(r, cached);
		await delete_transient(wp, 'et_onboarding_account_data');
	}
	if (force === 'yes') await delete_transient(wp, 'et_onboarding_account_data');
	return wp_send_json_error(r); // wp_remote_post( 'https://www.elegantthemes.com/api/api.php', … ): never made
}

// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::get_result_list 4.27.6 (WP_Query: published, by date
// ascending, every match)
async function get_result_list(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	if (!(await security(wp, r, 'edit_posts', 'et_onboarding_result_list'))) return config_error(r);
	const post_type = sanitize_text_field(post_str(r, 'post_type'));
	if (!['page', 'et_template'].includes(post_type)) return wp_send_json_error(r);
	const unused = post_type === 'et_template'
		? " AND NOT EXISTS (SELECT 1 FROM wp_postmeta u WHERE u.post_id = p.ID AND u.meta_key = '_et_theme_builder_marked_as_unused')" : '';
	const { results } = await wp.db.prepare(`SELECT p.* FROM wp_posts p WHERE p.post_type = ? AND p.post_status = 'publish'
		AND EXISTS (SELECT 1 FROM wp_postmeta m WHERE m.post_id = p.ID AND m.meta_key = '_et_onboarding_created' AND m.meta_value = '1')${unused}
		ORDER BY p.post_date ASC`).bind(post_type).all();
	const { get_permalink } = await import('../../../../wp-includes/link-template');
	const { apply_the_title } = await import('../../../../wp-includes/post-template');
	return wp_send_json_success(r, results.map(p => {
		const row = p as unknown as Parameters<typeof get_permalink>[1];
		return { id: row.ID, title: apply_the_title(String((p as Record<string, unknown>).post_title)), url: get_permalink(wp, row) };
	}));
}

// ---- After an activation: the Dashboard ----

// @ports wp-content/themes/Divi/functions.php onboarding_scripts 4.27.6 (after_setup_theme)
// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::init_hooks 4.27.6 (the ajax the Dashboard fires on load;
// the rest of its ajax and the Role Editor option come with what uses them; the redirect after an activation is below)
export function onboarding_scripts() {
	add_action('wp_ajax_et_onboarding_get_overview_status', 'ET_Onboarding::get_overview_status', get_overview_status, 10, THEME);
	add_action('wp_ajax_et_onboarding_get_account_status', 'ET_Onboarding::get_account_status', get_account_status, 10, THEME);
	add_action('wp_ajax_et_onboarding_get_result_list', 'ET_Onboarding::get_result_list', get_result_list, 10, THEME);
}

// @ports wp-content/themes/Divi/onboarding/functions.php et_onboarding_trigger_redirect 4.27.6 (after_switch_theme; functions.php adds it
// as it loads, so it is the first of Divi's callbacks there)
// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::redirect_to_onboarding_page 4.27.6
// The request that finishes an activation goes on to Divi's Dashboard and exits: the after_switch_theme callbacks after it, the
// rest of check_theme_switched (theme_switched stays set) and of the request do not run, so the next request finishes the switch.
// The transient is stored as '1', which reads back as a string (no object cache): that next request deletes it.
add_action('after_switch_theme', 'et_onboarding_trigger_redirect', async (wp: WP) => {
	if (wp.options.get('stylesheet') !== 'Divi') return;
	const redirected = await get_transient(wp, 'et_onboarding_redirect_done');
	if (typeof redirected !== 'boolean') await delete_transient(wp, 'et_onboarding_redirect_done');
	if (redirected) return;
	await set_transient(wp, 'et_onboarding_redirect_done', true, 86400); // DAY_IN_SECONDS
	const { WP_Exit } = await import('../../../../wp-includes/functions'); // (dynamic: this file loads early)
	throw new WP_Exit(new Response(null, { status: 302, headers: { 'X-Redirect-By': 'WordPress', Location: admin_url(wp, brand_theme_on(wp) ? 'admin.php?page=et_divi_options' : 'admin.php?page=et_onboarding&content=disabled') } }));
}, 10, THEME);

// @ports wp-content/themes/Divi/onboarding/functions.php et_onboarding_remove_transients 4.27.6 (switch_theme, with Divi's code)
// @ports wp-content/themes/Divi/onboarding/onboarding.php ET_Onboarding::remove_transients 4.27.6
add_action('switch_theme', 'et_onboarding_remove_transients', (wp: WP) => delete_transient(wp, 'et_onboarding_redirect_done'), 10, THEME);
