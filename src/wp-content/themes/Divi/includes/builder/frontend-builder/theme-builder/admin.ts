// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php: the Theme Builder's admin page
// (Divi → Theme Builder, admin.php?page=et_theme_builder): its menu item, its import/export dialog, its scripts (the prebuilt
// theme-builder.js app and its data blob, et_theme_builder_bundle) and the page (the app's mount point), and what it adds to
// Divi's Dashboard. What the reference registers for the app comes from theme-builder.json (npm run upstream theme-builder) and,
// on the Dashboard, dashboard.json; the blob's per-request values (the templates, the user's role settings, the Elegant Themes
// account) are made here, from the site's posts (theme-builder.ts). The ajax actions are api.php's (api.ts, loaded when one runs).
import type { WP } from '../../../../../../../wp-settings';
import type { ThemeAjaxRequest } from '../../../../../../../wp-admin/admin-ajax';
import { admin_page } from '../../../../../../../wp-admin/admin-header';
import { add_submenu_page } from '../../../../../../../wp-admin/includes/plugin';
import { current_user_can } from '../../../../../../../wp-includes/capabilities';
import { wp_enqueue_script, wp_enqueue_style, wp_register_script, wp_register_style } from '../../../../../../../wp-includes/class-wp-scripts';
import { wp_enqueue_media, wp_print_media_templates } from '../../../../../../../wp-includes/media';
import { get_option } from '../../../../../../../wp-includes/option';
import { add_action, add_filter } from '../../../../../../../wp-includes/plugin';
import { get_user_role } from '../../../../../../../wp-includes/user';
import type { PhpValue } from '../../../../../../../php';
import { apply_dumped_assets, fill_dumped, fill_values, localized_json, type DumpedAssets } from '../../../../core/dumped-assets';
import { et_core_get_et_account } from '../../../../core/functions';
import { et_get_option } from '../../../../epanel/custom_functions';
import { DASHBOARD, dashboard_dumped, et_builder_is_et_onboarding_page } from '../../../../onboarding/onboarding';
import { THEME } from '../../../../theme';
import { et_pb_is_allowed } from '../../core';
import { tb_dump } from './dump';
import {
	et_theme_builder_get_template_settings_options_for_preloading, et_theme_builder_get_terms, et_theme_builder_get_theme_builder_post_id,
	et_theme_builder_get_theme_builder_templates,
} from './theme-builder';

const TB_PAGE = 'divi_page_et_theme_builder'; // the page hook of add_submenu_page( 'et_divi_options', …, 'et_theme_builder' )
const ET_BUILDER_URI = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/includes/builder`;
const ET_BUILDER_VERSION = '4.27.6';
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_tb_admin_screen 4.27.6
const et_builder_is_tb_admin_screen = (wp: WP) => wp.url.pathname === '/wp-admin/admin.php' && wp.url.searchParams.get('page') === 'et_theme_builder';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_add_admin_page 4.27.6
export async function et_theme_builder_add_admin_page(wp: WP, parent: string) {
	if (!(await et_pb_is_allowed(wp, 'theme_builder')) || !(await current_user_can(wp, 'edit_theme_options')) || !(await current_user_can(wp, 'edit_others_posts'))) return;
	await add_submenu_page(wp, parent, 'Theme Builder', 'Theme Builder', 'edit_others_posts', 'et_theme_builder', et_theme_builder_admin_page);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_admin_page 4.27.6
// @ports wp-admin/admin.php 7.2 (the page hook's callback, printed between admin-header.php and admin-footer.php)
// @ports wp-admin/includes/plugin.php get_admin_page_title 7.2 (the Theme Builder submenu item's title)
// The library item editor is the same page (?tb_template=, ?tb_set=: its interim Theme Builder post's templates, made on
// admin_init, and the et-library-item-editor body class).
export async function et_theme_builder_admin_page(wp: WP): Promise<Response> {
	const dump = tb_dump();
	return admin_page(wp, {
		title: 'Theme Builder', hook_suffix: TB_PAGE, screen_id: TB_PAGE, parent_file: 'et_divi_options', submenu_file: 'et_theme_builder',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' },
		body: '<div id="et-theme-builder"></div>',
		// admin_footer callbacks added while the page's scripts were queued, in the order added: wp_print_media_templates
		// (wp_enqueue_media), then the Library's, Cloud's and AI apps' (theme-builder.json)
		late: async () => wp_print_media_templates(wp) + fill_dumped(wp, dump.footer),
	});
}

// The preloaded settings without their 'validate' key (used server-side only: et_theme_builder_enqueue_scripts unsets it).
const without_validate = (settings: Record<string, Record<string, PhpValue>> | []) =>
	(Array.isArray(settings) ? settings : Object.fromEntries(Object.entries(settings).map(([key, { validate: _validate, ...setting }]) => [key, setting])));

// ET_AI_App::get_ai_app_helpers() reads these options (theme-builder.json has them as the reference had them: unset, so
// et_get_option() gives false).
const AI_APP_OPTIONS = ['et_ai_layout_heading_font', 'et_ai_layout_body_font', 'et_ai_layout_heading_font_color', 'et_ai_layout_body_font_color', 'et_ai_layout_primary_color',
	'et_ai_layout_secondary_color', 'et_ai_layout_site_description', 'font_color', 'header_color', 'body_font', 'heading_font'];

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_enqueue_scripts 4.27.6
// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_enqueue_open_sans 4.27.6
// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_enqueue_assets_head 4.27.6
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_enqueue_bundle 4.27.6 (a stylesheet)
// On the Theme Builder page: its first lines here; the rest (et_builder_enqueue_assets_main, the app and its data blob, React 16,
// the Library, Cloud and AI apps) as theme-builder.json's `bundle` step, with the blob's markers filled in. On Divi's Dashboard:
// dashboard_enqueue_scripts below.
export async function et_theme_builder_enqueue_scripts(wp: WP) {
	if (!et_builder_is_tb_admin_screen(wp)) return dashboard_enqueue_scripts(wp);
	const dump = tb_dump();
	if (!wp.assets.styles.queue.includes('et-core-main-fonts')) {
		wp_register_style(wp, 'et-fb-fonts', `${wp.url.protocol === 'https:' ? 'https' : 'http'}://fonts.googleapis.com/css?family=Open+Sans:300italic,400italic,600italic,700italic,800italic,400,300,600,700,800&subset=latin,latin-ext`, [], null);
		wp_enqueue_style(wp, 'et-fb-fonts');
	}
	wp_register_style(wp, 'et-theme-builder', `${ET_BUILDER_URI(wp)}/frontend-builder/build/theme-builder.css`, ['et-core-admin'], ET_BUILDER_VERSION);
	wp_enqueue_style(wp, 'et-theme-builder');
	await wp_enqueue_media(wp);
	wp_register_script(wp, 'et_pb_media_library', `${ET_BUILDER_URI(wp)}/scripts/ext/media-library.js`, ['media-editor'], ET_BUILDER_VERSION, true);
	wp_enqueue_script(wp, 'et_pb_media_library');

	// What the dumped blob holds as the reference had it, checked here.
	if (String(await get_option(wp, 'et_server_domain_token', '')) !== '') throw new Error("BINA's Theme Builder with a Divi Cloud domain token is not ported yet.");
	const animation = await et_get_option(wp, 'et_fb_pref_builder_animation', 'true'); // et_fb_app_preferences()
	if (animation !== 'true' && animation !== true) throw new Error("BINA's Theme Builder with the builder's animations turned off is not ported yet.");
	for (const name of AI_APP_OPTIONS) {
		if ((await et_get_option(wp, name, '')) !== false) throw new Error(`BINA's Theme Builder with Divi's ${name} set (the AI app's data) is not ported yet.`);
	}

	// Library item editor.
	let theme_builder_id = 0;
	let library_item_title = '';
	const { et_theme_builder_library_is_item_editor, et_theme_builder_get_item_id } = await import('./local-library');
	if (await et_theme_builder_library_is_item_editor(wp)) {
		const { item_editor_instance, get_interim_theme_builder_id, get_library_item_editor_item_title } = await import('./LocalLibraryItemEditor');
		const item_editor = await item_editor_instance(wp, et_theme_builder_get_item_id(wp));
		if (item_editor.item.item_post !== null) {
			theme_builder_id = get_interim_theme_builder_id(wp);
			library_item_title = get_library_item_editor_item_title(item_editor) ?? '';
		}
	}

	// The blob's per-request values.
	const role_settings = await get_option(wp, 'et_pb_role_settings', []); // et_pb_get_role_settings()
	const role = wp.user ? await get_user_role(wp.db, wp.user.ID) : ''; // et_pb_get_current_user_role()
	const saved = role_settings && typeof role_settings === 'object' && !Array.isArray(role_settings) ? (role_settings as Record<string, PhpValue>)[role] : undefined;
	const values: Record<string, unknown> = {
		templates: {
			hasDraft: !theme_builder_id && (await et_theme_builder_get_theme_builder_post_id(wp, false, false)) !== 0,
			live: await et_theme_builder_get_theme_builder_templates(wp, true, theme_builder_id),
			draft: await et_theme_builder_get_theme_builder_templates(wp, false, theme_builder_id),
		},
		preloaded: without_validate(await et_theme_builder_get_template_settings_options_for_preloading(wp, theme_builder_id)),
		capabilities: saved === undefined || saved === null ? [] : saved,
		etAccount: await et_core_get_et_account(wp),
	};
	const bundle = JSON.parse(JSON.stringify(dump.bundle)) as DumpedAssets;
	const extra = bundle.extra.scripts?.['et-theme-builder'] as { data: string } | undefined;
	if (!extra) throw new Error('theme-builder.json: the bundle step has no et_theme_builder_bundle data.');
	for (const [key, value] of Object.entries(values)) {
		const marker = `"${key}":"%${key}%"`;
		if (!extra.data.includes(marker)) throw new Error(`theme-builder.json: the data blob has no ${marker} marker.`);
		extra.data = extra.data.replace(marker, () => `"${key}":${localized_json(value)}`);
	}
	// The local library's terms and the item editor (the dump's are the page's with none and no item).
	const LOCAL_LIBRARY = '"localLibrary":{"templateCategories":[],"templateTags":[],"themeBuilderId":0,"libraryItemTitle":""}';
	if (!extra.data.includes(LOCAL_LIBRARY)) throw new Error('theme-builder.json: the data blob has no empty localLibrary.');
	const local_library = `"localLibrary":{"templateCategories":${await et_theme_builder_get_terms(wp, 'layout_category')},"templateTags":${await et_theme_builder_get_terms(wp, 'layout_tag')},`
		+ `"themeBuilderId":${theme_builder_id},"libraryItemTitle":${localized_json(library_item_title !== '' ? library_item_title : '')}}`;
	extra.data = extra.data.replace(LOCAL_LIBRARY, () => local_library);
	apply_dumped_assets(wp, bundle);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/admin.php et_theme_builder_load_portability 4.27.6
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_register 4.27.6 (et_theme_builder: shown on
// this page, for a user allowed the Theme Builder and its portability; registered on admin_init, after the builder's)
const ET_THEME_BUILDER_PORTABILITY = { context: 'et_theme_builder', title: 'Portability', name: 'Divi Theme Builder', type: 'options' as const };
const et_theme_builder_portability_view = async (wp: WP) =>
	et_builder_is_tb_admin_screen(wp) && await et_pb_is_allowed(wp, 'theme_builder') && await et_pb_is_allowed(wp, ['portability', 'et_theme_builder_portability']);

// The ajax actions api.php adds (api.ts: the ported ones; the others throw).
const API_ACTIONS = ['et_theme_builder_api_create_layout', 'et_theme_builder_api_duplicate_layout', 'et_theme_builder_api_get_layout_url', 'et_theme_builder_api_save',
	'et_theme_builder_api_drop_autosave', 'et_theme_builder_api_get_template_settings', 'et_theme_builder_api_reset', 'et_theme_builder_api_export_theme_builder',
	'et_theme_builder_api_export_theme_builder_step', 'et_theme_builder_api_export_theme_builder_download', 'et_theme_builder_api_import_theme_builder',
	'et_theme_builder_api_import_theme_builder_step', 'et_theme_builder_api_save_template_to_library', 'et_theme_builder_api_save_preset_to_library',
	'et_theme_builder_api_get_terms', 'et_theme_builder_api_use_library_item', 'et_theme_builder_trash_theme_builder', 'et_theme_builder_library_get_items_data',
	'et_theme_builder_library_update_terms', 'et_theme_builder_library_update_item', 'et_theme_builder_library_save_temp_layout', 'et_theme_builder_library_remove_temp_layout',
	'et_theme_builder_library_get_item', 'et_theme_builder_library_get_set_items', 'et_theme_builder_get_preset_default_template_id', 'et_theme_builder_library_toggle_cloud_status',
	'et_theme_builder_library_clear_temp_data', 'et_theme_builder_library_get_cloud_token'];

// What the Theme Builder adds to wp-admin's hooks: functions.ts calls this where Divi's builder adds them (theme-builder.php
// loads with the builder: after VersionRollback's, before et_pb_admin_scripts_styles). The import/export dialog's hooks come
// after the theme's own (admin_init); api.ts is loaded when one of its actions runs.
export function et_theme_builder_admin_hooks() {
	add_action('admin_enqueue_scripts', 'et_theme_builder_enqueue_scripts', et_theme_builder_enqueue_scripts, 10, THEME);
	// (local-library.php, loaded after admin.php: its item editor's posts are made before the page)
	add_action('admin_init', 'et_theme_builder_init_library_item_editor', async (wp: WP) => (await import('./local-library')).et_theme_builder_init_library_item_editor(wp), 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_add_library_editor_body_class 4.27.6
	add_filter('admin_body_class', 'et_theme_builder_add_library_editor_body_class', (wp: WP, classes: string) =>
		(wp.url.searchParams.has('tb_template') || wp.url.searchParams.has('tb_set') ? `${classes} et-library-item-editor` : classes), 10, THEME);
	add_filter('admin_enqueue_scripts', 'ET_Core_Portability::assets (et_theme_builder)', async (wp: WP) => {
		if (await et_theme_builder_portability_view(wp)) (await import('../../../../core/components/Portability')).portability_assets(wp);
	}, 5, THEME, true);
	add_filter('admin_footer', 'ET_Core_Portability::modal (et_theme_builder)', async (wp: WP) =>
		((await et_theme_builder_portability_view(wp)) ? (await import('../../../../core/components/Portability')).modal(wp, ET_THEME_BUILDER_PORTABILITY) : ''), 10, THEME, true);
	for (const action of API_ACTIONS) {
		add_action(`wp_ajax_${action}`, action, async (wp: WP, r: ThemeAjaxRequest) => {
			const handler = (await import('./api')).ACTIONS[action];
			if (!handler) throw new Error(`BINA's Theme Builder ajax action ${action} is not ported yet.`);
			return handler(wp, r);
		}, 10, THEME);
	}
}

// A value as wp_localize_script encodes a nested one.
const enc = localized_json;
// et_theme_builder_enqueue_scripts on Divi's Dashboard: its data as the reference has it for a site with no Divi Cloud domain
// token or Role Editor settings and the AI app's defaults unset, from dashboard.json, with this site's name, tagline and Elegant
// Themes account, its Theme Builder templates and their conditions' children, the library's categories and tags (13h; the dump's
// are none: replaced where they stand); any other state throws.
async function dashboard_enqueue_scripts(wp: WP) {
	if (!et_builder_is_et_onboarding_page(wp)) return;
	dashboard_dumped();
	if (String(await get_option(wp, 'et_server_domain_token', '')) !== '') throw new Error("BINA's Divi Dashboard with a Divi Cloud domain token is not ported yet.");
	const roles = await get_option(wp, 'et_pb_role_settings', []);
	if (roles && typeof roles === 'object' && Object.keys(roles).length) throw new Error("BINA's Divi Dashboard with Role Editor settings is not ported yet.");
	for (const [name, value] of Object.entries(DASHBOARD.theme_builder_inputs)) {
		if (JSON.stringify(await et_get_option(wp, name, '')) !== JSON.stringify(value)) throw new Error(`BINA's Divi Dashboard with the Divi option ${name} changed is not ported yet.`);
	}
	const tagline = wp.options.get('blogdescription') ?? '';
	const values: Record<string, string> = {
		blogname: enc(wp.options.get('blogname') ?? ''),
		site_description: enc(tagline !== 'Just another WordPress site' ? tagline : ''), // ET_AI_App: the tagline unless it is WordPress's sample one
		et_account: enc(await et_core_get_et_account(wp)),
		site_domain: enc(new URL(wp.siteurl).hostname), // wp_parse_url( get_site_url() )['host']
	};
	const filled = fill_values(wp, DASHBOARD.theme_builder, values);
	// (no library item editor here: the live and draft templates, their conditions' children, the library's terms)
	const extra = filled.extra.scripts?.['et-theme-builder'] as { data: string } | undefined;
	if (!extra) throw new Error('dashboard.json: the Theme Builder step has no et_theme_builder_bundle data.');
	const templates = {
		hasDraft: (await et_theme_builder_get_theme_builder_post_id(wp, false, false)) !== 0,
		live: await et_theme_builder_get_theme_builder_templates(wp, true, 0), draft: await et_theme_builder_get_theme_builder_templates(wp, false, 0),
	};
	for (const [literal, value] of [
		['"templates":{"hasDraft":false,"live":[],"draft":[]}', `"templates":${enc(templates)}`],
		['"preloaded":[]', `"preloaded":${enc(without_validate(await et_theme_builder_get_template_settings_options_for_preloading(wp, 0)))}`],
		['"localLibrary":{"templateCategories":[],"templateTags":[],"themeBuilderId":0,"libraryItemTitle":""}',
			`"localLibrary":{"templateCategories":${await et_theme_builder_get_terms(wp, 'layout_category')},"templateTags":${await et_theme_builder_get_terms(wp, 'layout_tag')},"themeBuilderId":0,"libraryItemTitle":""}`],
	]) {
		if (!extra.data.includes(literal)) throw new Error(`dashboard.json: the data blob has no ${literal}.`);
		extra.data = extra.data.replace(literal, () => value);
	}
	apply_dumped_assets(wp, filled);
}
