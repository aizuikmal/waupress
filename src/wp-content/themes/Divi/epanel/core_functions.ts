// ← wp-content/themes/Divi/epanel/core_functions.php: ePanel, Divi's Theme Options page (admin.php?page=et_divi_options,
// Divi's top-level menu page; functions.php's et_add_divi_menu hooks the parts below onto it). The page prints the
// options list (options_divi.ts) with the current et_divi values. Divi's prebuilt bundles on the page (the Theme Options
// Library app, the Divi Library and Cloud apps) and the code editor are set up from what the reference registers for
// them (epanel.json, npm run upstream epanel). Saving: save_epanel and save_epanel_temp (ajax), and the no-JavaScript save
// and reset (epanel_save_data).
import type { WP } from '../../../../wp-settings';
import type { PhpValue } from '../../../../php';
import { esc_attr, esc_html, raw } from '../../../../html';
import { admin_page } from '../../../../wp-admin/admin-header';
import { current_user_can } from '../../../../wp-includes/capabilities';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style, wp_add_inline_style } from '../../../../wp-includes/class-wp-scripts';
import { esc_textarea, esc_url, sanitize_option, sanitize_text_field, sanitize_url, wp_strip_all_tags, wpautop } from '../../../../wp-includes/formatting';
import { add_query_arg, wp_die, wp_nonce_ays, wp_nonce_field } from '../../../../wp-includes/functions';
import { set_theme_mod, wp_get_custom_css, wp_update_custom_css_post } from '../../../../wp-includes/class-wp-customize-manager';
import { wp_kses, wp_kses_post } from '../../../../wp-includes/kses';
import { wp_enqueue_media } from '../../../../wp-includes/media';
import { delete_option, get_option } from '../../../../wp-includes/option';
import { wp_create_nonce, wp_verify_nonce } from '../../../../wp-includes/pluggable';
import { add_action, add_filter, do_action } from '../../../../wp-includes/plugin';
import { get_post } from '../../../../wp-includes/post';
import { apply_the_title } from '../../../../wp-includes/post-template';
import { get_cat_name } from '../../../../wp-includes/taxonomy';
import { admin_url, nocache_headers } from '../../../../wp-settings';
import block_editor from '../../../../wp-includes/block-editor.json' with { type: 'json' };
import { et_delete_option, et_get_option, et_update_option, php_array, php_empty, strval, update_option_if_changed } from './custom_functions';
import { et_load_core_options, EPANEL, type EpanelOption } from '../options_divi';
import { et_core_load_main_fonts, et_get_safe_localization } from '../core/functions';
import { modal, portability_assets, type Portability } from '../core/components/Portability';
import { render_epanel_option } from '../core/components/VersionRollback';
import { et_builder_portability_link, et_pb_is_allowed } from '../includes/builder/core';
import { apply_dumped_assets, fill_dumped } from '../core/dumped-assets';
import { THEME } from '../theme';
import { brand_theme } from '../../../../brand';
import type { ThemeAjaxRequest } from '../../../../wp-admin/admin-ajax';
import '../includes/builder/class-et-builder-settings'; // ET_Builder_Settings's et_epanel_update_option callback

const CORE_PAGE = 'toplevel_page_et_divi_options'; // the page hook of add_menu_page( …, 'et_divi_options', 'et_build_epanel' )
const themename = (wp: WP) => brand_theme(wp, 'Divi'); // et_core_get_theme_info( 'Name' ), ours while branding is on (src/brand.ts)
const shortname = 'divi';
const et_get_theme_version = () => '4.27.6';
const template_directory_uri = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi`;
const ET_EPANEL_URI = (wp: WP) => `${template_directory_uri(wp)}/epanel`;
const is_epanel_page = (wp: WP) => wp.url.pathname === '/wp-admin/admin.php' && wp.url.searchParams.get('page') === 'et_divi_options';

// ---- What the reference registers for the page's bundles (epanel.json) ----

const dumped = () => {
	if (!EPANEL.version) throw new Error("BINA's Theme Options bundles are not dumped yet (npm run upstream epanel).");
};

// ---- Scripts and styles ----

// @ports wp-content/themes/Divi/epanel/core_functions.php et_theme_options_library_admin_enqueue_scripts 4.27.6 (the
// Theme Options Library app: ET_Theme_Options_Library_App::load_js, from epanel.json)
add_action('admin_enqueue_scripts', 'et_theme_options_library_admin_enqueue_scripts', (wp: WP, hook_suffix: string) => {
	if (hook_suffix !== `toplevel_page_et_${shortname}_options`) return;
	dumped();
	apply_dumped_assets(wp, EPANEL.options_library);
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_hook_scripts 4.27.6 (on load-toplevel_page_et_divi_options:
// here added with the theme's callbacks, as late as that, and run on that page only)
// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_admin_scripts 4.27.6 (no ActiveCampaign plugin; Divi's
// own ePanel: no style-epanel.css)
add_filter('admin_enqueue_scripts', 'et_epanel_admin_scripts', (wp: WP, hook_suffix: string) => {
	if (hook_suffix !== CORE_PAGE) return;
	if (!wp.assets.styles.queue.includes('et-core-admin')) { // wp_style_is( 'et-core-admin', 'enqueued' )
		wp_register_style(wp, 'et-core-admin-epanel', `${template_directory_uri(wp)}/core/admin/css/core.css`, [], et_get_theme_version());
		wp_enqueue_style(wp, 'et-core-admin-epanel');
	}
	wp_register_style(wp, 'epanel-style', `${template_directory_uri(wp)}/epanel/css/panel.css`, [], et_get_theme_version());
	wp_enqueue_style(wp, 'epanel-style');
}, 10, THEME, true);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_admin_js 4.27.6 (ET_BUILDER_URI is defined; the code
// editor and the Divi Library + Cloud apps from epanel.json)
add_action(`admin_print_scripts-${CORE_PAGE}`, 'et_epanel_admin_js', async (wp: WP) => {
	dumped();
	const jsfolder = `${ET_EPANEL_URI(wp)}/js`;
	et_core_load_main_fonts(wp);
	wp_register_script(wp, 'epanel_colorpicker', `${jsfolder}/colorpicker.js`, [], et_get_theme_version());
	wp_register_script(wp, 'epanel_eye', `${jsfolder}/eye.js`, [], et_get_theme_version());
	wp_register_script(wp, 'epanel_checkbox', `${jsfolder}/checkbox.js`, [], et_get_theme_version());
	wp_enqueue_script(wp, 'wp-color-picker');
	wp_enqueue_style(wp, 'wp-color-picker');
	wp_register_script(wp, 'wp-color-picker-alpha', `${template_directory_uri(wp)}/includes/builder/scripts/ext/wp-color-picker-alpha.min.js`, ['jquery', 'wp-color-picker'], et_get_theme_version(), true);
	wp_enqueue_script(wp, 'wp-color-picker-alpha');
	wp_register_script(wp, 'epanel_functions_init', `${jsfolder}/functions-init.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form', 'epanel_colorpicker', 'epanel_eye', 'epanel_checkbox', 'wp-color-picker-alpha'], et_get_theme_version());
	wp_enqueue_script(wp, 'epanel_functions_init');
	const library = await et_pb_is_allowed(wp, 'divi_library');
	wp_localize_script(wp, 'epanel_functions_init', 'ePanelSettings', {
		clearpath: `${template_directory_uri(wp)}/epanel/images/empty.png`,
		currentTheme: themename(wp), // et_core_get_theme_info( 'Name' )
		epanel_nonce: wp_create_nonce(wp, 'epanel_nonce'),
		help_label: esc_html('Help'),
		// et_core_get_nonces()
		et_core_nonces: { clear_page_resources_nonce: wp_create_nonce(wp, 'clear_page_resources'), et_core_portability_export: wp_create_nonce(wp, 'et_core_portability_export') },
		epanel_save_url: admin_url(wp, `?et_core_portability=1&context=epanel&name=save&nonce=${wp_create_nonce(wp, 'et_core_portability_export')}`),
		allowedCaps: {
			portability: (await et_pb_is_allowed(wp, 'portability')) ? await et_pb_is_allowed(wp, 'et_code_snippets_portability') : false,
			addLibrary: library ? await et_pb_is_allowed(wp, 'add_library') : false,
			saveLibrary: library ? await et_pb_is_allowed(wp, 'save_library') : false,
		},
		i18n: { 'Code Snippet': esc_html('Code Snippet'), 'Theme Option': esc_html('Theme Option') },
	});
	apply_dumped_assets(wp, EPANEL.code_editor); // wp_enqueue_code_editor( array( 'type' => 'text/css' ) ), jshint, htmlhint
	apply_dumped_assets(wp, EPANEL.library); // et_builder_load_library(), ET_Cloud_App::load_js()
	return '';
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_media_upload_scripts 4.27.6
add_action(`admin_print_scripts-${CORE_PAGE}`, 'et_epanel_media_upload_scripts', async (wp: WP) => {
	wp_register_script(wp, 'et_epanel_uploader', `${template_directory_uri(wp)}/epanel/js/custom_uploader.js`, ['jquery', 'media-upload', 'thickbox'], et_get_theme_version());
	wp_enqueue_script(wp, 'et_epanel_uploader');
	await wp_enqueue_media(wp);
	wp_localize_script(wp, 'et_epanel_uploader', 'epanel_uploader', { media_window_title: esc_html('Choose an Image') });
	return '';
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_css_admin_style 4.27.6 (epanel-style has printed by
// then, so the rule is not printed, as on the reference)
add_action('et_epanel_css_admin_enqueue', 'et_epanel_css_admin_style', (wp: WP) => {
	wp_add_inline_style(wp, 'epanel-style', `.et-lightbox-close { background: url("${esc_url(template_directory_uri(wp))}/epanel/images/description-close.png") no-repeat; width: 19px; height: 20px; }`);
}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_css_admin 4.27.6
add_action(`admin_head-${CORE_PAGE}`, 'et_epanel_css_admin', async (wp: WP) => `\n\t\t${await do_action(wp, 'et_epanel_css_admin_enqueue')}\n\t\t<!--[if IE 7]>
		<style type="text/css">
			#epanel-save, #epanel-reset { font-size: 0px; display:block; line-height: 0px; bottom: 18px;}
			.et-box-desc { width: 414px; }
			.et-box-desc-content { width: 340px; }
			.et-box-desc-bottom { height: 26px; }
			#epanel-content .et-epanel-box input, #epanel-content .et-epanel-box select, .et-epanel-box textarea {  width: 395px; }
			#epanel-content .et-epanel-box select { width:434px !important;}
			#epanel-content .et-epanel-box .et-box-content { padding: 8px 17px 15px 16px; }
		</style>
		<![endif]-->
		<!--[if IE 8]>
		<style type="text/css">
			#epanel-save, #epanel-reset { font-size: 0px; display:block; line-height: 0px; bottom: 18px;}
		</style>
		<![endif]-->
	`, 10, THEME);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_media_upload_styles 4.27.6
add_action(`admin_head-${CORE_PAGE}`, 'et_epanel_media_upload_styles', (wp: WP) => { wp_enqueue_style(wp, 'thickbox'); return ''; }, 10, THEME);

// ---- Import & Export ----

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_register_portability 4.27.6 (on admin_init there: its
// two portabilities, shown on this page; registered after the theme's own callbacks, as admin_init is)
const EPANEL_PORTABILITY: Portability = { context: 'epanel', title: 'Import & Export Theme Options', name: 'Divi Theme Options', type: 'options' };
const EPANEL_TEMP_PORTABILITY: Portability = { ...EPANEL_PORTABILITY, context: 'epanel_temp' };
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_register 4.27.6 (`view` for the ePanel's)
const epanel_portability_view = async (wp: WP, context: string) => is_epanel_page(wp) && await et_pb_is_allowed(wp, ['portability', `${context}_portability`]);
for (const p of [EPANEL_PORTABILITY, EPANEL_TEMP_PORTABILITY]) {
	add_filter('admin_enqueue_scripts', `ET_Core_Portability::assets (${p.context})`, async (wp: WP) => { if (await epanel_portability_view(wp, p.context)) portability_assets(wp); }, 5, THEME, true);
	add_filter('admin_footer', `ET_Core_Portability::modal (${p.context})`, async (wp: WP) => ((await epanel_portability_view(wp, p.context)) ? modal(wp, p) : ''), 10, THEME, true);
}

// ---- The page ----

const DESC_NOT_DUMPED = (o: EpanelOption) => new Error(`The ePanel option ${o.id ?? o.name} has no desc_kses in epanel.json.`);
// et_get_option( $id, '', '', false, $is_global, $main, $sub ): a global setting is a key of its own option.
// @ports wp-content/themes/Divi/epanel/custom_functions.php et_get_option 4.27.6 (global settings)
async function et_get_global_option(wp: WP, main: string, sub: string): Promise<PhpValue> {
	const setting = await get_option(wp, main, false);
	return setting && typeof setting === 'object' && !Array.isArray(setting) ? (setting as Record<string, PhpValue>)[sub] ?? '' : '';
}
// PHP's stripslashes(), and trim()'s characters.
const stripslashes = (s: string) => s.replace(/\\(.?)/gs, (_m, c: string) => (c === '0' ? '\0' : c));
const trim = (s: string) => s.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
const list_of = (v: PhpValue): PhpValue[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [v]);

// @ports wp-content/themes/Divi/epanel/custom_functions.php get_pagename 4.27.6
const get_pagename = async (wp: WP, page_id: number) => apply_the_title((await get_post(wp, page_id))?.post_title ?? '');
// @ports wp-content/themes/Divi/epanel/custom_functions.php get_categname 4.27.6
const get_categname = (wp: WP, cat_id: number) => get_cat_name(wp, cat_id);

// call_user_func( 'depends_on' ) and call_user_func( 'function_name' ) for the names ePanel's list uses.
// @ports wp-content/themes/Divi/includes/builder/core.php et_should_memory_limit_increase 4.27.6
async function call_user_func(wp: WP, fn: string): Promise<{ value: boolean; html: string; footer: string }> {
	if (fn === 'et_should_memory_limit_increase') return { value: (await et_get_option(wp, 'set_memory_limit')) === '1', html: '', footer: '' };
	if (fn === 'ET_Core_VersionRollback::render_epanel_option') return { value: true, ...(await render_epanel_option(wp)) };
	throw new Error(`Divi's ePanel callback ${fn} is not ported yet.`);
}

// n tabs: et_build_epanel's template indentation, as it prints.
const T = (n: number) => '\t'.repeat(n);

// @ports wp-content/themes/Divi/epanel/core_functions.php et_build_epanel 4.27.6 (what it prints, and what the options it
// prints add to admin_footer)
async function et_build_epanel(wp: WP): Promise<{ body: string; footer: string }> {
	const { options, tabs, main_tabs } = await et_load_core_options(wp);
	let out = '', footer = '';
	const q = wp.url.searchParams;
	const truthy = (v: string | null) => v !== null && v !== '' && v !== '0';
	if (truthy(q.get('saved'))) out += `<div id="message" class="updated fade"><p><strong>${esc_html(themename(wp))} ${esc_html('settings saved.')}</strong></p></div>`;
	if (truthy(q.get('reset'))) out += `<div id="message" class="updated fade"><p><strong>${esc_html(themename(wp))} ${esc_html('settings reset.')}</strong></p></div>`;

	out += `\n\t\t<div id="wrapper">\n\t\t  <div id="panel-wrap">\n\n\n\t\t\t<div id="epanel-top">\n\t\t\t\t<button class="et-save-button" id="epanel-save-top">${esc_html('Save Changes')}</button>\n\t\t\t</div>\n\n\t\t\t<form method="post" id="main_options_form" enctype="multipart/form-data">\n\t\t\t\t<div id="epanel-wrapper">\n\t\t\t\t\t<div id="epanel" class="et-onload">\n\t\t\t\t\t\t<div id="epanel-content-wrap">\n\t\t\t\t\t\t\t<div id="epanel-content">\n\t\t\t\t\t\t\t\t<div id="epanel-header">\n\t\t\t\t\t\t\t\t\t<h1 id="epanel-title">`;
	out += esc_html('%s Theme Options').replace('%s', esc_html(themename(wp)));
	out += `</h1>\n\t\t\t\t\t\t\t\t\t<a href="#" class="et-defaults-button epanel-reset" title="${esc_attr('Reset to Defaults')}"><span class="label">${esc_html('Reset to Defaults')}</span></a>\n\t\t\t\t\t\t\t\t\t`;
	out += await et_builder_portability_link(wp, 'epanel', await epanel_portability_view(wp, 'epanel'), { class: 'et-defaults-button epanel-portability' });
	out += T(9);
	if (await et_pb_is_allowed(wp, 'divi_library')) {
		if (await et_pb_is_allowed(wp, 'save_library')) {
			out += `${T(11)}<a\n${T(12)}href="#"\n${T(12)}class="et-defaults-button epanel-save"\n${T(12)}title="${esc_attr('Save Theme Options')}"\n${T(11)}>\n${T(12)}<span class="label">\n${T(13)}${esc_html('Save Theme Options')}${T(12)}</span>\n${T(11)}</a>\n${T(11)}`;
		}
		if (await et_pb_is_allowed(wp, 'add_library')) {
			out += `${T(12)}<a\n${T(13)}href="#"\n${T(13)}class="et-defaults-button epanel-add"\n${T(13)}title="${esc_attr('Add Theme Options')}"\n${T(12)}>\n${T(12)}<span class="label">\n${T(13)}${esc_html('Add Theme Options')}${T(12)}</span>\n${T(11)}</a>\n${T(11)}`;
		}
	}
	out += `${T(8)}</div>\n${T(8)}<ul id="epanel-mainmenu">\n${T(9)}`;
	for (const [slug, name] of tabs) out += `<li><a href="#wrap-${esc_attr(slug === 'ad' ? 'advertisements' : slug)}">${esc_html(name)}</a></li>`;
	out += await do_action(wp, 'epanel_render_maintabs', main_tabs);
	out += `${T(8)}</ul><!-- end epanel mainmenu -->\n\n${T(8)}`;

	for (const raw of options) {
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue; // isset( $value['type'] ) on a non-array
		const value = raw as EpanelOption;
		if (value.type === undefined || value.type === null) continue;
		// function defined in 'depends on' key returns false, if a setting shouldn't be displayed
		if (!php_empty(value.depends_on) && !(await call_user_func(wp, value.depends_on!)).value) continue;
		let is_new_global_setting = false, main = '', sub = '';
		if (value.is_global && !php_empty(value.id)) {
			is_new_global_setting = true;
			main = value.main_setting_name !== undefined ? sanitize_text_field(value.main_setting_name) : '';
			sub = value.sub_setting_name !== undefined ? sanitize_text_field(value.sub_setting_name) : '';
		}
		const is_hidden_option = !!value.hide_option;
		const hidden_option_classname = is_hidden_option ? ' et-hidden-option' : '';
		const disabled = is_hidden_option ? 'disabled="disabled"' : '';
		const type = value.type, id = strval(value.id);
		const get = () => (is_new_global_setting ? et_get_global_option(wp, main, sub) : et_get_option(wp, id));
		const desc = () => { if (value.desc_kses === undefined) throw DESC_NOT_DUMPED(value); return value.desc_kses; };

		if (['text', 'textlimit', 'textarea', 'select', 'checkboxes', 'different_checkboxes', 'colorpicker', 'textcolorpopup', 'upload', 'callback_function', 'et_color_palette', 'password'].includes(type)) {
			out += `${T(11)}<div class="et-epanel-box">\n${T(12)}<div class="et-box-title">\n${T(13)}<h3>${esc_html(strval(value.name))}</h3>\n${T(13)}<div class="et-box-descr">\n${T(14)}<p>${desc()}</p>\n${T(13)}</div> <!-- end et-box-desc-content div -->\n${T(12)}</div> <!-- end div et-box-title -->\n\n${T(12)}<div class="et-box-content">\n\n${T(13)}`;
			if (type === 'text' || type === 'password') {
				let input: PhpValue;
				if (main === 'et_automatic_updates_options') {
					input = await et_get_global_option(wp, main, sub); // get_site_option(): get_option() on a single site
				} else {
					input = await get();
					input = !php_empty(input) ? input : value.std ?? null;
				}
				let iv = stripslashes(strval(input));
				if (type === 'password' && !php_empty(iv)) iv = '************'; // _et_epanel_password_mask()
				out += `\n${T(14)}\n${T(14)}<input name="${esc_attr(id)}" id="${esc_attr(id)}" type="${esc_attr(type)}" value="${esc_attr(iv)}" />\n\n${T(13)}`;
			} else if (type === 'textlimit') {
				let input = await get();
				input = !php_empty(input) ? input : value.std ?? null;
				out += `\n${T(14)}\n${T(14)}<input name="${esc_attr(id)}" id="${esc_attr(id)}" type="text" maxlength="${esc_attr(strval(value.max))}" size="${esc_attr(strval(value.max))}" value="${esc_attr(stripslashes(strval(input)))}" />\n\n${T(13)}`;
			} else if (type === 'colorpicker') {
				out += `\n${T(14)}<div id="colorpickerHolder"></div>\n\n${T(13)}`;
			} else if (type === 'textcolorpopup') {
				let input = await get();
				input = !php_empty(input) ? input : value.std ?? null;
				out += `\n${T(14)}\n${T(14)}<input name="${esc_attr(id)}" id="${esc_attr(id)}" class="colorpopup" type="text" value="${esc_attr(strval(input))}" />\n\n${T(13)}`;
			} else if (type === 'textarea') {
				let text: PhpValue;
				// get the custom css value from WP custom CSS option if supported
				if (id === `${shortname}_custom_css`) text = (await wp_get_custom_css(wp)).replace(/<[^>]*>/g, ''); // strip_tags
				else {
					text = await get();
					text = !php_empty(text) ? text : value.std ?? null;
				}
				out += `\n${T(14)}\n${T(14)}<textarea name="${esc_attr(id)}" id="${esc_attr(id)}">${esc_textarea(strval(text))}</textarea>\n\n${T(13)}`;
			} else if (type === 'upload') {
				const button_data = value.button_text !== undefined ? ` data-button_text="${esc_attr(value.button_text)}"` : '';
				out += `\n${T(13)}\n${T(14)}<input id="${esc_attr(id)}" class="et-upload-field" type="text" size="90" name="${esc_attr(id)}" value="${esc_url(strval(await get()))}" />\n${T(14)}<div class="et-upload-buttons">\n${T(15)}<span class="et-upload-image-reset">${esc_html('Reset')}</span>\n${T(15)}<input class="et-upload-image-button" type="button"${button_data} value="${esc_attr('Upload')}" />\n${T(14)}</div>\n\n${T(14)}<div class="clear"></div>\n\n${T(13)}`;
			} else if (type === 'select') {
				out += `\n${T(14)}<select name="${esc_attr(id)}" id="${esc_attr(id)}">\n${T(15)}`;
				const use_values = (value.et_array_for !== undefined && ['pages', 'categories'].includes(value.et_array_for)) || !!value.et_save_values;
				const db = strval(await et_get_option(wp, id));
				for (const [key, option] of value.options ?? []) {
					const active = (use_values && typeof key === 'string' && db === key) || stripslashes(db) === trim(stripslashes(strval(option)))
						|| ((db === '' || db === '0') && value.std !== undefined && value.std !== null && stripslashes(strval(option)) === stripslashes(strval(value.std)));
					out += `${T(16)}${T(16)}<option${use_values ? ` value="${esc_attr(String(key))}"` : ''} ${active ? ' selected="selected"' : ''}>${esc_html(trim(strval(option)))}</option>\n${T(15)}`;
				}
				out += `${T(14)}</select>\n\n${T(13)}`;
			} else if (type === 'checkboxes') {
				out += `\n${T(14)}`;
				if (php_empty(value.options as PhpValue)) out += esc_html("You don't have pages");
				else {
					let i = 1;
					let class_name = 'inputs';
					if (value.excludeDefault === 'true') class_name += ' different';
					const stored = await et_get_option(wp, id);
					for (const [, option] of value.options!) {
						const checked = !php_empty(stored) && list_of(stored).some(x => x === option) ? 'checked="checked"' : '';
						const class_name_last = i % 3 === 0 ? ' last' : '';
						const label = `${id}-${option}`;
						let text: string;
						if (value.usefor === 'custom') text = strval((value.helper ?? {})[String(option)]);
						else if (value.usefor === 'taxonomy_terms' && value.taxonomy_name !== undefined) throw new Error("Divi's ePanel checkboxes of taxonomy terms are not ported yet.");
						else text = value.usefor === 'pages' ? await get_pagename(wp, Number(option)) : await get_categname(wp, Number(option));
						out += `\n${T(16)}<p class="${esc_attr(class_name + class_name_last)}">\n${T(17)}<input type="checkbox" class="et-usual-checkbox" name="${esc_attr(id)}[]" id="${esc_attr(label)}" value="${esc_attr(String(option))}" ${esc_html(checked)} />\n${T(17)}<label for="${esc_attr(label)}">${esc_html(text)}</label>\n${T(16)}</p>\n\n${T(16)}`;
						i++;
					}
				}
				out += `${T(14)}<br class="et-clearfix"/>\n\n${T(13)}`;
			} else if (type === 'different_checkboxes') {
				out += `\n${T(14)}`;
				const stored = await et_get_option(wp, id);
				for (const [, option] of value.options ?? []) {
					let checked = '';
					if (stored !== false) {
						if (list_of(stored).some(x => x === option)) checked = 'checked="checked"';
					} else if (value.std !== undefined && value.std !== null) {
						// in_array( $option, $value['std'] ): loose
						if (!Array.isArray(value.std)) throw new Error(`Divi's ePanel option ${id}: in_array() on a std that is not a list is not ported yet.`);
						if (value.std.some(x => String(x) === String(option))) checked = 'checked="checked"';
					}
					out += `\n${T(15)}<p class="postinfo ${esc_attr(`postinfo-${option}`)}">\n${T(16)}<input type="checkbox" class="et-usual-checkbox" name="${esc_attr(id)}[]" id="${esc_attr(`${id}-${option}`)}" value="${esc_attr(String(option))}" ${esc_html(checked)} />\n${T(15)}</p>\n${T(14)}`;
				}
				out += `${T(14)}<br class="et-clearfix"/>\n\n${T(13)}`;
			} else if (type === 'callback_function') {
				const r = await call_user_func(wp, strval(value.function_name));
				out += r.html;
				footer += r.footer;
				out += `\n${T(13)}`;
			} else if (type === 'et_color_palette') {
				const items_amount = value.items_amount !== undefined ? Math.trunc(Number(value.items_amount)) : 1;
				let input = strval(await get());
				input = !php_empty(input.replaceAll('|', '')) ? input : strval(value.std);
				out += `${T(15)}<div class="et_pb_colorpalette_overview">\n${T(14)}`;
				for (let i = 1; i <= items_amount; i++) out += `${T(16)}<span class="colorpalette-item colorpalette-item-${i}" data-index="${i}"><span class="color"></span></span>\n${T(14)}`;
				out += `\n${T(15)}</div>\n\n${T(14)}`;
				for (let i = 1; i <= items_amount; i++) out += `${T(16)}<div class="colorpalette-colorpicker" data-index="${i}">\n${T(17)}<input data-index="${i}" type="text" class="input-colorpalette-colorpicker" data-alpha="true" />\n${T(16)}</div>\n${T(14)}`;
				out += `\n${T(14)}<input name="${esc_attr(id)}" id="${esc_attr(id)}" class="et_color_palette_main_input" type="hidden" value="${esc_attr(input)}" />\n\n${T(13)}`;
			}
			out += `\n${T(12)}</div> <!-- end et-box-content div -->\n${T(12)}<span class="et-box-description"></span>\n${T(11)}</div> <!-- end et-epanel-box div -->\n\n${T(9)}`;
		} else if (type === 'checkbox' || type === 'checkbox2') {
			const box_class = type === 'checkbox' ? 'et-epanel-box-small-1' : 'et-epanel-box-small-2';
			out += `${T(10)}${T(10)}<div class="${esc_attr(`et-epanel-box ${box_class}${hidden_option_classname}`)}">\n${T(11)}<div class="et-box-title"><h3>${esc_html(strval(value.name))}</h3>\n${T(12)}<div class="et-box-descr">\n${T(13)}<p>${desc()}</p>\n${T(12)}</div> <!-- end et-box-desc-content div -->\n${T(11)}</div> <!-- end div et-box-title -->\n${T(11)}<div class="et-box-content">\n${T(12)}`;
			let checked = '';
			const value_id = await et_get_option(wp, id);
			if (is_new_global_setting && value.main_setting_name !== undefined && value.sub_setting_name !== undefined) {
				const saved = await get();
				checked = saved === 'on' || (php_empty(saved) && value.std === 'on') ? 'checked="checked"' : '';
			} else if (!php_empty(value_id)) checked = value_id === 'on' ? 'checked="checked"' : '';
			else if (value.std === 'on') checked = 'checked="checked"';
			out += `\n${T(12)}`;
			if (value.hidden_option_message !== undefined && is_hidden_option) {
				out += `${T(13)}<div class="et-hidden-option-message">\n${T(14)}${wpautop(esc_html(value.hidden_option_message))}${T(13)}</div>\n${T(12)}`;
			}
			out += `${T(12)}<input type="checkbox" class="et-checkbox yes_no_button" name="${esc_attr(id)}" id="${esc_attr(id)}" ${checked} ${disabled}/>\n\n${T(11)}</div> <!-- end et-box-content div -->\n${T(11)}`;
			if (id === 'et_pb_static_css_file') out += `${T(12)}<span class="et-button">${esc_html('Clear')}</span>\n${T(11)}`;
			out += `${T(11)}<span class="et-box-description"></span>\n${T(10)}</div> <!-- end epanel-box-small div -->\n\n${T(9)}`;
		} else if (type === 'checkbox_list') {
			out += `\n${T(10)}<div class="${esc_attr(`et-epanel-box et-epanel-box__checkbox-list${hidden_option_classname}`)}">\n${T(11)}<div class="et-box-title">\n${T(12)}<h3>${esc_html(strval(value.name))}</h3>\n${T(12)}<div class="et-box-descr">\n${T(13)}<p>\n${T(14)}${desc()}${T(13)}</p>\n${T(12)}</div> <!-- end et-box-descr div -->\n${T(11)}</div> <!-- end div et-box-title -->\n${T(11)}<div class="et-box-content et-epanel-box-small-2">\n${T(12)}<div class="et-box-content--list">\n${T(13)}`;
			if (php_empty(value.options as PhpValue)) out += esc_html('No available options.');
			else {
				const defaults = value.default && typeof value.default === 'object' ? value.default as Record<string, PhpValue> : {};
				const stored = await et_get_option(wp, id, []);
				if (stored !== false && (typeof stored !== 'object' || stored === null)) throw new Error(`Divi's ePanel option ${id} stored as ${typeof stored} is not ported yet.`);
				for (const [key, option] of value.options!) {
					const option_value = value.et_save_values ? sanitize_text_field(String(key)) : sanitize_text_field(strval(option));
					const label = sanitize_text_field(strval(option));
					let state: PhpValue = defaults[option_value] ?? 'off';
					if (stored && (stored as Record<string, PhpValue>)[option_value] !== undefined && (stored as Record<string, PhpValue>)[option_value] !== null) state = (stored as Record<string, PhpValue>)[option_value];
					const list_id = sanitize_text_field(`${id}-${key}`);
					out += `${T(15)}<div class="et-box-content">\n${T(16)}<span class="et-panel-box__checkbox-list-label">\n${T(17)}${esc_html(label)}${T(16)}</span>\n${T(16)}<input type="checkbox" class="et-checkbox yes_no_button" name="${esc_attr(id)}[]" id="${esc_attr(list_id)}" value="${esc_attr(option_value)}" ${state === 'on' ? 'checked="checked"' : ''} />\n${T(15)}</div> <!-- end et-box-content div -->\n${T(15)}`;
				}
			}
			out += `${T(12)}</div>\n${T(11)}</div>\n${T(11)}<span class="et-box-description"></span>\n${T(10)}</div> <!-- end epanel-box-small div -->\n\n${T(9)}`;
		} else if (type === 'support') {
			throw new Error(`Divi's ePanel "support" box (includes/functions/${strval(value.name)}.php) is not ported yet.`);
		} else if (type === 'contenttab-wrapstart' || type === 'subcontent-start') {
			out += `\n${T(10)}\n${T(10)}<div id="${esc_attr(strval(value.name))}" class="${type === 'contenttab-wrapstart' ? 'et-content-div' : 'et-tab-content'}">\n\n${T(9)}`;
		} else if (type === 'contenttab-wrapend' || type === 'subcontent-end') {
			out += `\n${T(10)}</div> <!-- end ${esc_html(strval(value.name))} div -->\n\n${T(9)}`;
		} else if (type === 'subnavtab-start') {
			out += `\n${T(10)}<ul class="et-id-tabs">\n\n${T(9)}`;
		} else if (type === 'subnavtab-end') {
			out += `\n${T(10)}</ul>\n\n${T(9)}`;
		} else if (type === 'subnav-tab') {
			out += `\n${T(10)}<li><a href="#${esc_attr(strval(value.name))}"><span class="pngfix">${esc_html(strval(value.desc))}</span></a></li>\n\n${T(9)}`;
		} else if (type === 'clearfix') {
			out += `\n${T(10)}<div class="et-clearfix"></div>\n\n${T(9)}`;
		}
		out += `\n${T(8)}`;
	}

	out += `\n${T(7)}</div> <!-- end epanel-content div -->\n${T(6)}</div> <!-- end epanel-content-wrap div -->\n${T(5)}</div> <!-- end epanel div -->\n${T(4)}</div> <!-- end epanel-wrapper div -->\n\n${T(4)}<div id="epanel-bottom">\n${T(5)}`;
	out += wp_nonce_field(wp, 'epanel_nonce');
	out += `${T(5)}<button class="et-save-button" name="save" id="epanel-save">${esc_html('Save Changes')}</button>\n\n${T(5)}<input type="hidden" name="action" value="save_epanel" />\n${T(4)}</div><!-- end epanel-bottom div -->\n\n${T(3)}</form>\n\n${T(3)}<div class="reset-popup-overlay">\n${T(4)}<div class="defaults-hover">\n${T(5)}<div class="reset-popup-header">${esc_html('Reset')}</div>\n${T(5)}`;
	out += et_get_safe_localization('This will return all of the settings throughout the options page to their default values. <strong>Are you sure you want to do this?</strong>');
	out += `${T(5)}<div class="et-clearfix"></div>\n${T(5)}<form method="post">\n${T(6)}`;
	out += wp_nonce_field(wp, 'et-nojs-reset_epanel', '_wpnonce_reset');
	out += `${T(6)}<input name="reset" type="submit" value="${esc_attr('Yes')}" id="epanel-reset" />\n${T(6)}<input type="hidden" name="action" value="reset" />\n${T(5)}</form>\n${T(5)}<span class="no">${esc_html('No')}</span>\n${T(4)}</div>\n${T(3)}</div>\n\n${T(3)}</div> <!-- end panel-wrap div -->\n${T(2)}</div> <!-- end wrapper div -->\n\n${T(2)}<div id="epanel-ajax-saving">\n${T(3)}<img src="${esc_url(`${template_directory_uri(wp)}/core/admin/images/ajax-loader.gif`)}" alt="loading" id="loading" />\n${T(2)}</div>\n\n${T(2)}<script type="text/template" id="epanel-yes-no-button-template">\n${T(2)}<div class="et_pb_yes_no_button_wrapper">\n${T(3)}<div class="et_pb_yes_no_button"><!-- .et_pb_on_state || .et_pb_off_state -->\n${T(4)}<span class="et_pb_value_text et_pb_on_value">${esc_html('Enabled')}</span>\n${T(4)}<span class="et_pb_button_slider"></span>\n${T(4)}<span class="et_pb_value_text et_pb_off_value">${esc_html('Disabled')}</span>\n${T(3)}</div>\n${T(2)}</div>\n${T(2)}</script>\n\n${T(2)}<style type="text/css">\n`;
	out += [['author', 'Author'], ['date', 'Date'], ['categories', 'Categories'], ['comments', 'Comments'], ['rating_stars', 'Ratings']]
		.map(([k, label]) => `${T(3)}#epanel p.postinfo-${k} .mark:after {\n${T(4)}content: '${esc_html(label)}';\n${T(3)}}\n`).join('\n');
	out += `${T(2)}</style>\n\n${T(1)}`;
	return { body: out, footer };
}

// ---- Saving and resetting ----

// PHP's string functions on a posted value. WordPress slashes $_POST (wp_magic_quotes) and ePanel unslashes it where it
// says so: our posted values are unslashed, so a value the PHP code uses still slashed is slashed again (wp_slash).
const wp_slash = (s: string) => s.replace(/[\\'"\0]/g, c => (c === '\0' ? '\\0' : `\\${c}`));
// PHP's intval() of a string: a numeric prefix (with a fraction or an exponent) cut to an integer, else 0.
const intval = (s: string) => { const m = /^[ \t\n\r\v\f]*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s); return m ? Math.trunc(Number(m[1])) || 0 : 0; };
// A posted value where the PHP code takes a string (stripslashes() of an array is a TypeError there).
const posted_string = (v: PhpValue, id: string): string => {
	if (typeof v !== 'string') throw new Error(`Divi's ePanel save: ${id} was posted as an array, where PHP stops with a TypeError.`);
	return v;
};
// A posted name[] list (stripslashes_deep: the values as they came).
const posted_list = (v: PhpValue, id: string): string[] => {
	if (!v || typeof v !== 'object') throw new Error(`Divi's ePanel save: ${id} was posted as a string, where PHP stops with a TypeError (array_map).`);
	return Object.values(v).map(x => posted_string(x, id));
};
const PASSWORD_MASK = '************'; // _et_epanel_password_mask()
// The request's nonce for check_ajax_referer( $action ) / check_admin_referer( $action, $field ): the first of the fields set.
const request_nonce = (wp: WP, post: Record<string, PhpValue>, fields: string[]): string | null => {
	for (const f of fields) {
		if (post[f] !== undefined && post[f] !== null) return typeof post[f] === 'string' ? post[f] as string : null;
		const g = wp.url.searchParams.get(f);
		if (g !== null) return g;
	}
	return null;
};

// @ports wp-content/themes/Divi/core/components/Updates.php ET_Core_Updates::force_update_requests 4.27.6 (on
// update_option_et_automatic_updates_options and update_site_option_…, once admin_init has made the component: ajax requests)
// @ports wp-content/themes/Divi/core/components/Updates.php ET_Core_Updates::maybe_reset_et_products_update_transient 4.27.6
// (deleted_site_transient: the ET transients go too, and force_update_requests deletes them anyway)
// @ports wp-includes/option.php get_site_transient 7.2 (single site: options; no timeout for update_themes and update_plugins)
// @ports wp-includes/option.php delete_site_transient 7.2 (single site)
// (The stored values are objects, which unserialize() here does not read: a value is empty as PHP sees it by its text.)
const FALSY = new Set(['', '0', 'b:0;', 'i:0;', 'd:0;', 'N;', 's:0:"";', 's:1:"0";', 'a:0:{}']);
async function force_update_requests(wp: WP) {
	const raw = async (name: string) => (wp.options.has(name) ? wp.options.get(name)! : (await wp.db.prepare('SELECT option_value FROM wp_options WHERE option_name = ?').bind(name).first<{ option_value: string }>())?.option_value ?? null);
	for (const name of ['update_themes', 'update_plugins', 'et_update_themes', 'et_update_plugins']) {
		const timeout = ['update_themes', 'update_plugins'].includes(name) ? null : await raw(`_site_transient_timeout_${name}`);
		const expired = timeout !== null && Number(timeout) < Date.now() / 1000; // get_site_transient() deletes it, and answers false
		const value = await raw(`_site_transient_${name}`);
		if (expired || (value !== null && !FALSY.has(value.trim()))) {
			await delete_option(wp, `_site_transient_${name}`);
			await delete_option(wp, `_site_transient_timeout_${name}`);
		}
	}
}
// What a changed option fires: update_option_et_google_api_settings (et_fb_delete_builder_assets: the Visual Builder's
// cached definitions and helpers are not made here yet, so there is nothing to delete) and
// update_option_et_automatic_updates_options (force_update_requests, in an ajax request).
async function option_updated(wp: WP, name: string, source: 'ajax' | 'js_disabled') {
	if (name === 'et_automatic_updates_options' && source === 'ajax') await force_update_requests(wp);
}

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_flush_rewrite_rules_on_post_type_integration 4.27.6
// (flush_rewrite_rules: our rewrite rules are made on each request from the permalink settings and the registered types,
// there is no rewrite_rules option to rebuild)
add_action('et_epanel_update_option', 'et_epanel_flush_rewrite_rules_on_post_type_integration', () => {}, 10, THEME);

// @ports wp-content/themes/Divi/epanel/core_functions.php epanel_save_data 4.27.6 (the builder's settings are in the dumped
// list already: et_builder_settings_init adds its callbacks, class-et-builder-settings.ts; kses_remove_filters for a user
// without unfiltered_html: nothing filters what this writes here). What it answers when it dies (die( '1' ), with a Location
// header for the no-JavaScript save and the reset), or null when it returns (an action it does not know).
// The list without what ET_Builder_Settings::add_epanel_tab_content puts in it: the wrap-builder tab, start to end.
function without_builder_tab<T>(options: T[]): T[] {
	const at = (type: string) => options.findIndex(o => o && typeof o === 'object' && (o as { type?: string; name?: string }).type === type && (o as { name?: string }).name === 'wrap-builder');
	const start = at('contenttab-wrapstart'), end = at('contenttab-wrapend');
	return start < 0 || end < start ? options : [...options.slice(0, start), ...options.slice(end + 1)];
}

async function epanel_save_data(wp: WP, source: 'ajax' | 'js_disabled', post: Record<string, PhpValue>): Promise<Response | null> {
	const die = (body: string, location?: string) => new Response(body, {
		status: location ? 302 : 200, headers: { ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8', ...(location ? { Location: location } : {}) },
	});
	if (!(await current_user_can(wp, 'edit_theme_options'))) return die('-1');
	// et_builder_settings_init(): the builder's settings (and its Builder tab in this list, et_epanel_layout_data) are set up only
	// when its framework loads, on an ajax request, or once current_screen fires for an et_*_options screen. The no-JavaScript
	// save and reset run in admin_menu, before current_screen: their list has no Builder tab (the dump's wrap-builder entries).
	const { options: all } = await et_load_core_options(wp);
	const options = source === 'ajax' ? all : without_builder_tab(all);
	if (post.action === undefined || post.action === null) return null;
	await do_action(wp, 'et_epanel_changing_options');
	const epanel = wp.url.searchParams.get('page') ?? 'core_functions.php'; // basename( __FILE__ )
	const redirect_url = sanitize_url(add_query_arg({ page: epanel }, admin_url(wp, 'admin.php')));
	const action = post.action;

	if (action === 'save_epanel' || action === 'save_epanel_temp') {
		if (source !== 'ajax' && !wp_verify_nonce(wp, request_nonce(wp, post, ['_wpnonce']), 'epanel_nonce')) return wp_nonce_ays(wp, 'epanel_nonce');
		const is_temp = action === 'save_epanel_temp';
		let updates_options: Record<string, PhpValue> = {};
		const site_updates = await get_option(wp, 'et_automatic_updates_options', false); // get_site_option(): get_option() on a single site
		if (site_updates && typeof site_updates === 'object') updates_options = { ...php_array(site_updates) };
		// $shortname .= '_' . get_current_user_id() for the temporary save: the row et_update_option writes (and the custom
		// CSS box's id it looks for) change with it.
		const shortname_ = is_temp ? `${shortname}_${wp.user?.ID ?? 0}` : shortname;
		for (const raw of options) {
			if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
			const value = raw as EpanelOption & { value_sanitize_function?: string };
			if (value.id === undefined || value.id === null) continue;
			const id = value.id, type = value.type;
			const is_builder_field = !!value.is_builder_field;
			let new_value: PhpValue | undefined; // false in the PHP code: nothing to save
			const p = post[id];
			if ((p !== undefined && p !== null) || type === 'checkbox_list') {
				if (type === 'text' || type === 'textlimit' || type === 'password') {
					const v = posted_string(p, id);
					// The password was not modified so no need to update it
					if (type === 'password' && v === PASSWORD_MASK) continue;
					if (value.validation_type !== undefined) {
						if (value.validation_type === 'number') new_value = intval(v); // saves the value as integer
						if (value.validation_type === 'url') new_value = sanitize_url(v); // esc_url_raw
						// sanitize_option( 'date_format', … ) of the slashed value: strip_tags, then wp_kses_data (no tag is left for it)
						if (value.validation_type === 'date_format') new_value = wp_kses(sanitize_option('date_format', wp_slash(v), () => '', () => {}), 'strip');
						// html is not allowed: stripslashes( wp_filter_nohtml_kses( … ) )
						if (value.validation_type === 'nohtml') new_value = wp_kses(v, 'strip');
						if (value.validation_type === 'apikey') new_value = stripslashes(sanitize_text_field(wp_slash(v)));
					} else new_value = wp_kses_post(v); // use html allowed for posts if the validation type isn't provided
				} else if (type === 'select') {
					const v = posted_string(p, id);
					// select boxes that list pages / categories save page/category ID (as integer); html is not allowed in others
					new_value = value.et_array_for !== undefined && ['pages', 'categories'].includes(value.et_array_for) ? intval(v) : sanitize_text_field(v);
				} else if (type === 'checkbox' || type === 'checkbox2') {
					new_value = 'on'; // saves 'on' value to the database, if the option is enabled
				} else if (type === 'upload') {
					new_value = sanitize_url(posted_string(p, id)); // esc_url_raw: makes sure the option is a url
				} else if (type === 'textcolorpopup' || type === 'et_color_palette') {
					new_value = sanitize_text_field(posted_string(p, id)); // the color value
				} else if (type === 'textarea') {
					const v = posted_string(p, id);
					if (value.validation_type !== undefined) {
						if (value.validation_type === 'nohtml') {
							// save custom css into wp custom css option: wp_unslash( wp_strip_all_tags( $_POST[…] ) ), slashed
							if (id === `${shortname_}_custom_css`) await wp_update_custom_css_post(wp, stripslashes(wp_strip_all_tags(wp_slash(v))));
							else new_value = wp_strip_all_tags(v);
						}
					} else new_value = v; // current_user_can( 'edit_theme_options' ): checked above
				} else if (type === 'checkboxes') {
					const list = posted_list(p, id);
					// strings, or categories / pages IDs
					new_value = value.value_sanitize_function === 'sanitize_text_field' ? list.map(sanitize_text_field) : list.map(intval);
				} else if (type === 'different_checkboxes') {
					// saves 'author/date/categories/comments' options
					new_value = posted_list(p, id).map(x => sanitize_text_field(wp_strip_all_tags(x)));
				} else if (type === 'checkbox_list') {
					// saves array of: 'value' => 'on' or 'off'. The list ET_Builder_Settings::get_registered_post_type_options
					// makes (options_callable) is the reference's, dumped.
					const raw_checked = p !== undefined && p !== null ? posted_list(p, id) : [];
					const pairs = value.options ?? [];
					const allowed_values = value.et_save_values ? pairs.map(([k]) => String(k)) : pairs.map(([, v]) => String(v));
					const list: Record<string, PhpValue> = {};
					// in_array(), loose: two numeric strings compare as numbers ("1" == "01"), others as strings.
					const numeric = (v: string) => /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/.test(v);
					const loose_equal = (a: string, b: string) => (numeric(a) && numeric(b) ? Number(a) === Number(b) : a === b);
					for (const allowed of allowed_values) list[allowed] = raw_checked.some(v => loose_equal(allowed, v)) ? 'on' : 'off';
					if (Object.keys(list).some(k => /^(0|-?[1-9]\d*)$/.test(k))) throw new Error(`Divi's ePanel option ${id}: integer keys, whose order in PHP's array is not kept here.`);
					new_value = list;
				}
			} else if (type === 'checkbox' || type === 'checkbox2') {
				new_value = is_builder_field ? 'off' : 'false';
			} else if (type === 'different_checkboxes') {
				new_value = [];
			} else await et_delete_option(wp, id, shortname_);

			if (new_value === undefined) continue;
			let is_new_global_setting = false, main = '', sub = '';
			if (value.is_global) {
				is_new_global_setting = true;
				main = value.main_setting_name !== undefined ? sanitize_text_field(value.main_setting_name) : '';
				sub = value.sub_setting_name !== undefined ? sanitize_text_field(value.sub_setting_name) : '';
			}
			// Fires before updating an ePanel option in the database.
			await do_action(wp, 'et_epanel_update_option', id, new_value);
			if (main === 'et_automatic_updates_options' && !is_temp) {
				updates_options[sub] = new_value;
				// update_site_option(): update_option( …, false ) on a single site; an option added fires add_site_option_…
				if ((await update_option_if_changed(wp, main, updates_options, 'off')) === 'updated') await option_updated(wp, main, source);
			} else {
				const written = await et_update_option(wp, id, new_value, is_new_global_setting, main, sub, shortname_);
				if (written === 'updated' && is_new_global_setting) await option_updated(wp, main, source);
			}
		}
		const saved_url = add_query_arg({ saved: 'true' }, redirect_url);
		return die('1', source === 'js_disabled' ? saved_url : undefined);
	}
	if (action === 'reset') {
		if (!wp_verify_nonce(wp, request_nonce(wp, post, ['_wpnonce_reset']), 'et-nojs-reset_epanel')) return wp_nonce_ays(wp, 'et-nojs-reset_epanel');
		for (const raw of options) {
			if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
			const value = raw as EpanelOption;
			if (value.id === undefined || value.id === null) continue;
			await et_delete_option(wp, value.id);
			if (value.std !== undefined && value.std !== null) await et_update_option(wp, value.id, value.std);
		}
		// Reset Google Maps API Key
		if (await update_option_if_changed(wp, 'et_google_api_settings', []) === 'updated') await option_updated(wp, 'et_google_api_settings', source);
		// Resets WordPress custom CSS which is synced with Options Custom CSS as of WP 4.7
		await wp_update_custom_css_post(wp, '');
		await set_theme_mod(wp, 'et_pb_css_synced', 'no');
		return die('1', add_query_arg({ reset: 'true' }, redirect_url));
	}
	return null;
}

// @ports wp-admin/admin.php 7.2 (the page hook's callback, printed between admin-header.php and admin-footer.php)
// @ports wp-content/themes/Divi/functions.php et_pb_check_options_access 4.27.6 (load-toplevel_page_et_divi_options: here
// at the start of the page, which can answer with wp_die)
// @ports wp-admin/includes/plugin.php get_admin_page_title 7.2 (the Theme Options submenu item's title)
// @ports wp-content/themes/Divi/functions.php et_add_divi_menu 4.27.6 (the no-JavaScript save and reset, which it runs on
// admin_menu for this page: here first thing on the page; admin_init has not run, so Divi's updates component is not made)
export async function et_divi_options_page(wp: WP, post: Record<string, PhpValue> = {}): Promise<Response> {
	if (post.action !== undefined && post.action !== null && await et_pb_is_allowed(wp, 'edit_theme_options')) {
		const nonce = (field: string, action: string) => post[field] !== undefined && post[field] !== null && !!wp_verify_nonce(wp, typeof post[field] === 'string' ? post[field] as string : null, action);
		if (nonce('_wpnonce', 'epanel_nonce') || (post.action === 'reset' && nonce('_wpnonce_reset', 'et-nojs-reset_epanel'))) {
			const died = await epanel_save_data(wp, 'js_disabled', post); // saves data when javascript is disabled
			if (died) return died;
		}
	}
	if (!(await et_pb_is_allowed(wp, 'theme_options'))) return wp_die(raw(esc_html("you don't have sufficient permissions to access this page")));
	const { body, footer } = await et_build_epanel(wp);
	return admin_page(wp, {
		title: 'Theme Options', hook_suffix: CORE_PAGE, screen_id: CORE_PAGE, parent_file: 'et_divi_options', submenu_file: 'et_divi_options',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' },
		body,
		// admin_footer callbacks added while the page was made, in the order they were added: the Library and Cloud apps'
		// (et_epanel_admin_js), wp_print_media_templates (wp_enqueue_media), the rollback modal (et_build_epanel)
		late: async () => fill_dumped(wp, EPANEL.library_footer) + block_editor.media_templates.replaceAll('{{siteurl}}', wp.siteurl) + footer,
	});
}

// An ajax callback's die(): what it printed, and the status (wp_die( -1, 403 ) from check_ajax_referer).
const ajax_die = (r: ThemeAjaxRequest, body: string, status = 200) => { r.died = { status }; return body; };
// @ports wp-includes/pluggable.php check_ajax_referer 7.2 (the query arg: _ajax_nonce, else _wpnonce; dies with -1, 403)
const check_ajax_referer = (wp: WP, r: ThemeAjaxRequest, action: string) => !!wp_verify_nonce(wp, request_nonce(wp, r.post, ['_ajax_nonce', '_wpnonce']), action);
// epanel_save_data( 'ajax' ), then die(): what it answered, or nothing.
async function epanel_save_ajax(wp: WP, r: ThemeAjaxRequest): Promise<string> {
	const res = await epanel_save_data(wp, 'ajax', r.post);
	return ajax_die(r, res ? await res.text() : '', res?.status ?? 200);
}

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_save_callback 4.27.6
add_action('wp_ajax_save_epanel', 'et_epanel_save_callback', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!check_ajax_referer(wp, r, 'epanel_nonce')) return ajax_die(r, '-1', 403);
	return epanel_save_ajax(wp, r);
}, 10, THEME);
// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_save_temp_callback 4.27.6
add_action('wp_ajax_save_epanel_temp', 'et_epanel_save_temp_callback', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!(await current_user_can(wp, 'edit_theme_options'))) return ajax_die(r, '');
	if (!check_ajax_referer(wp, r, 'et_core_save_theme_options')) return ajax_die(r, '-1', 403);
	return epanel_save_ajax(wp, r);
}, 10, THEME);
