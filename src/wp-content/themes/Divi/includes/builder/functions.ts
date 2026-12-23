// ← wp-content/themes/Divi/includes/builder/functions.php: the builder's front-end helpers.
import type { WP } from '../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_override_extra, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { admin_url, is_admin } from '../../../../../wp-settings';
import { add_action, add_filter, apply_filters } from '../../../../../wp-includes/plugin';
import { get_post_meta } from '../../../../../wp-includes/post';
import { esc_attr, esc_html } from '../../../../../html';
import { do_shortcode, shortcode_tag_names } from '../../../../../wp-includes/shortcodes';
import type { Post, QueryVars, WP_Query } from '../../../../../wp-includes/class-wp-query';
import { get_post_author, get_the_author } from '../../../../../wp-includes/author-template';
import { comments_open, get_comments_number } from '../../../../../wp-includes/comment-template';
import { add_query_arg, number_format_i18n } from '../../../../../wp-includes/functions';
import { get_the_time } from '../../../../../wp-includes/general-template';
import { get_terms, get_the_term_list } from '../../../../../wp-includes/taxonomy';
import type { WP_Admin_Bar } from '../../../../../wp-includes/admin-bar';
import { can_post } from '../../../../../wp-includes/capabilities';
import { esc_url, sanitize_text_field } from '../../../../../wp-includes/formatting';
import { get_provider } from '../../../../../wp-includes/class-wp-oembed';
import { get_author_posts_url, get_permalink } from '../../../../../wp-includes/link-template';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { et_builder_portability_link, et_pb_get_all_roles_list, et_pb_is_allowed, et_pb_is_pagebuilder_used } from './core';
import { convert_smart_quotes_and_amp, module_slugs } from './class-et-builder-element';
import { et_get_option, et_update_option, php_empty, strval } from '../../epanel/custom_functions';
import { admin_page } from '../../../../../wp-admin/admin-header';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { wp_roles } from '../../../../../wp-includes/user';
import { et_core_get_roles_by_capabilities, et_core_load_main_fonts } from '../../core/functions';
import { et_pb_roles_portability_view } from '../../core/components/Portability';
import ROLE_EDITOR_DUMP from './role-editor.json' with { type: 'json' };
import { get_option, set_transient, update_option } from '../../../../../wp-includes/option';
import type { PhpValue } from '../../../../../php';
import { et_builder_framework_returns_early, et_builder_should_load_framework, et_pb_prep_code_module_for_wpautop } from './core';
import { ET_CORE_VERSION, et_core_use_google_fonts } from '../../core/functions';
import { ET_INIT, THEME } from '../../theme';
import { google_fonts_feature } from './class-et-builder-google-fonts-feature';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_preconnect_google_fonts 4.27.6
add_action('wp_enqueue_scripts', 'et_builder_preconnect_google_fonts', async (wp: WP) => {
	const output_inline = await (await google_fonts_feature(wp)).is_option_enabled('google_fonts_inline');
	return output_inline && await et_core_use_google_fonts(wp) ? '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />' : '';
}, 9, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_add_admin_bar_link 4.27.6 (a singular post, page or
// project the user can edit; the Role Editor's permissions and the Theme Builder are not ported yet: allowed, unused)
add_action('admin_bar_menu', 'et_fb_add_admin_bar_link', async (wp: WP, bar: WP_Admin_Bar) => {
	const q = wp.globals.wp_query;
	const post = wp.globals.post;
	if (!q || !q.is_singular || !post || !['post', 'page', 'project'].includes(post.post_type)) return; // et_builder_fb_enabled_for_post()
	if (!(await can_post(wp, post, 'edit'))) return;
	const page_url = get_permalink(wp, post); // et_fb_get_page_url()
	const url = await et_pb_is_pagebuilder_used(wp, post.ID)
		? `${page_url}${page_url.includes('?') ? '&' : '?'}et_fb=1&PageSpeed=off` // et_fb_get_builder_url()
		: `${page_url}${page_url.includes('?') ? '&' : '?'}et_fb_activation_nonce=${wp_create_nonce(wp, `et_fb_activation_nonce_${post.ID}`)}`;
	bar.add_menu({ id: 'et-use-visual-builder', title: esc_html('Enable Visual Builder'), href: esc_url(url) });
}, 999, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_admin_scripts_styles 4.27.6 (the Divi menu's stylesheet,
// the widgets screen's widget area maker; no backend builder: the block editor is on). Added when the builder loads
// (et_setup_builder on init), so after the theme's after_setup_theme hooks.
export function et_pb_admin_hooks() {
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_register_assets 4.27.6 (on init, 11; wp-admin has no
	// init action yet, so there it runs as the first admin_enqueue_scripts callback, before anything can enqueue the picker.
	// WordPress 7.2 registers iris and wp-color-picker already, so those two registrations change nothing; wp_localize_script
	// sets the handle's data, written as its `data` field so a dumped screen's own value for it replaces it)
	const et_builder_register_assets = (wp: WP) => {
		wp_register_script(wp, 'wp-color-picker-alpha', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/scripts/ext/wp-color-picker-alpha.min.js`, ['jquery', 'wp-color-picker'], ET_CORE_VERSION, true); // ET_BUILDER_URI, ET_BUILDER_VERSION
		const l10n = { clear: esc_html('Clear'), defaultString: esc_html('Default'), pick: esc_html('Select Color') };
		wp_override_extra(wp, 'scripts', 'wp-color-picker', { data: `var wpColorPickerL10n = ${JSON.stringify(l10n)};` });
	};
	add_action('init', 'et_builder_register_assets', et_builder_register_assets, 11, THEME);

	// @ports wp-content/themes/Divi/includes/builder/functions.php et_font_subset_force_check 4.27.6
	add_action('after_switch_theme', 'et_font_subset_force_check', async (wp: WP) => {
		if (!(await et_get_option(wp, 'divi_skip_font_subset_force', false))) await et_update_option(wp, 'divi_skip_font_subset_force', true);
	}, 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_theme_or_plugin_updated_cb 4.27.6 (et_fb_delete_builder_assets:
	// the Visual Builder's cached definitions and helpers are not made here yet, so there is nothing to delete)
	add_action('after_switch_theme', 'et_builder_theme_or_plugin_updated_cb', async (wp: WP) => {
		await et_update_option(wp, 'et_pb_clear_templates_cache', true);
	}, 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_prepare_bfb 4.27.6 (et_builder_toggle_bfb: the theme's
	// et_builder_action_toggle_bfb, et_update_option into the et_bfb_settings option)
	add_action('after_switch_theme', 'et_builder_prepare_bfb', async (wp: WP) => {
		const settings = await get_option(wp, 'et_bfb_settings', false);
		const bfb: Record<string, PhpValue> = settings && typeof settings === 'object' && !Array.isArray(settings) ? { ...(settings as Record<string, PhpValue>) } : {};
		if (bfb.enable_bfb === 'on' || bfb.toggle_bfb === 'on') return;
		// Enable BFB for all users, and set the flag to not force toggle BFB more than once.
		await update_option(wp, 'et_bfb_settings', { ...bfb, enable_bfb: 'on' });
		await update_option(wp, 'et_bfb_settings', { ...bfb, enable_bfb: 'on', toggle_bfb: 'on' });
		await set_transient(wp, 'et_builder_show_bfb_welcome_modal', true, 0);
	}, 10, THEME);
	add_action('admin_enqueue_scripts', 'et_builder_register_assets', et_builder_register_assets, -1e9, THEME);
	// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::__construct 4.27.6 (its admin_init callback:
	// Library.php loads where the builder framework does)
	add_action('admin_init', 'ET_Builder_Library::update_old_layouts', async (wp: WP) => {
		if (!(await et_builder_should_load_framework(wp))) return;
		const { update_old_layouts } = await import('./feature/Library'); // (Library.ts adds hooks when it loads: framework.ts loads it)
		await update_old_layouts(wp);
	}, 10, THEME);
	add_action('admin_enqueue_scripts', 'et_pb_admin_scripts_styles', async (wp: WP, hook: string) => {
		wp_register_style(wp, 'library-menu-styles', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/styles/library_menu.css`, [], ET_CORE_VERSION); // ET_BUILDER_VERSION
		wp_enqueue_style(wp, 'library-menu-styles');
		if (hook === 'widgets.php') {
			const uri = `${wp.siteurl}/wp-content/themes/Divi/includes/builder`; // ET_BUILDER_URI
			wp_register_script(wp, 'et_pb_widgets_js', `${uri}/scripts/ext/widgets.js`, ['jquery'], ET_CORE_VERSION, true);
			wp_enqueue_script(wp, 'et_pb_widgets_js');
			const options = {
				ajaxurl: admin_url(wp, 'admin-ajax.php'),
				et_admin_load_nonce: wp_create_nonce(wp, 'et_admin_load_nonce'),
				widget_info: `<div id="et_pb_widget_area_create"><p>${esc_html('Here you can create new widget areas for use in the Sidebar module')}.</p><p>${esc_html('Note: Naming your widget area "sidebar 1", "sidebar 2", "sidebar 3", "sidebar 4" or "sidebar 5" will cause conflicts with this theme')}.</p><p><label>${esc_html('Widget Name')} <input id="et_pb_new_widget_area_name" value="" /></label><button class="button button-primary et_pb_create_widget_area">${esc_html('Create')}</button></p><p class="et_pb_widget_area_result"></p></div>`,
				delete_string: esc_html('Delete'),
			};
			wp_localize_script(wp, 'et_pb_widgets_js', 'et_pb_options', await apply_filters(wp, 'et_pb_options_admin', options));
			wp_register_style(wp, 'et_pb_widgets_css', `${uri}/styles/widgets.css`, [], ET_CORE_VERSION);
			wp_enqueue_style(wp, 'et_pb_widgets_css');
			return;
		}
		// The block editor is on (et_core_is_gutenberg_enabled): no backend builder assets.
	}, 10, THEME);
	add_action('admin_enqueue_scripts', 'et_pb_load_roles_admin', et_pb_load_roles_admin, 10, THEME);
}

// ---- The Role Editor (Divi → Role Editor, admin.php?page=et_divi_role_editor) ----

const ROLE_EDITOR_PAGE = 'divi_page_et_divi_role_editor'; // the page hook of add_submenu_page( 'et_divi_options', …, 'et_divi_role_editor' )
// One option of the list (a yes/no switch) and one section, as the reference's et_pb_all_role_options() returns them
// (role-editor.json): the role lists of `applicability` that et_core_get_roles_by_capabilities() made are markers,
// "%roles:<capability>,…%", worked out here from this site's roles.
type RoleOption = { name?: PhpValue; applicability?: PhpValue; capabilities?: PhpValue };
type RoleSection = { section_title?: PhpValue; applicability?: PhpValue; options?: [string, RoleOption][] };
const ROLE_EDITOR = ROLE_EDITOR_DUMP as unknown as { version: string; hook?: string; role_options?: [string, RoleSection][] };
const list_of = (v: PhpValue | undefined): PhpValue[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
async function applicability_of(wp: WP, v: PhpValue): Promise<PhpValue> {
	const marker = Array.isArray(v) && v.length === 1 && typeof v[0] === 'string' ? /^%roles:(.*)%$/.exec(v[0]) : null;
	return marker ? et_core_get_roles_by_capabilities(wp, marker[1].split(',')) : v;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_all_role_options 4.27.6 (the list as the reference makes
// it on this page, role-editor.json: every builder module by name, the settings tabs and types, the Support Center's and
// Dashboard's add_et_builder_role_options callbacks, the theme-only options, one option per registered portability. Of the
// portabilities, the Code Snippets' is registered only while the user may use the Divi Library, the Theme Builder's only
// while they may use the Theme Builder; the others for a user who can edit_theme_options and edit_posts)
async function et_pb_all_role_options(wp: WP): Promise<[string, RoleSection][]> {
	if (!ROLE_EDITOR.version || !ROLE_EDITOR.role_options) throw new Error("BINA's Role Editor options are not dumped yet (npm run upstream role-editor).");
	if (!(await current_user_can(wp, 'edit_theme_options')) || !(await current_user_can(wp, 'edit_posts'))) throw new Error("BINA's Role Editor for a user who cannot edit_theme_options and edit_posts (fewer portabilities registered) is not ported yet.");
	const registered: Record<string, boolean> = {
		et_code_snippets_portability: await et_pb_is_allowed(wp, 'divi_library'),
		et_theme_builder_portability: await et_pb_is_allowed(wp, 'theme_builder'),
	};
	const out: [string, RoleSection][] = [];
	for (const [id, section] of ROLE_EDITOR.role_options) {
		const options: [string, RoleOption][] = [];
		for (const [capability, o] of section.options ?? []) {
			if (id === 'portability' && registered[capability] === false) continue;
			options.push([capability, 'applicability' in o ? { ...o, applicability: await applicability_of(wp, o.applicability ?? null) } : o]);
		}
		out.push([id, { ...section, ...('applicability' in section ? { applicability: await applicability_of(wp, section.applicability ?? null) } : {}), options }]);
	}
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_generate_capabilities_output 4.27.6 (once a role lacks
// what an option needs, every later option that needs something is left out too, as there)
async function et_pb_generate_capabilities_output(wp: WP, cap_array: [string, RoleOption][], role: string): Promise<string> {
	let output = '';
	if (!cap_array.length) return output;
	let user_has_all_capabilities = true;
	const role_obj = (await wp_roles(wp))[role]; // get_role()
	// @ports wp-includes/class-wp-role.php WP_Role::has_cap 7.2 (no role_has_cap callbacks)
	const has_cap = (cap: string) => {
		if (!role_obj) throw new Error(`Divi's Role Editor: the role ${role} is not registered (PHP stops on has_cap of null).`);
		return !php_empty((role_obj.capabilities as Record<string, PhpValue>)[cap]);
	};
	for (const [capability, details] of cap_array) {
		if (!php_empty(details.applicability) && !list_of(details.applicability).includes(role)) continue;
		// $capability_details['capabilities'] is an array of capabilities that are required to see this option.
		if (details.capabilities !== undefined && details.capabilities !== null) {
			if (typeof details.capabilities === 'string' && !has_cap(details.capabilities)) user_has_all_capabilities = false;
			else if (details.capabilities && typeof details.capabilities === 'object') {
				for (const c of list_of(details.capabilities)) if (!has_cap(strval(c))) { user_has_all_capabilities = false; break; }
			}
			if (!user_has_all_capabilities) continue;
		}
		const allowed = await et_pb_is_allowed(wp, capability, role);
		output += `<div class="et_pb_capability_option">\n\t\t\t\t\t\t<span class="et_pb_capability_title">${esc_html(strval(details.name))}</span>\n\t\t\t\t\t\t<div class="et_pb_yes_no_button_wrapper">\n\t\t\t\t\t\t\t<div class="et_pb_yes_no_button et_pb_on_state">\n\t\t\t\t\t\t\t\t<span class="et_pb_value_text et_pb_on_value">${esc_html('Enabled')}</span>\n\t\t\t\t\t\t\t\t<span class="et_pb_button_slider"></span>\n\t\t\t\t\t\t\t\t<span class="et_pb_value_text et_pb_off_value">${esc_html('Disabled')}</span>\n\t\t\t\t\t\t\t</div>\n\t\t\t\t\t\t\t<select name="${esc_attr(capability)}" id="${esc_attr(capability)}" class="et-pb-main-setting regular-text">\n\t\t\t\t\t\t\t\t<option value="on" ${allowed ? " selected='selected'" : ''}>Yes</option>\n\t\t\t\t\t\t\t\t<option value="off" ${!allowed ? " selected='selected'" : ''}>No</option>\n\t\t\t\t\t\t\t</select>\n\t\t\t\t\t\t</div>\n\t\t\t\t\t</div>`;
	}
	return output;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_generate_roles_tab 4.27.6
async function et_pb_generate_roles_tab(wp: WP, all_role_options: [string, RoleSection][], role: string): Promise<string> {
	let form_sections = '';
	// generate all sections of the form for current role.
	for (const [, capability_options] of all_role_options) {
		if (capability_options.applicability !== undefined && capability_options.applicability !== null && !list_of(capability_options.applicability).includes(role)) continue;
		const title = php_empty(capability_options.section_title) ? '' : `<h4 class="et_pb_roles_divider">${esc_html(strval(capability_options.section_title))} <span class="et_pb_toggle_all"></span></h4>`;
		form_sections += `<div class="et_pb_roles_section_container">\n\t\t\t\t\t${title}\n\t\t\t\t\t<div class="et_pb_roles_options_internal">\n\t\t\t\t\t\t${await et_pb_generate_capabilities_output(wp, capability_options.options ?? [], role)}\n\t\t\t\t\t</div>\n\t\t\t\t</div>`;
	}
	const notice = esc_html('Using the Divi Role Editor, you can limit the types of actions that can be taken by WordPress users of different roles. This is a great way to limit the functionality available to your customers or guest authors to ensure that they only have the necessary options available to them.');
	return `<div class="et_pb_roles_options_container et_pb_role-${esc_attr(role)}_options${role === 'administrator' ? ' active-container' : ''}">\n\t\t\t<p class="et_pb_roles_notice">${notice}</p>\n\t\t\t<form id="et_pb_${esc_attr(role)}_role" data-role_id="${esc_attr(role)}">\n\t\t\t\t${form_sections}\n\t\t\t</form>\n\t\t</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_display_role_editor 4.27.6 (what it prints)
async function et_pb_display_role_editor(wp: WP): Promise<string> {
	const all_role_options = await et_pb_all_role_options(wp);
	let option_tabs = '', menu_tabs = '';
	for (const [role, role_title] of await et_pb_get_all_roles_list(wp)) {
		option_tabs += await et_pb_generate_roles_tab(wp, all_role_options, role);
		menu_tabs += `<a href="#" class="et-pb-layout-buttons${role === 'administrator' ? ' et_pb_roles_active_menu' : ''}" data-open_tab="et_pb_role-${esc_attr(role)}_options" title="${esc_attr(role_title)}">\n\t\t\t\t<span>${esc_html(role_title)}</span>\n\t\t\t</a>`;
	}
	const portability = await et_builder_portability_link(wp, 'et_pb_roles', await et_pb_roles_portability_view(wp), { class: 'et-pb-layout-buttons et-pb-portability-button' });
	return `<div class="et_pb_roles_main_container">\n\t\t\t<a href="#" id="et_pb_save_roles" class="button button-primary button-large">${esc_html('Save Divi Roles')}</a>\n\t\t\t<h3 class="et_pb_roles_title"><span>${esc_html('Divi Role Editor')}</span></h3>\n\t\t\t<div id="et_pb_main_container" class="post-type-page">\n\t\t\t\t<div id="et_pb_layout_controls">\n\t\t\t\t\t${menu_tabs}\n\t\t\t\t\t<a href="#" class="et-pb-layout-buttons et-pb-layout-buttons-reset" title="Reset all settings">\n\t\t\t\t\t\t<span class="icon"></span><span class="label">Reset</span>\n\t\t\t\t\t</a>\n\t\t\t\t\t${portability}\n\t\t\t\t</div>\n\t\t\t</div>\n\t\t\t<div class="et_pb_roles_container_all">\n\t\t\t\t${option_tabs}\n\t\t\t</div>\n\t\t</div>`;
}

// The Role Editor page: Divi's menu adds it with et_pb_display_role_editor as its callback (manage_options).
// @ports wp-admin/includes/plugin.php get_admin_page_title 7.2 (the Role Editor submenu item's title)
export async function et_divi_role_editor_page(wp: WP): Promise<Response> {
	return admin_page(wp, {
		title: 'Role Editor', hook_suffix: ROLE_EDITOR_PAGE, screen_id: ROLE_EDITOR_PAGE, parent_file: 'et_divi_options', submenu_file: 'et_divi_role_editor',
		screen: { help_tabs: [], help_sidebar: '', nonce: '' },
		body: await et_pb_display_role_editor(wp),
	});
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_load_roles_admin 4.27.6 (ET_BUILDER_URI, ET_BUILDER_VERSION)
async function et_pb_load_roles_admin(wp: WP, hook: string) {
	// load scripts only on role editor page.
	if (hook !== ROLE_EDITOR_PAGE) return; // et_pb_load_roles_admin_hook: no callbacks
	const uri = `${wp.siteurl}/wp-content/themes/Divi/includes/builder`;
	et_core_load_main_fonts(wp);
	wp_register_style(wp, 'builder-roles-editor-styles', `${uri}/styles/roles_style.css`, ['et-core-admin'], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'builder-roles-editor-styles');
	wp_register_script(wp, 'builder-roles-editor-scripts', `${uri}/scripts/roles_admin.js`, ['jquery'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'builder-roles-editor-scripts');
	wp_localize_script(wp, 'builder-roles-editor-scripts', 'et_pb_roles_options', {
		ajaxurl: admin_url(wp, 'admin-ajax.php'),
		et_roles_nonce: wp_create_nonce(wp, 'et_roles_nonce'),
		modal_title: esc_html('Reset Roles'),
		modal_message: esc_html('All of your current role settings will be set to defaults. Do you wish to proceed?'),
		modal_yes: 'Yes', // et_builder_i18n()
		modal_no: 'No',
	});
}

// ---- Builder content in the_content ----

// PCRE's \s (no /u): JavaScript's would also match Unicode spaces.
const S = ' \\t\\n\\x0B\\f\\r';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_shortcodes 4.27.6
// The line breaks and paragraphs wpautop() put around the builder's shortcodes, taken out.
export function et_pb_fix_shortcodes(content: string, is_raw_content = false): string {
	if (content.includes('data-et-target-link=')) content = content.replaceAll(' data-et-target-link=', ' target=');
	if (is_raw_content) content = convert_smart_quotes_and_amp(et_builder_replace_code_content_entities(content));
	const shortcode = `(\\[\\/?(${module_slugs.join('|')})[^\\]]*\\])`;
	content = content.replace(new RegExp(`${shortcode}[${S}*|\\n]*(<br[${S}]*\\/?>|<\\/p>|\\n)+`, 'g'), '$1');
	return content.replace(new RegExp(`(<br[${S}]*\\/?>|<p>|\\n)+[${S}*|\\n]*${shortcode}`, 'g'), '$2');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_the_content_prep_code_module_for_wpautop 4.27.6
add_filter('the_content', 'et_pb_the_content_prep_code_module_for_wpautop', async (wp: WP, content: string) => {
	const post = wp.globals.post;
	if (post && (await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on') content = et_pb_prep_code_module_for_wpautop(content);
	return content;
}, 0, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_replace_code_content_entities 4.27.6
// The do_shortcode() replaces square brackers with html entities, convert them back to make sure js code works ok.
export const et_builder_replace_code_content_entities = (content: string) => content.replaceAll('&#091;', '[').replaceAll('&#093;', ']').replaceAll('&#215;', 'x');

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_convert_line_breaks 4.27.6
// We use placeholders to preserve the line-breaks, convert them back to "\n" (the <p> tags and new lines wpautop added go).
export function et_builder_convert_line_breaks(content: string, line_breaks_format = '\n'): string {
	content = content.replace(/\n/g, '').replace(/<p>/gi, '').replace(/<\/p>/gi, '');
	for (const holder of ['<!\u2013 [et_pb_line_break_holder] \u2013>', '<!-- [et_pb_line_break_holder] -->', '||et_pb_line_break_holder||']) content = content.replaceAll(holder, line_breaks_format);
	content = content.replaceAll('<!\u2013- [et_pb_br_holder] -\u2013>', '<br />');
	// convert the <pee tags back to <p (see et_pb_prep_code_module_for_wpautop()).
	return content.replaceAll('<pee', '<p').replaceAll('</pee>', '</p> ');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_process_header_level 4.27.6
export const et_pb_process_header_level = (new_level: string, default_level: string) => (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(new_level) ? new_level : default_level);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_alignment 4.27.6 (left to right)
export const et_pb_get_alignment = (key: string) => (key === 'force_left' ? 'left' : key === 'justified' ? 'justify' : key);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_accent_color 4.27.6 (no et_builder_accent_color filters)
export const et_builder_accent_color = async (wp: WP, default_color = '#7EBEC5') => String(await et_get_option(wp, 'accent_color', default_color));

// floatval() of a string, printed as PHP prints a float.
const floatval_string = (value: string) => String(Number.parseFloat(value) || 0);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_sanitize_input_unit 4.27.6 (no !important, no default unit)
export function et_sanitize_input_unit(value: string): string {
	if (value.endsWith('!important')) throw new Error(`BINA's !important values ("${value}") are not ported yet.`);
	for (const units of [['deg', 'rem'], ['em', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw', 'ms'], ['%', 'x']]) {
		const unit = value.slice(-units[0].length);
		if (units.includes(unit)) return floatval_string(value) + unit;
	}
	return `${floatval_string(value)}px`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_acceptable_css_string_values 4.27.6 (no filters)
const ACCEPTABLE_CSS_STRING_VALUES: Record<string, string[]> = {
	width: ['auto', 'inherit', 'initial', 'unset', ''], 'max-width': ['none', 'inherit', 'initial', 'unset'], margin: ['auto', 'inherit', 'initial', 'unset'],
	padding: ['inherit', 'initial', 'unset'], height: ['auto', 'inherit', 'initial', 'unset', ''], 'min-height': ['auto', 'inherit', 'initial', 'unset'],
	'max-height': ['none', 'inherit', 'initial', 'unset'], 'z-index': ['auto'], 'line-height': [''],
	'font-size': ['%', 'em', 'rem', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw'], 'background-size': ['auto', ''],
};

// A PHP float as a string (strval( floatval() )): whole numbers without a decimal point.
const php_float_string = (n: number) => (Number.isFinite(n) ? String(n) : '0');

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_process_range_value 4.27.6 (no
// et_builder_processed_range_value filters)
// @ports wp-content/themes/Divi/core/components/data/Utils.php ET_Core_Data_Utils::to_css_decimal 4.27.6
export function et_builder_process_range_value(range: string, option_type = ''): string {
	range = range.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	// floatval(): the number the value starts with (0 without one).
	const range_digit = range !== 'none' ? php_float_string(Number.parseFloat(range) || 0) : '';
	// str_replace() with an empty search changes nothing.
	let range_string = range_digit === '' ? range : range.replaceAll(range_digit, '');
	if (option_type !== '' && (ACCEPTABLE_CSS_STRING_VALUES[option_type] ?? []).includes(range)) return range;
	if (range_string === '') range_string = option_type === 'line_height' && Number(range_digit) <= 3 ? 'em' : 'px';
	return range_digit + range_string;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_element_style_css 4.27.6
// A margin or padding value ("top|right|bottom|left|…") as its four declarations.
export function et_builder_get_element_style_css(value: string, property = 'margin', use_important = false): string {
	const values = value.split('|').map(v => v.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''));
	let element_style = '';
	['top', 'right', 'bottom', 'left'].forEach((position, i) => {
		if (values[i] === undefined || values[i] === '') return;
		element_style += `${esc_attr(property)}-${esc_attr(position)}: ${esc_attr(et_builder_process_range_value(values[i], property))}${use_important ? ' !important' : ''}; `;
	});
	return element_style.replace(/[ \t\n\r\0\x0B]+$/, '');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_extract_items 4.27.6
// A Pricing Table's lines ("+ included", "- excluded"), as its pricing items.
export async function et_pb_extract_items(wp: WP, content: string): Promise<string> {
	let output = '';
	let first_character = '';
	// array_filter(): the empty lines (and "0") go.
	const lines = content.replaceAll('<p>', '\n').replaceAll('</p>', '\n').replaceAll('<br />', '\n').split('\n').filter(line => line !== '' && line !== '0');
	for (let line of lines) {
		line = line.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
		if (line.startsWith('&#8211;')) line = `-${line.slice(7)}`;
		if (line === '') continue;
		first_character = line[0];
		if (['-', '+'].includes(first_character)) line = line.slice(1).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
		output += `[et_pb_pricing_item available="${first_character === '-' ? 'off' : 'on'}"]${line}[/et_pb_pricing_item]`;
	}
	return do_shortcode(wp, output);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_builder_shortcodes 4.27.6 (no Theme Builder layouts)
add_filter('the_content', 'et_pb_fix_builder_shortcodes', async (wp: WP, content: string) => {
	if (is_admin(wp)) return content;
	const post = wp.globals.post;
	const is_singular = !!wp.globals.wp_query?.is_singular && !!post && (await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on';
	return is_singular ? et_pb_fix_shortcodes(content) : content;
}, 10, THEME);

// ---- Post-based modules' helpers (Blog, Post Title) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_the_author_posts_link 4.27.6 (global $authordata: the
// post's author; no the_author_posts_link filters)
export async function et_pb_get_the_author_posts_link(wp: WP, post: Post): Promise<string> {
	const authordata = await get_post_author(wp, post);
	// If $authordata is empty, don't continue.
	if (!authordata) return '';
	const author = await get_the_author(wp, post);
	return `<a href="${esc_url(get_author_posts_url(wp, authordata))}" title="${esc_attr(`Posts by ${author}`)}" rel="author">${author}</a>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_comments_popup_link 4.27.6 (no comments_number filters)
export function et_pb_get_comments_popup_link(wp: WP, post: Post, zero: string | false = false, one: string | false = false, more: string | false = false): string {
	const number = get_comments_number(post);
	if (number === 0 && !comments_open(wp, post) && post.ping_status !== 'open') return ''; // pings_open()
	let output: string;
	if (number > 1) output = (more === false ? '% Comments' : more).replaceAll('%', number_format_i18n(number));
	else if (number === 0) output = zero === false ? 'No Comments' : zero;
	else output = one === false ? '1 Comment' : one;
	return `<span class="comments-number"><a href="${esc_url(`${get_permalink(wp, post)}#respond`)}">${esc_html(output)}</a></span>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_postinfo_meta 4.27.6 (the categories of a post: not ported yet)
export async function et_pb_postinfo_meta(wp: WP, post: Post, postinfo: string[], date_format: string, comment_zero: string, comment_one: string, comment_more: string): Promise<string> {
	const postinfo_meta: string[] = [];
	if (postinfo.includes('author')) postinfo_meta.push(` ${esc_html('by')} <span class="author vcard">${await et_pb_get_the_author_posts_link(wp, post)}</span>`);
	if (postinfo.includes('date')) postinfo_meta.push(`<span class="published">${esc_html(get_the_time(wp, date_format, post))}</span>`);
	if (postinfo.includes('categories')) throw new Error("Divi's post info categories (get_the_category_list) are not ported yet.");
	if (postinfo.includes('comments')) postinfo_meta.push(et_pb_get_comments_popup_link(wp, post, comment_zero, comment_one, comment_more));
	return postinfo_meta.filter(Boolean).join(' | ');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_category_taxonomy 4.27.6 (posts and pages)
const et_builder_get_category_taxonomy = (post_type: string): string | false => {
	if (post_type === 'page') return false;
	if (post_type === 'post') return 'category';
	throw new Error(`BINA's category taxonomy of the ${post_type} post type is not ported yet.`);
};

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_the_term_list 4.27.6
export async function et_builder_get_the_term_list(wp: WP, post: Post, separator = ''): Promise<string> {
	const taxonomy = et_builder_get_category_taxonomy(post.post_type);
	return taxonomy ? get_the_term_list(wp, post.ID, taxonomy, '', separator) : '';
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_delete_post_first_video 4.27.6 (not a video post: the content)
export async function et_delete_post_first_video(wp: WP, content: string): Promise<string> {
	if ((await et_pb_post_format(wp)) !== 'video') return content;
	throw new Error("Divi's video post format (et_get_first_video) is not ported yet.");
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_strip_shortcodes 4.27.6
// Strip builder shortcodes only, leaving default WordPress shortcodes intact.
export function et_strip_shortcodes(wp: WP, content: string, truncate_post_based_shortcodes_only = false): string {
	content = content.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // trim()
	const strip_content_shortcodes = truncate_post_based_shortcodes_only
		? ['et_pb_post_slider', 'et_pb_fullwidth_post_slider', 'et_pb_blog', 'et_pb_comments'] // list of post-based shortcodes.
		: ['et_pb_code', 'et_pb_fullwidth_code', 'et_pb_social_media_follow_network'];
	for (const name of strip_content_shortcodes) content = content.replace(new RegExp(`(\\[${name}[^\\]]*\\][^\\[]*\\[\\/${name}\\]|\\[${name}[^\\]]*\\])`, 'g'), '');
	// do not proceed if we need to truncate post-based shortcodes only.
	if (truncate_post_based_shortcodes_only) return content;
	const et_shortcodes = shortcode_tag_names(wp).filter(tag => tag.startsWith('et_pb_')).join('|');
	content = content.replace(new RegExp(`(\\[(${et_shortcodes})[^\\]]+\\])`, 'g'), '');
	content = content.replace(new RegExp(`(\\[\\/(${et_shortcodes})\\])`, 'g'), '');
	return content;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_post_format 4.27.6 (get_post_format: the post_format term)
export async function et_pb_post_format(wp: WP): Promise<string | false> {
	const post = wp.globals.post!;
	const format = await wp.db.prepare(`SELECT t.slug FROM wp_term_relationships r JOIN wp_term_taxonomy tt ON tt.term_taxonomy_id = r.term_taxonomy_id JOIN wp_terms t ON t.term_id = tt.term_id
		WHERE r.object_id = ? AND tt.taxonomy = 'post_format' LIMIT 1`).bind(post.ID).first<{ slug: string }>();
	return format ? format.slug.replace(/^post-format-/, '') : false;
}

// ---- Video modules' helpers (Video, Video Slider) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_check_oembed_provider 4.27.6
// (_wp_oembed_get_object()->get_provider( esc_url( $url ), array( 'discover' => false ) ))
export const et_pb_check_oembed_provider = (wp: WP, url: string): string | false => get_provider(wp, esc_url(url), { discover: false });

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_youtube_url_regex 4.27.6
const et_pb_get_youtube_url_regex = () => /^(?:https?:\/\/)?(?:m\.|www\.)?(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))((\w|-){11})(?:\S+)?$/i;

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_validate_youtube_url 4.27.6
export const et_pb_validate_youtube_url = (url: string) => et_pb_get_youtube_url_regex().test(url);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_oembed 4.27.6 (not ported: it fetches the embed)
export function et_builder_get_oembed(url: string): never {
	throw new Error(`BINA's oEmbed videos (et_builder_get_oembed / wp_oembed_get of ${url}) are not ported yet.`);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_set_video_oembed_thumbnail_resolution 4.27.6 (a YouTube
// thumbnail's high resolution check fetches it: not ported)
export function et_pb_set_video_oembed_thumbnail_resolution(image_src: string, resolution = 'default'): string {
	if (resolution === 'high' && image_src.includes('hqdefault.jpg')) throw new Error(`BINA's YouTube thumbnails in high resolution (${image_src}) are not ported yet.`);
	return image_src;
}
// ---- One-time rewrite flushes (init 9) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_maybe_flush_rewrite_rules 4.27.6 (flush_rewrite_rules: our
// rewrite rules are made on each request from the permalink settings and the registered types, so only the flag is written)
async function et_builder_maybe_flush_rewrite_rules(wp: WP, setting_name: string, value = 'done') {
	const saved_value = await et_get_option(wp, setting_name);
	if (saved_value && saved_value === value) return;
	await et_update_option(wp, setting_name, value);
}
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_maybe_flush_rewrite_rules 4.27.6 (init 9: see ET_INIT)
// (builder/functions.php is not loaded on an ajax request framework.php returns from: et_builder_framework_returns_early)
add_action('after_setup_theme', 'et_pb_maybe_flush_rewrite_rules', async (wp: WP) => { if (!(await et_builder_framework_returns_early(wp))) await et_builder_maybe_flush_rewrite_rules(wp, '2_5_flush_rewrite_rules'); }, ET_INIT(9), THEME);
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_maybe_flush_rewrite_rules_library 4.27.6 (init 9; post_type_exists(
// 'et_pb_layout') is true in PHP, the Library registering it at init: the type comes here with the Library's screens)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_maybe_remove_flush_rewrite_rules_library_flag 4.27.6 (nothing
// writes rewrite_rules here, so it never runs)
add_action('after_setup_theme', 'et_pb_maybe_flush_rewrite_rules_library', async (wp: WP) => { if (!(await et_builder_framework_returns_early(wp))) await et_builder_maybe_flush_rewrite_rules(wp, 'et_flush_rewrite_rules_library', ET_CORE_VERSION); }, ET_INIT(9), THEME);

// ---- The Divi Library list (edit.php?post_type=et_pb_layout) ----

// 'edit-et_pb_layout' === get_current_screen()->id
const is_library_list = (wp: WP) => wp.url.pathname === '/wp-admin/edit.php' && wp.url.searchParams.get('post_type') === 'et_pb_layout';

// The Library's layouts that are not Divi's old premade ones, in the statuses an admin query lists (WP_Query in wp-admin with a
// meta query on _et_pb_predefined_layout: exclude_premade_layouts_library sets it on every query of this screen).
async function library_layouts_count(wp: WP, author?: number): Promise<number> {
	const { wp_query } = await import('../../../../../wp-includes/class-wp-query'); // (loaded late: this module loads early)
	const q: QueryVars = { post_type: 'et_pb_layout', post_status: '', posts_per_page: 1, author, meta_query: [{ key: '_et_pb_predefined_layout', compare: 'NOT EXISTS' }] };
	return (await wp_query(wp, q)).found_posts;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_add_layout_filters 4.27.6 (selected() echoes before
// printf prints the option it also goes into)
add_action('restrict_manage_posts', 'et_pb_add_layout_filters', async (wp: WP) => {
	const get = wp.url.searchParams;
	if (get.get('post_type') !== 'et_pb_layout') return '';
	const used = async (taxonomy: string) => (await get_terms(wp, taxonomy)).filter(t => t.count > 0).map(t => [t.slug, t.name] as [string, string]); // get_terms(): hide_empty
	const filter_category: [string, string][] = [['', 'All Categories'], ...await used('layout_category')];
	const filter_pack: [string, string][] = [['', 'All Packs'], ...await used('layout_pack')];
	const filter_layout_type: [string, string][] = [['', 'All Types'], ['module', 'Modules'], ['row', 'Rows'], ['section', 'Sections'], ['layout', 'Layouts']];
	const filter_scope: [string, string][] = [['', 'All Scopes'], ['global', 'Global'], ['not_global', 'Not Global']];
	const options = (name: string, list: [string, string][]) => {
		const selected = get.has(name) ? sanitize_text_field(get.get(name)!) : '';
		return list.map(([value, label]) => { const sel = value === selected ? " selected='selected'" : ''; return `${sel}<option value="${esc_attr(value)}"${sel}>${esc_html(label)}</option>`; }).join('');
	};
	return `
		<select name="layout_type">
			${options('layout_type', filter_layout_type)}		</select>

		<select name="scope">
			${options('scope', filter_scope)}		</select>

		<select name="layout_category">
			${options('layout_category', filter_category)}		</select>

		<select name="layout_pack">
				${options('layout_pack', filter_pack)}		</select>
			`;
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_load_export_section 4.27.6 (its all_admin_notices action is
// added on the load- hook: a late callback below)
add_action('load-edit.php', 'et_pb_load_export_section', async (wp: WP) => {
	if (!is_library_list(wp)) return;
	if (!(await et_pb_is_allowed(wp, 'divi_library')) || !(await et_pb_is_allowed(wp, 'add_library')) || !(await et_pb_is_allowed(wp, 'save_library'))) {
		throw new Error("Divi's Library screen for a user without the Divi Library capabilities (wp_die) is not ported yet.");
	}
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_export_layouts_interface 4.27.6
add_action('all_admin_notices', 'et_pb_export_layouts_interface', async (wp: WP) => {
	if (!is_library_list(wp)) return '';
	if (!(await current_user_can(wp, 'export'))) throw new Error("Divi's Library screen for a user who cannot export (wp_die) is not ported yet.");
	return `		<a href="${admin_url(wp, 'edit-tags.php?taxonomy=layout_category')}" id="et_load_category_page">Manage Categories</a>
		<a href="${admin_url(wp, 'edit-tags.php?taxonomy=layout_tag')}" id="et_load_category_page">Manage Tags</a>

		${await et_builder_portability_link(wp, 'et_builder_layouts', true, { class: 'et-pb-portability-button' })}`;
}, 10, THEME, true);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_edit_library_categories 4.27.6 (enqueued on the load- hook:
// after admin.php's common, before the page's own scripts)
add_action('load-edit-tags.php', 'et_pb_edit_library_categories', async (wp: WP) => {
	if (!['layout_category', 'layout_pack'].includes(wp.url.searchParams.get('taxonomy') ?? '')) return;
	if (!(await et_pb_is_allowed(wp, 'divi_library')) || !(await et_pb_is_allowed(wp, 'add_library')) || !(await et_pb_is_allowed(wp, 'save_library'))) {
		throw new Error("Divi's Library categories screen for a user without the Divi Library capabilities (wp_die) is not ported yet.");
	}
	wp_enqueue_script(wp, 'common');
	wp_register_script(wp, 'builder-library-category', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/scripts/library_category.js`, ['jquery'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'builder-library-category');
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::_standard_post_types 4.27.6
const STANDARD_POST_TYPES = ['post', 'page', 'project'];

// @ports wp-content/themes/Divi/includes/builder/functions.php exclude_premade_layouts_library 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::built_for_post_types 4.27.6 ('all')
add_action('pre_get_posts', 'exclude_premade_layouts_library', async (wp: WP, query: WP_Query) => {
	if (!(is_admin(wp) && wp.url.pathname === '/wp-admin/edit.php' && query.query_vars.post_type === 'et_pb_layout')) return;
	const meta_query: NonNullable<QueryVars['meta_query']> = [{ key: '_et_pb_predefined_layout', compare: 'NOT EXISTS' }];
	const built_for = wp.url.searchParams.get('built_for');
	if (built_for !== null) {
		const used = (await wp.db.prepare("SELECT DISTINCT meta_value v FROM wp_postmeta WHERE meta_key = '_et_pb_built_for_post_type' AND meta_value > ''").all<{ v: string }>()).results.map(r => r.v);
		const type = sanitize_text_field(built_for);
		if (used.length > 1 && used.includes(type)) meta_query.push({ key: '_et_pb_built_for_post_type', compare: 'IN', value: STANDARD_POST_TYPES.includes(type) ? STANDARD_POST_TYPES : [type] });
	}
	query.query_vars.meta_query = meta_query;
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php exclude_premade_layouts_library_count 4.27.6 ($_GET['author']
// is a string, compared with the user's id, an int: never the same, so Mine is never current and always counted)
add_filter('views_edit-et_pb_layout', 'exclude_premade_layouts_library_count', async (wp: WP, views: Record<string, string>) => {
	if (views.mine === undefined) return views;
	const uid = wp.user!.ID;
	const url = add_query_arg({ post_type: 'et_pb_layout', author: uid }, 'edit.php');
	return { ...views, mine: `<a href="${esc_url(url)}" class="">Mine <span class="count">(${await library_layouts_count(wp, uid)})</span></a>` };
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_count_library_items 4.27.6
add_filter('wp_count_posts', 'et_pb_fix_count_library_items', async (wp: WP, counts: Record<string, number>) => {
	if (!is_library_list(wp)) return counts;
	return { ...counts, publish: await library_layouts_count(wp) };
}, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_generate_new_layout_modal 4.27.6
export async function et_pb_generate_new_layout_modal(wp: WP): Promise<string> {
	const types = await apply_filters(wp, 'et_pb_new_layout_template_types', {
		module: 'Module', fullwidth_module: 'Fullwidth Module', row: 'Row', section: 'Section', fullwidth_section: 'Fullwidth Section', specialty_section: 'Specialty Section', layout: 'Layout',
	} as Record<string, string>);
	const type_options = Object.entries(types).map(([id, name]) => `<option value="${esc_attr(id)}">${esc_html(name)}</option>`).join('');
	const type_output = type_options ? `<br><label>Layout Type:</label>
				<select id="new_template_type">
					${type_options}
				</select>` : '';
	const global_output = await apply_filters(wp, 'et_pb_new_layout_global_option', '<label>Save as Global<input type="checkbox" value="global" id="et_pb_template_global"></label>');
	const checkboxes = async (filter: string, taxonomy: string) => ((await apply_filters(wp, filter, await get_terms(wp, taxonomy))) as { name: string; term_id: number }[])
		.map(t => `<label>${esc_html(t.name)}<input type="checkbox" value="${esc_attr(String(t.term_id))}"/></label>`).join('');
	const cats = await checkboxes('et_pb_new_layout_cats_array', 'layout_category');
	const tags = await checkboxes('et_pb_new_layout_tags_array', 'layout_tag');
	const cat_output = `<br><label>Add To Categories</label>
			<div class="layout_cats_container">
				${cats}
			</div>
			<input type="text" value="" id="et_pb_new_cat_name" class="regular-text" placeholder="Create new Category">`;
	const tag_output = `<br><label>Add To Tags</label>
			<div class="layout_cats_container">
				${tags}
			</div>
			<input type="text" value="" id="et_pb_new_tag_name" class="regular-text" placeholder="Create new Tag">`;
	const output = `<div class="et_pb_modal_overlay et_modal_on_top et_pb_new_template_modal">
				<div class="et_pb_prompt_modal">
					<h2>Add New Layout</h2>
					<div class="et_pb_prompt_modal_inside">
						<label>Layout Name:</label>
							<input type="text" value="" id="et_pb_new_template_name" class="regular-text">
							${await apply_filters(wp, 'et_pb_new_layout_before_options', '')}
							${type_output}
							${global_output}
							${cat_output}
							${tag_output}
							${await apply_filters(wp, 'et_pb_new_layout_after_options', '')}
							<input id="et_builder_layout_built_for_post_type" type="hidden" value="page">
					</div>
					<a href="#"" class="et_pb_prompt_dont_proceed et-pb-modal-close"></a>
					<div class="et_pb_prompt_buttons">
						<br>
						<span class="spinner"></span>
						<input type="submit" class="et_pb_create_template button-primary et_pb_prompt_proceed">
					</div>
				</div>
			</div>`;
	return apply_filters(wp, 'et_pb_new_layout_modal_output', output);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_save_layout 4.27.6 (the Visual Builder's "Save To Library":
// its builder data becomes shortcodes through et_fb_process_to_shortcode, 10h2; then et_pb_submit_layout, core.ts)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_update_layout 4.27.6 (the same, for a global item)
for (const action of ['et_fb_save_layout', 'et_fb_update_layout']) {
	add_action(`wp_ajax_${action}`, action, () => { throw new Error(`Divi's ${action} needs the builder data as shortcodes (et_fb_process_to_shortcode, 10h2): not ported yet.`); }, 10, THEME);
}
