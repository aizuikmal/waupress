// ← wp-content/themes/Divi/epanel/core_functions.php: ePanel, Divi's Theme Options page (admin.php?page=et_divi_options,
// Divi's top-level menu page; functions.php's et_add_divi_menu hooks the parts below onto it). The page prints the
// options list (options_divi.ts) with the current et_divi values. Divi's prebuilt bundles on the page (the Theme Options
// Library app, the Divi Library and Cloud apps) and the code editor are set up from what the reference registers for
// them (epanel.json, npm run upstream epanel). Saving (save_epanel, and the no-JavaScript save and reset) is not ported yet.
import type { WP } from '../../../../wp-settings';
import type { PhpValue } from '../../../../php';
import { esc_attr, esc_html, raw } from '../../../../html';
import { admin_page } from '../../../../wp-admin/admin-header';
import { current_user_can } from '../../../../wp-includes/capabilities';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style, wp_add_inline_style } from '../../../../wp-includes/class-wp-scripts';
import { esc_textarea, esc_url, sanitize_text_field, wpautop } from '../../../../wp-includes/formatting';
import { wp_die, wp_nonce_field } from '../../../../wp-includes/functions';
import { wp_get_custom_css } from '../../../../wp-includes/class-wp-customize-manager';
import { wp_enqueue_media } from '../../../../wp-includes/media';
import { get_option } from '../../../../wp-includes/option';
import { wp_create_nonce } from '../../../../wp-includes/pluggable';
import { add_action, add_filter, do_action } from '../../../../wp-includes/plugin';
import { get_post } from '../../../../wp-includes/post';
import { apply_the_title } from '../../../../wp-includes/post-template';
import { get_cat_name } from '../../../../wp-includes/taxonomy';
import { admin_url } from '../../../../wp-settings';
import block_editor from '../../../../wp-includes/block-editor.json' with { type: 'json' };
import { et_get_option, php_empty, strval } from './custom_functions';
import { et_load_core_options, EPANEL, type EpanelOption } from '../options_divi';
import { et_core_load_main_fonts, et_get_safe_localization } from '../core/functions';
import { modal, portability_assets, type Portability } from '../core/components/Portability';
import { render_epanel_option } from '../core/components/VersionRollback';
import { et_builder_portability_link, et_pb_is_allowed } from '../includes/builder/core';
import { apply_dumped_assets, fill_dumped } from '../core/dumped-assets';
import { THEME } from '../theme';

const CORE_PAGE = 'toplevel_page_et_divi_options'; // the page hook of add_menu_page( …, 'et_divi_options', 'et_build_epanel' )
const themename = 'Divi';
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
		currentTheme: themename, // et_core_get_theme_info( 'Name' )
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
	if (truthy(q.get('saved'))) out += `<div id="message" class="updated fade"><p><strong>${esc_html(themename)} ${esc_html('settings saved.')}</strong></p></div>`;
	if (truthy(q.get('reset'))) out += `<div id="message" class="updated fade"><p><strong>${esc_html(themename)} ${esc_html('settings reset.')}</strong></p></div>`;

	out += `\n\t\t<div id="wrapper">\n\t\t  <div id="panel-wrap">\n\n\n\t\t\t<div id="epanel-top">\n\t\t\t\t<button class="et-save-button" id="epanel-save-top">${esc_html('Save Changes')}</button>\n\t\t\t</div>\n\n\t\t\t<form method="post" id="main_options_form" enctype="multipart/form-data">\n\t\t\t\t<div id="epanel-wrapper">\n\t\t\t\t\t<div id="epanel" class="et-onload">\n\t\t\t\t\t\t<div id="epanel-content-wrap">\n\t\t\t\t\t\t\t<div id="epanel-content">\n\t\t\t\t\t\t\t\t<div id="epanel-header">\n\t\t\t\t\t\t\t\t\t<h1 id="epanel-title">`;
	out += esc_html('%s Theme Options').replace('%s', esc_html(themename));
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

// @ports wp-admin/admin.php 7.2 (the page hook's callback, printed between admin-header.php and admin-footer.php)
// @ports wp-content/themes/Divi/functions.php et_pb_check_options_access 4.27.6 (load-toplevel_page_et_divi_options: here
// at the start of the page, which can answer with wp_die)
// @ports wp-admin/includes/plugin.php get_admin_page_title 7.2 (the Theme Options submenu item's title)
export async function et_divi_options_page(wp: WP): Promise<Response> {
	if (wp.req.method === 'POST') throw new Error("Divi's Theme Options save and reset without JavaScript (epanel_save_data 'js_disabled') are not ported yet.");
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

// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_save_callback 4.27.6 (not ported yet: epanel_save_data)
add_action('wp_ajax_save_epanel', 'et_epanel_save_callback', async (wp: WP) => {
	if (!(await current_user_can(wp, 'edit_theme_options'))) return '-1';
	throw new Error("Divi's Theme Options save (save_epanel: epanel_save_data) is not ported yet.");
}, 10, THEME);
// @ports wp-content/themes/Divi/epanel/core_functions.php et_epanel_save_temp_callback 4.27.6 (not ported yet: epanel_save_data)
add_action('wp_ajax_save_epanel_temp', 'et_epanel_save_temp_callback', () => {
	throw new Error("Divi's Theme Options temporary save (save_epanel_temp: epanel_save_data) is not ported yet.");
}, 10, THEME);
