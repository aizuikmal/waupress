// ← wp-content/themes/Divi/includes/builder/functions.php: the builder's front-end helpers.
import type { WP } from '../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_override_extra, wp_register, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { admin_url, is_admin, wp_doing_ajax } from '../../../../../wp-settings';
import { add_action, add_filter, apply_filters, do_action } from '../../../../../wp-includes/plugin';
import { delete_post_meta, get_attachments, get_post, get_post_meta, update_post_meta, wp_delete_post_revision, wp_get_attachment_url, wp_get_post_autosave, wp_update_post } from '../../../../../wp-includes/post';
import { esc_attr, esc_html } from '../../../../../html';
import { do_shortcode, get_shortcode_regex, has_shortcode, shortcode_atts, shortcode_callback, shortcode_exists, shortcode_parse_atts, shortcode_tag_names, strip_shortcodes, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { get_post_gallery, wp_get_attachment_image } from '../../../../../wp-includes/media';
import { generate_postdata, type Post, type QueryVars, type WP_Query } from '../../../../../wp-includes/class-wp-query';
import { get_post_author, get_the_author } from '../../../../../wp-includes/author-template';
import { comments_open, get_comments_number } from '../../../../../wp-includes/comment-template';
import { add_query_arg, number_format_i18n, wp_json_encode } from '../../../../../wp-includes/functions';
import { get_the_time } from '../../../../../wp-includes/general-template';
import { get_object_taxonomies, get_terms, get_the_term_list } from '../../../../../wp-includes/taxonomy';
import { get_the_category_list } from '../../../../../wp-includes/category-template';
import { get_post_format, has_post_format } from '../../../../../wp-includes/post-formats';
import { apply_the_content, get_the_content, get_the_title, has_block, post_password_required } from '../../../../../wp-includes/post-template';
import { get_url_in_content } from '../../../../../wp-includes/formatting';
import type { WP_Admin_Bar } from '../../../../../wp-includes/admin-bar';
import { can_post } from '../../../../../wp-includes/capabilities';
import { balanceTags, convert_invalid_entities, esc_url, sanitize_text_field, sanitize_textarea_field } from '../../../../../wp-includes/formatting';
import { wp_filter_kses, wp_filter_post_kses, wp_kses_post } from '../../../../../wp-includes/kses';
import { get_provider } from '../../../../../wp-includes/class-wp-oembed';
import { wp_oembed_get } from '../../../../../wp-includes/embed';
import { wp_embed_cached_html } from '../../../../../wp-includes/class-wp-embed';
import { et_builder_parse_dynamic_content, get_the_ID } from './feature/dynamic-content';
import { get_author_posts_url, get_permalink } from '../../../../../wp-includes/link-template';
import { wp_create_nonce, wp_verify_nonce } from '../../../../../wp-includes/pluggable';
import type { ThemeAjaxRequest } from '../../../../../wp-admin/admin-ajax';
import { vb_dump } from './frontend-builder/dump';
import { et_builder_get_all_global_colors, et_builder_portability_link, et_pb_get_all_roles_list, et_pb_is_allowed, et_pb_is_pagebuilder_used } from './core';
import { et_pb_build_extended_font_icon_value, et_pb_maybe_old_divi_font_icon } from './feature/icon-manager/ExtendedFontIcons';
import { builder_state, convert_smart_quotes_and_amp, fb_processing, get_media_query, get_style, is_theme_builder_layout, module_slugs, set_fb_processing, set_style, type BuilderData } from './class-et-builder-element';
import { generate_responsive_css, get_property_values } from './module/helpers/ResponsiveOptions';
import { et_get_option, et_update_option, php_empty, strval } from '../../epanel/custom_functions';
import { admin_page } from '../../../../../wp-admin/admin-header';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { wp_roles } from '../../../../../wp-includes/user';
import { et_core_get_roles_by_capabilities, et_core_load_main_fonts } from '../../core/functions';
import { et_pb_roles_portability_view } from '../../core/components/Portability';
import ROLE_EDITOR_DUMP from './role-editor.json' with { type: 'json' };
import CLASSIC from './feature/classic-editor.json' with { type: 'json' };
import { get_option, get_transient, set_transient, update_option } from '../../../../../wp-includes/option';
import { is_error, wp_remote_get, wp_remote_retrieve_response_code } from '../../../../../wp-includes/http';
import { createHash } from 'node:crypto';
import type { PhpValue } from '../../../../../php';
import { et_builder_get_custom_fonts, et_builder_get_font_family, et_builder_get_fonts, et_builder_get_websafe_fonts, et_builder_old_fonts_mapping, et_builder_should_load_framework, et_pb_prep_code_module_for_wpautop } from './core';
import { ET_CORE_VERSION, et_core_use_google_fonts } from '../../core/functions';
import { BUILDER_FRAMEWORK, THEME } from '../../theme';
import { google_fonts_feature } from './class-et-builder-google-fonts-feature';
import { brand_theme } from '../../../../../brand';

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_preconnect_google_fonts 4.27.6
add_action('wp_enqueue_scripts', 'et_builder_preconnect_google_fonts', async (wp: WP) => {
	const output_inline = await (await google_fonts_feature(wp)).is_option_enabled('google_fonts_inline');
	return output_inline && await et_core_use_google_fonts(wp) ? '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />' : '';
}, 9, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_add_admin_bar_link 4.27.6 (a singular post, page or
// project the user can edit, its "Exit Visual Builder" link in the builder; the Theme Builder is not ported yet)
add_action('admin_bar_menu', 'et_fb_add_admin_bar_link', async (wp: WP, bar: WP_Admin_Bar) => {
	const q = wp.globals.wp_query;
	const post = wp.globals.post;
	if (!q || !q.is_singular || !post || !['post', 'page', 'project'].includes(post.post_type)) return; // et_builder_fb_enabled_for_post()
	if (!(await can_post(wp, post, 'edit'))) return;
	const page_url = get_permalink(wp, post); // et_fb_get_page_url()
	// Don't add the link, if Frontend Builder has been loaded already.
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	if (await (await import('./frontend-builder/init')).et_fb_is_enabled(wp)) {
		bar.add_menu({ id: 'et-disable-visual-builder', title: esc_html('Exit Visual Builder'), href: esc_url(page_url) });
		return;
	}
	const url = await et_pb_is_pagebuilder_used(wp, post.ID)
		? `${page_url}${page_url.includes('?') ? '&' : '?'}et_fb=1&PageSpeed=off` // et_fb_get_builder_url()
		: `${page_url}${page_url.includes('?') ? '&' : '?'}et_fb_activation_nonce=${wp_create_nonce(wp, `et_fb_activation_nonce_${post.ID}`)}`;
	bar.add_menu({ id: 'et-use-visual-builder', title: esc_html('Enable Visual Builder'), href: esc_url(url) });
}, 999, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_admin_scripts_styles 4.27.6 (the Divi menu's stylesheet,
// the widgets screen's widget area maker; no backend builder: the block editor is on). Added when the builder loads
// (et_setup_builder on init), so after the theme's after_setup_theme hooks.
// The requests whose add_meta_boxes added et_pb_metabox_scripts (an action PHP adds for the request).
const metabox_scripts = new WeakSet<WP>();
// The requests whose add_meta_boxes ran et_pb_setup_main_editor (the classic screen: the builder's wrapper around the editor).
const main_editor = new WeakSet<WP>();
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_builder_post_types 4.27.6 (the defaults)
const BUILDER_POST_TYPES = ['page', 'post', 'project'];
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_enabled_for_post 4.27.6 (a post using the builder, or of a
// builder post type; a Divi Library layout always uses the builder)
const et_builder_enabled_for_post = async (wp: WP, post: Post) => (await et_pb_is_pagebuilder_used(wp, post.ID)) || BUILDER_POST_TYPES.includes(post.post_type);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_before_main_editor 4.27.6 (the backend builder on: no split
// testing fields, no module field dependencies; a Divi Library layout always uses the builder)
async function et_pb_before_main_editor(wp: WP, post: Post): Promise<string> {
	if (!(await et_builder_enabled_for_post(wp, post))) return '';
	const { et_builder_bfb_enabled } = await import('./core');
	if (!(await et_builder_bfb_enabled(wp))) throw new Error("BINA's classic builder around the editor (the backend builder off) is not ported yet.");
	let use_builder = strval(await get_post_meta(wp, post.ID, '_et_pb_use_builder'));
	let used = use_builder === 'on';
	const version = strval(await get_post_meta(wp, post.ID, '_et_builder_version'));
	// No matter what, in Divi Library we always want the builder (no et_builder_always_enabled filters).
	const always = post.post_type === 'et_pb_layout';
	if (always) { used = true; use_builder = 'on'; }
	if (!(await et_pb_is_allowed(wp, 'divi_builder_control'))) throw new Error("BINA's builder wrapper for a user not allowed to switch the builder is not ported yet.");
	let buttons = `<a href="#" id="et_pb_toggle_builder" data-builder="${esc_html('Use The Divi Builder')}" data-editor="${esc_html('Return To Standard Editor')}" class="button button-primary button-large${used ? ' et_pb_builder_is_used' : ''}${always ? ' et_pb_hidden' : ''}">${used ? esc_html('Return To Standard Editor') : esc_html('Use The Divi Builder')}</a>`;
	// et_builder_fb_enabled_for_post(), not the blog page; no Extra library layout here
	if ((await et_pb_is_allowed(wp, 'use_visual_builder')) && String(post.ID) !== (wp.options.get('page_for_posts') ?? '')) {
		const vb_url = `${get_permalink(wp, post)}${get_permalink(wp, post).includes('?') ? '&' : '?'}et_fb=1&PageSpeed=off`; // et_fb_get_vb_url()
		buttons += `<a href="${esc_url(vb_url)}" id="et_pb_fb_cta" class="button button-primary button-large${always ? ' et-first-child' : ''}${(await et_pb_is_pagebuilder_used(wp, post.ID)) ? ' et_pb_ready' : ''}">${esc_html('Build On The Front End')}</a>`;
	}
	const referer = esc_attr(wp.url.pathname + wp.url.search).replaceAll('&amp;', '&#038;');
	return `<div class="et_pb_toggle_builder_wrapper${used ? ' et_pb_builder_is_used' : ''}" style="opacity: 0;">${buttons}</div><div id="et_pb_main_editor_wrap"${used ? ' class="et_pb_post_body_hidden"' : ''}>	<p class="et_pb_page_settings" style="display: none;">
		<input type="hidden" id="et_pb_settings_nonce" name="et_pb_settings_nonce" value="${wp_create_nonce(wp, 'functions.php')}" /><input type="hidden" name="_wp_http_referer" value="${referer}" />		<input type="hidden" id="et_pb_last_post_modified" name="et_pb_last_post_modified" value="${esc_attr(post.post_modified)}" />
		<input type="hidden" id="et_pb_use_builder" name="et_pb_use_builder" value="${esc_attr(use_builder)}" />
		<input type="hidden" id="et_builder_version" name="et_builder_version" value="${esc_attr(version)}" />
		<input type="hidden" autocomplete="off" id="et_pb_use_ab_testing" name="et_pb_use_ab_testing" value="">
		<input type="hidden" autocomplete="off" id="_et_pb_ab_stats_refresh_interval" name="et_pb_ab_stats_refresh_interval" value="">
		<input type="hidden" autocomplete="off" id="et_pb_ab_subjects" name="et_pb_ab_subjects" value="">
		<input type="hidden" autocomplete="off" id="et_pb_ab_goal_module" name="et_pb_ab_goal_module" value="">
		${await et_pb_builder_settings_hidden_inputs(wp, post.ID)}		${await et_pb_builder_global_library_inputs(wp, post.ID)}
		<textarea id="et_pb_old_content" name="et_pb_old_content">${esc_attr(strval(await get_post_meta(wp, post.ID, '_et_pb_old_content')))}</textarea>
	</p>
	`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_builder_settings_hidden_inputs 4.27.6 (the page settings
// fields as the Visual Builder's dump has them; ET_Builder_Settings is there where the builder framework loads)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_builder_settings_configuration_default 4.27.6
// Each autoloaded field (the four A/B testing fields are not: 'autoload' => false) as a hidden input, its post meta or its default.
async function et_pb_builder_settings_hidden_inputs(wp: WP, post_id: number): Promise<string> {
	if (!(await et_builder_should_load_framework(wp))) return '';
	const not_autoloaded = ['et_pb_enable_ab_testing', 'et_pb_ab_stats_refresh_interval', 'et_pb_ab_current_shortcode', 'et_pb_ab_subjects'];
	let out = '';
	for (const [key, setting] of vb_dump().page_settings_fields) {
		if (not_autoloaded.includes(key)) continue;
		const id = `_${key}`;
		const meta_key = setting.meta_key ?? id;
		let value = await get_post_meta(wp, post_id, meta_key);
		const def = setting.default ?? false;
		if ((!value || value === '') && def) value = def as never;
		out += `<input type="hidden" id="${esc_attr(id)}" name="${esc_attr(id)}" value="${esc_attr(strval(value))}" />`;
	}
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_builder_global_library_inputs 4.27.6
// A global module of the Divi Library: its unsynced options.
async function et_pb_builder_global_library_inputs(wp: WP, post_id: number): Promise<string> {
	const post = await get_post(wp, post_id);
	if (post?.post_type !== 'et_pb_layout') return ''; // global $typenow
	const { get_the_terms } = await import('../../../../../wp-includes/taxonomy');
	const scope = (await get_the_terms(wp, [post_id], 'scope')).get(post_id)?.[0]?.slug ?? 'regular';
	const type = (await get_the_terms(wp, [post_id], 'layout_type')).get(post_id)?.[0]?.slug ?? '';
	if (scope !== 'global' || type !== 'module') return '';
	const excluded = await get_post_meta(wp, post_id, '_et_pb_excluded_global_options');
	return `<input type="hidden" id="et_pb_unsynced_global_attrs" name="et_pb_unsynced_global_attrs" value="${esc_attr(excluded !== '' && excluded !== undefined && excluded !== null ? strval(excluded) : '[]')}" />`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_pagebuilder_meta_box 4.27.6 (the backend builder: its frame
// is made by the page; the post being edited, not a new one or the blog page)
// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_get_bfb_url 4.27.6
async function et_pb_pagebuilder_meta_box(wp: WP, post: Post): Promise<string> {
	const { et_builder_bfb_enabled } = await import('./core');
	if (!(await et_builder_bfb_enabled(wp))) throw new Error("BINA's classic builder box (the backend builder off) is not ported yet.");
	if (post.post_status === 'auto-draft' || String(post.ID) === (wp.options.get('page_for_posts') ?? '')) throw new Error("BINA's backend builder for a new post or the blog page is not ported yet.");
	// (the et-fb-no-rtl class: only for a right-to-left site with Divi's translations off)
	const permalink = get_permalink(wp, post);
	const bfb_url = `${permalink}${permalink.includes('?') ? '&' : '?'}et_fb=1&et_bfb=1&PageSpeed=off`;
	return `
			<div class='et_divi_builder et-bfb-page-preloading et_divi_builder_bottom_margin'>
				<script>
					var iframe = document.body.appendChild(document.createElement('iframe'));

					iframe.id        = 'et-bfb-app-frame';

					document.body.classList.add('et-db');
					document.body.classList.add('et-bfb');

					if ('' !== '') {
						document.body.classList.add('');
					}

					document.addEventListener('DOMContentLoaded', function() {
						var outer = jQuery('<div>', {id: 'et-boc', class: 'et-boc'});
						var inner = jQuery('<div>', {class: 'et-l'});
						var app   = jQuery('<div>', {id: 'et-fb-app'});

						inner.append(app);
						outer.append(inner);
						jQuery('#wpwrap').wrap(outer);

						jQuery('#et-bfb-app-frame').appendTo('#et_pb_layout .et_divi_builder');
					    iframe.src = '${bfb_url}';

						// Add first-visible classname to first visible metabox on #normal-sortables
						jQuery('#et_pb_layout')
							.parent()
							.children(':visible')
							.first()
							.addClass('first-visible');
					});
				</script>
			</div>
		`;
}
export function et_pb_admin_hooks() {
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_register_assets 4.27.6 (on init, 11.
	// WordPress 7.2 registers iris and wp-color-picker in wp-admin, so there those two registrations change nothing; wp_localize_script
	// sets the handle's data, written as its `data` field so a dumped screen's own value for it replaces it)
	const et_builder_register_assets = (wp: WP) => {
		// On the public site WordPress registers neither (script-loader.php: wp-admin only): Divi's own registrations stand.
		// (wp_register: our registry holds wp-admin's registrations everywhere, which wp_register_script would keep)
		if (!is_admin(wp)) {
			wp_register(wp, 'scripts', 'iris', [admin_url(wp, 'js/iris.min.js'), ['jquery-ui-draggable', 'jquery-ui-slider', 'jquery-touch-punch'], false, null, { group: 1 }]);
			wp_register(wp, 'scripts', 'wp-color-picker', [admin_url(wp, 'js/color-picker.min.js'), ['iris'], false, null, { group: 1 }]);
		}
		wp_register_script(wp, 'wp-color-picker-alpha', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/scripts/ext/wp-color-picker-alpha.min.js`, ['jquery', 'wp-color-picker'], ET_CORE_VERSION, true); // ET_BUILDER_URI, ET_BUILDER_VERSION
		const l10n = { clear: esc_html('Clear'), defaultString: esc_html('Default'), pick: esc_html('Select Color') };
		wp_override_extra(wp, 'scripts', 'wp-color-picker', { data: `var wpColorPickerL10n = ${JSON.stringify(l10n)};` });
	};
	add_action('init', 'et_builder_register_assets', et_builder_register_assets, 11, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/functions.php et_font_subset_force_check 4.27.6
	add_action('after_switch_theme', 'et_font_subset_force_check', async (wp: WP) => {
		if (!(await et_get_option(wp, 'divi_skip_font_subset_force', false))) await et_update_option(wp, 'divi_skip_font_subset_force', true);
	}, 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_theme_or_plugin_updated_cb 4.27.6 (et_fb_delete_builder_assets:
	// the Visual Builder's cached definitions and helpers are not made here yet, so there is nothing to delete)
	add_action('after_switch_theme', 'et_builder_theme_or_plugin_updated_cb', async (wp: WP) => {
		await et_update_option(wp, 'et_pb_clear_templates_cache', true);
	}, 10, BUILDER_FRAMEWORK);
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
	// @ports wp-content/themes/Divi/includes/builder/feature/Library.php ET_Builder_Library::__construct 4.27.6 (its admin_init callback:
	// Library.php loads where the builder framework does)
	add_action('admin_init', 'ET_Builder_Library::update_old_layouts', async (wp: WP) => {
		if (!(await et_builder_should_load_framework(wp))) return;
		const { update_old_layouts } = await import('./feature/Library'); // (Library.ts adds hooks when it loads: framework.ts loads it)
		await update_old_layouts(wp);
	}, 10, THEME);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_setup_theme 4.27.6 (on init, 11: the editor's boxes)
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_add_custom_box 4.27.6 (the block editor is on for
	// posts and pages here, so no "The Divi Builder" box; et_pb_metabox_scripts is added for the request)
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_maybe_ensure_heartbeat_script 4.27.6 (admin_print_scripts-
	// post.php / -post-new.php at 9: heartbeat and autosave queued; the block editor queues heartbeat but not autosave)
	for (const page of ['post.php', 'post-new.php']) {
		add_action(`admin_print_scripts-${page}`, 'et_builder_maybe_ensure_heartbeat_script', async (wp: WP) => {
			const { wp_script_is_enqueued } = await import('../../../../../wp-includes/class-wp-scripts');
			if (!wp_script_is_enqueued(wp, 'heartbeat')) wp_enqueue_script(wp, 'heartbeat');
			if (!wp_script_is_enqueued(wp, 'autosave')) wp_enqueue_script(wp, 'autosave');
			return '';
		}, 9, BUILDER_FRAMEWORK);
	}
	// (the classic screen: "The Divi Builder" box, for a post that uses the builder when the backend builder is on)
	add_action('add_meta_boxes', 'et_pb_add_custom_box', async (wp: WP, post_type: string, post: Post) => {
		metabox_scripts.add(wp);
		if (wp.globals.use_block_editor !== false) return; // et_core_is_gutenberg_enabled()
		const { et_builder_bfb_enabled } = await import('./core');
		if ((await et_builder_bfb_enabled(wp)) && !(await et_pb_is_pagebuilder_used(wp, post.ID))) return;
		// (a builder post type, or a post using the builder: et_builder_enabled_for_post)
		if (!(await et_builder_enabled_for_post(wp, post))) return;
		const { add_meta_box } = await import('../../../../../wp-admin/includes/template');
		add_meta_box(wp, 'et_pb_layout', esc_html('The Divi Builder'), (w, p) => et_pb_pagebuilder_meta_box(w, p as Post), post_type, 'normal', 'high');
	}, 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_metabox_settings_save_details 4.27.6 (post.php's form, with the
	// builder's fields from et_pb_before_main_editor; the backend builder on: its page settings are saved by et_fb_ajax_save, so
	// only the builder switch, the page creation flow and the old content; no WooCommerce)
	// @ports wp-content/themes/Divi/functions.php et_divi_save_post 4.27.6 (et_save_post)
	add_action('save_post', 'et_pb_metabox_settings_save_details', async (wp: WP, post_id: number, post: Post | null) => {
		if (wp.url.pathname !== '/wp-admin/post.php' || !post) return;
		const data = wp.globals.post_data ?? {};
		if (data['wp-preview'] === 'dopreview') return;
		if (!(await can_post(wp, post, 'edit'))) return;
		if (typeof data.et_pb_settings_nonce !== 'string' || !wp_verify_nonce(wp, data.et_pb_settings_nonce, 'functions.php')) return;
		if (data.et_pb_use_builder !== undefined && data.et_pb_use_builder !== null) {
			const use_builder = sanitize_text_field(String(data.et_pb_use_builder));
			await update_post_meta(wp, post_id, '_et_pb_use_builder', use_builder);
			if (!php_empty(data.et_builder_version as PhpValue)) await update_post_meta(wp, post_id, '_et_builder_version', sanitize_text_field(String(data.et_builder_version)));
			const show_page_creation = data.et_pb_show_page_creation !== undefined ? sanitize_text_field(String(data.et_pb_show_page_creation)) : false;
			if (show_page_creation === 'on') await update_post_meta(wp, post_id, '_et_pb_show_page_creation', 'on');
			else if (show_page_creation === 'off') await delete_post_meta(wp, post_id, '_et_pb_show_page_creation');
			else if (show_page_creation === false && use_builder === 'on') {
				const meta = strval(await get_post_meta(wp, post_id, '_et_pb_show_page_creation'));
				const cleaned = post.post_content.replace(/[\x00-\x1F\x7F]/gu, '');
				if ([...cleaned.matchAll(/\[et_pb_section(.*?)?\]\[et_pb_row(.*?)?\]\[et_pb_column(.*?)?\](.+?)\[\/et_pb_column\]\[\/et_pb_row\]\[\/et_pb_section\]/gm)].length) {
					if (meta === 'on') await update_post_meta(wp, post_id, '_et_pb_show_page_creation', 'off');
				} else await delete_post_meta(wp, post_id, '_et_pb_show_page_creation');
			}
		} else {
			await delete_post_meta(wp, post_id, '_et_pb_use_builder');
			await delete_post_meta(wp, post_id, '_et_builder_version');
		}
		// do_action( 'et_save_post' ): et_divi_save_post unsets the post's caches.
		await update_post_meta(wp, post_id, '_et_pb_first_image', '');
		await update_post_meta(wp, post_id, '_et_pb_truncate_post', '');
		await update_post_meta(wp, post_id, '_et_pb_truncate_post_date', '');
		const { et_builder_bfb_enabled } = await import('./core');
		if (!(await et_builder_bfb_enabled(wp))) throw new Error("BINA's builder page settings saved from post.php (the backend builder off: A/B testing, et_builder_update_settings) are not ported yet.");
		// do_action( 'et_pb_old_content_updated' ): WooCommerce's only.
		if (data.et_pb_old_content !== undefined && data.et_pb_old_content !== null) await update_post_meta(wp, post_id, '_et_pb_old_content', String(data.et_pb_old_content));
		else await delete_post_meta(wp, post_id, '_et_pb_old_content');
	}, 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_set_et_saved_cookie 4.27.6
	add_action('save_post', 'et_pb_set_et_saved_cookie', async (wp: WP, post_id: number, post: Post | null) => {
		if (wp.url.pathname !== '/wp-admin/post.php' || !post) return;
		const data = wp.globals.post_data ?? {};
		if (!(await can_post(wp, post, 'edit'))) return;
		if (typeof data.et_pb_settings_nonce !== 'string' || !wp_verify_nonce(wp, data.et_pb_settings_nonce, 'functions.php')) return;
		const secure = wp.url.protocol === 'https:' ? '; secure' : '';
		const now = Date.now();
		wp.cookies.push(`et-saving-post-${post_id}-bb=bb; expires=${new Date(now - 86400_000).toUTCString()}; Max-Age=0; path=/${secure}`);
		wp.cookies.push(`et-saved-post-${post_id}-bb=bb; expires=${new Date(now + 300_000).toUTCString()}; Max-Age=300; path=/${secure}`);
	}, 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_remove_emoji_detection_script 4.27.6 (admin_init)
	add_action('admin_init', 'et_pb_remove_emoji_detection_script', async (wp: WP) => {
		const page = wp.url.pathname;
		const id = Number(wp.url.searchParams.get('post'));
		if (page === '/wp-admin/post.php' && id) {
			const { get_post } = await import('../../../../../wp-includes/post');
			const post = await get_post(wp, id);
			if (post && (await et_builder_enabled_for_post(wp, post))) wp.globals.no_emoji_detection = true;
		}
		const type = wp.url.searchParams.get('post_type');
		if (page === '/wp-admin/post-new.php' && (type === null || BUILDER_POST_TYPES.includes(type))) wp.globals.no_emoji_detection = true;
	}, 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_prioritize_meta_box 4.27.6 (no order the user chose)
	add_action('add_meta_boxes', 'et_builder_prioritize_meta_box', async (wp: WP, post_type: string) => {
		if (!BUILDER_POST_TYPES.includes(post_type)) return;
		const { move_meta_box_first } = await import('../../../../../wp-admin/includes/template');
		move_meta_box_first(wp, 'et_pb_layout');
	}, 999999, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_hidden_meta_boxes 4.27.6
	add_filter('hidden_meta_boxes', 'et_pb_hidden_meta_boxes', (_wp: WP, hidden: string[]) => hidden.filter(id => id !== 'et_pb_layout'), 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_setup_main_editor 4.27.6
	add_action('add_meta_boxes', 'et_pb_setup_main_editor', (wp: WP) => {
		if (wp.globals.use_block_editor !== false) return;
		main_editor.add(wp);
	}, 11, BUILDER_FRAMEWORK);
	add_action('edit_form_after_title', 'et_pb_before_main_editor', async (wp: WP, post: Post) => (main_editor.has(wp) ? et_pb_before_main_editor(wp, post) : ''), 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_after_main_editor 4.27.6
	add_action('edit_form_after_editor', 'et_pb_after_main_editor', async (wp: WP, post: Post) => (main_editor.has(wp) && (await et_builder_enabled_for_post(wp, post)) ? '</div> <!-- #et_pb_main_editor_wrap -->' : ''), 10, BUILDER_FRAMEWORK);
	// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_metabox_scripts 4.27.6 (admin_enqueue_scripts at 99,
	// once et_pb_add_custom_box has added it; builder.js is not queued: the block editor)
	add_action('admin_enqueue_scripts', 'et_pb_metabox_scripts', (wp: WP, _hook: string, typenow = '') => {
		if (!metabox_scripts.has(wp)) return;
		wp_register_script(wp, 'et_page_settings_metabox_js', `${wp.siteurl}/wp-content/themes/Divi/includes/builder/scripts/page-settings-metabox.js`, ['jquery'], ET_CORE_VERSION, true); // ET_BUILDER_URI, ET_BUILDER_PRODUCT_VERSION
		wp_enqueue_script(wp, 'et_page_settings_metabox_js');
		wp_localize_script(wp, 'et_page_settings_metabox_js', 'et_pb_options', { post_type: typenow, is_third_party_post_type: ['post', 'page', 'project', 'et_pb_layout'].includes(typenow) ? 'no' : 'yes' }); // et_builder_is_post_type_custom(): not one of the default post types
	}, 99, BUILDER_FRAMEWORK);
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
		if (wp.globals.use_block_editor !== false || !['post-new.php', 'post.php'].includes(hook)) return;
		// The classic screen (Divi's "Enable Classic Editor"): with the backend builder on, its assets (et_bb_bfb_common,
		// et_bfb_enqueue_scripts, the builder's main assets, Open Sans, the secondary CSS bundles) as the dump has them for a page
		// using the builder (classic-editor.json, npm run upstream divi-classic), and wp_enqueue_editor()'s default editor scripts.
		const post = wp.globals.post as unknown as Post | undefined;
		// (a builder post type, or a post using the builder: a Divi Library layout's assets are the page's)
		if (!post || !(await et_builder_enabled_for_post(wp, post))) throw new Error(`The builder's assets on the classic screen for a ${post?.post_type ?? 'missing post'} are not ported yet.`);
		const { et_builder_bfb_enabled } = await import('./core');
		if (!(await et_builder_bfb_enabled(wp))) throw new Error("BINA's classic builder (et_pb_add_builder_page_js_css, the backend builder off) is not ported yet.");
		if (!CLASSIC.version) throw new Error("BINA's classic screen is not dumped yet (npm run upstream divi-classic).");
		const { apply_dumped_assets } = await import('../../core/dumped-assets');
		// do not load BFB if builder is disabled on page: et_bb_bfb_common and et_bfb_enqueue_scripts only (the dump's `bfb_unused`)
		if (!(await et_pb_is_pagebuilder_used(wp, post.ID))) {
			const unused = (CLASSIC as { bfb_unused?: Parameters<typeof apply_dumped_assets>[1] }).bfb_unused;
			if (!unused) throw new Error("BINA's backend builder on a page that does not use the builder is not dumped yet (npm run upstream divi-classic).");
			return apply_dumped_assets(wp, unused);
		}
		apply_dumped_assets(wp, CLASSIC.bfb);
		wp.globals.default_editor_enqueued = true; // wp_enqueue_editor(): _WP_Editors::print_default_editor_scripts on admin_print_footer_scripts
	}, 10, BUILDER_FRAMEWORK);
	add_action('admin_enqueue_scripts', 'et_pb_load_roles_admin', et_pb_load_roles_admin, 10, BUILDER_FRAMEWORK);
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
		body: brand_theme(wp, await et_pb_display_role_editor(wp)),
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

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_the_content_prep_code_module_for_wpautop 4.27.6 (the_content and
// et_builder_render_layout)
async function et_pb_the_content_prep_code_module_for_wpautop(wp: WP, content: string): Promise<string> {
	const post = wp.globals.post;
	if (post && (await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on') content = et_pb_prep_code_module_for_wpautop(content);
	return content;
}
add_filter('the_content', 'et_pb_the_content_prep_code_module_for_wpautop', et_pb_the_content_prep_code_module_for_wpautop, 0, BUILDER_FRAMEWORK);
add_filter('et_builder_render_layout', 'et_pb_the_content_prep_code_module_for_wpautop', et_pb_the_content_prep_code_module_for_wpautop, 0, BUILDER_FRAMEWORK);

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

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_has_value 4.27.6
export const et_builder_has_value = (value: unknown) => value !== null && value !== undefined && value !== '' && value !== false;

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_or 4.27.6
export const et_builder_get_or = <T, D>(value: T, default_value: D) => (et_builder_has_value(value) ? value : default_value);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_module_prop 4.27.6
export const et_builder_module_prop = (prop: string, props: Record<string, string | undefined>, default_value: string): string => et_builder_get_or(props[prop], default_value) as string;

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_font_down_icon_symbols 4.27.6
// The old scroll down icons by their index (the Fullwidth Header's "%%index%%" values).
export const et_pb_get_font_down_icon_symbols = (): string[] => ['&amp;#x22;', '&amp;#x33;', '&amp;#x37;', '&amp;#x3b;', '&amp;#x3f;', '&amp;#x43;', '&amp;#x47;', '&amp;#xe03a;', '&amp;#xe044;', '&amp;#xe048;', '&amp;#xe04c;'];

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_font_icon_symbols 4.27.6 (no et_pb_font_icon_symbols filters)
// The old font icons by their index ("%%index%%" values).
export const et_pb_get_font_icon_symbols = (): string[] => [
	'&amp;#x21;', '&amp;#x22;', '&amp;#x23;', '&amp;#x24;', '&amp;#x25;', '&amp;#x26;', '&amp;#x27;', '&amp;#x28;', '&amp;#x29;', '&amp;#x2a;', '&amp;#x2b;', '&amp;#x2c;',
	'&amp;#x2d;', '&amp;#x2e;', '&amp;#x2f;', '&amp;#x30;', '&amp;#x31;', '&amp;#x32;', '&amp;#x33;', '&amp;#x34;', '&amp;#x35;', '&amp;#x36;', '&amp;#x37;', '&amp;#x38;',
	'&amp;#x39;', '&amp;#x3a;', '&amp;#x3b;', '&amp;#x3c;', '&amp;#x3d;', '&amp;#x3e;', '&amp;#x3f;', '&amp;#x40;', '&amp;#x41;', '&amp;#x42;', '&amp;#x43;', '&amp;#x44;',
	'&amp;#x45;', '&amp;#x46;', '&amp;#x47;', '&amp;#x48;', '&amp;#x49;', '&amp;#x4a;', '&amp;#x4b;', '&amp;#x4c;', '&amp;#x4d;', '&amp;#x4e;', '&amp;#x4f;', '&amp;#x50;',
	'&amp;#x51;', '&amp;#x52;', '&amp;#x53;', '&amp;#x54;', '&amp;#x55;', '&amp;#x56;', '&amp;#x57;', '&amp;#x58;', '&amp;#x59;', '&amp;#x5a;', '&amp;#x5b;', '&amp;#x5c;',
	'&amp;#x5d;', '&amp;#x5e;', '&amp;#x5f;', '&amp;#x60;', '&amp;#x61;', '&amp;#x62;', '&amp;#x63;', '&amp;#x64;', '&amp;#x65;', '&amp;#x66;', '&amp;#x67;', '&amp;#x68;',
	'&amp;#x69;', '&amp;#x6a;', '&amp;#x6b;', '&amp;#x6c;', '&amp;#x6d;', '&amp;#x6e;', '&amp;#x6f;', '&amp;#x70;', '&amp;#x71;', '&amp;#x72;', '&amp;#x73;', '&amp;#x74;',
	'&amp;#x75;', '&amp;#x76;', '&amp;#x77;', '&amp;#x78;', '&amp;#x79;', '&amp;#x7a;', '&amp;#x7b;', '&amp;#x7c;', '&amp;#x7d;', '&amp;#x7e;', '&amp;#xe000;',
	'&amp;#xe001;', '&amp;#xe002;', '&amp;#xe003;', '&amp;#xe004;', '&amp;#xe005;', '&amp;#xe006;', '&amp;#xe007;', '&amp;#xe009;', '&amp;#xe00a;', '&amp;#xe00b;',
	'&amp;#xe00c;', '&amp;#xe00d;', '&amp;#xe00e;', '&amp;#xe00f;', '&amp;#xe010;', '&amp;#xe011;', '&amp;#xe012;', '&amp;#xe013;', '&amp;#xe014;', '&amp;#xe015;',
	'&amp;#xe016;', '&amp;#xe017;', '&amp;#xe018;', '&amp;#xe019;', '&amp;#xe01a;', '&amp;#xe01b;', '&amp;#xe01c;', '&amp;#xe01d;', '&amp;#xe01e;', '&amp;#xe01f;',
	'&amp;#xe020;', '&amp;#xe021;', '&amp;#xe022;', '&amp;#xe023;', '&amp;#xe024;', '&amp;#xe025;', '&amp;#xe026;', '&amp;#xe027;', '&amp;#xe028;', '&amp;#xe029;',
	'&amp;#xe02a;', '&amp;#xe02b;', '&amp;#xe02c;', '&amp;#xe02d;', '&amp;#xe02e;', '&amp;#xe02f;', '&amp;#xe030;', '&amp;#xe103;', '&amp;#xe0ee;', '&amp;#xe0ef;',
	'&amp;#xe0e8;', '&amp;#xe0ea;', '&amp;#xe101;', '&amp;#xe107;', '&amp;#xe108;', '&amp;#xe102;', '&amp;#xe106;', '&amp;#xe0eb;', '&amp;#xe010;', '&amp;#xe105;',
	'&amp;#xe0ed;', '&amp;#xe100;', '&amp;#xe104;', '&amp;#xe0e9;', '&amp;#xe109;', '&amp;#xe0ec;', '&amp;#xe0fe;', '&amp;#xe0f6;', '&amp;#xe0fb;', '&amp;#xe0e2;',
	'&amp;#xe0e3;', '&amp;#xe0f5;', '&amp;#xe0e1;', '&amp;#xe0ff;', '&amp;#xe031;', '&amp;#xe032;', '&amp;#xe033;', '&amp;#xe034;', '&amp;#xe035;', '&amp;#xe036;',
	'&amp;#xe037;', '&amp;#xe038;', '&amp;#xe039;', '&amp;#xe03a;', '&amp;#xe03b;', '&amp;#xe03c;', '&amp;#xe03d;', '&amp;#xe03e;', '&amp;#xe03f;', '&amp;#xe040;',
	'&amp;#xe041;', '&amp;#xe042;', '&amp;#xe043;', '&amp;#xe044;', '&amp;#xe045;', '&amp;#xe046;', '&amp;#xe047;', '&amp;#xe048;', '&amp;#xe049;', '&amp;#xe04a;',
	'&amp;#xe04b;', '&amp;#xe04c;', '&amp;#xe04d;', '&amp;#xe04e;', '&amp;#xe04f;', '&amp;#xe050;', '&amp;#xe051;', '&amp;#xe052;', '&amp;#xe053;', '&amp;#xe054;',
	'&amp;#xe055;', '&amp;#xe056;', '&amp;#xe057;', '&amp;#xe058;', '&amp;#xe059;', '&amp;#xe05a;', '&amp;#xe05b;', '&amp;#xe05c;', '&amp;#xe05d;', '&amp;#xe05e;',
	'&amp;#xe05f;', '&amp;#xe060;', '&amp;#xe061;', '&amp;#xe062;', '&amp;#xe063;', '&amp;#xe064;', '&amp;#xe065;', '&amp;#xe066;', '&amp;#xe067;', '&amp;#xe068;',
	'&amp;#xe069;', '&amp;#xe06a;', '&amp;#xe06b;', '&amp;#xe06c;', '&amp;#xe06d;', '&amp;#xe06e;', '&amp;#xe06f;', '&amp;#xe070;', '&amp;#xe071;', '&amp;#xe072;',
	'&amp;#xe073;', '&amp;#xe074;', '&amp;#xe075;', '&amp;#xe076;', '&amp;#xe077;', '&amp;#xe078;', '&amp;#xe079;', '&amp;#xe07a;', '&amp;#xe07b;', '&amp;#xe07c;',
	'&amp;#xe07d;', '&amp;#xe07e;', '&amp;#xe07f;', '&amp;#xe080;', '&amp;#xe081;', '&amp;#xe082;', '&amp;#xe083;', '&amp;#xe084;', '&amp;#xe085;', '&amp;#xe086;',
	'&amp;#xe087;', '&amp;#xe088;', '&amp;#xe089;', '&amp;#xe08a;', '&amp;#xe08b;', '&amp;#xe08c;', '&amp;#xe08d;', '&amp;#xe08e;', '&amp;#xe08f;', '&amp;#xe090;',
	'&amp;#xe091;', '&amp;#xe092;', '&amp;#xe0f8;', '&amp;#xe0fa;', '&amp;#xe0e7;', '&amp;#xe0fd;', '&amp;#xe0e4;', '&amp;#xe0e5;', '&amp;#xe0f7;', '&amp;#xe0e0;',
	'&amp;#xe0fc;', '&amp;#xe0f9;', '&amp;#xe0dd;', '&amp;#xe0f1;', '&amp;#xe0dc;', '&amp;#xe0f3;', '&amp;#xe0d8;', '&amp;#xe0db;', '&amp;#xe0f0;', '&amp;#xe0df;',
	'&amp;#xe0f2;', '&amp;#xe0f4;', '&amp;#xe0d9;', '&amp;#xe0da;', '&amp;#xe0de;', '&amp;#xe0e6;', '&amp;#xe093;', '&amp;#xe094;', '&amp;#xe095;', '&amp;#xe096;',
	'&amp;#xe097;', '&amp;#xe098;', '&amp;#xe099;', '&amp;#xe09a;', '&amp;#xe09b;', '&amp;#xe09c;', '&amp;#xe09d;', '&amp;#xe09e;', '&amp;#xe09f;', '&amp;#xe0a0;',
	'&amp;#xe0a1;', '&amp;#xe0a2;', '&amp;#xe0a3;', '&amp;#xe0a4;', '&amp;#xe0a5;', '&amp;#xe0a6;', '&amp;#xe0a7;', '&amp;#xe0a8;', '&amp;#xe0a9;', '&amp;#xe0aa;',
	'&amp;#xe0ab;', '&amp;#xe0ac;', '&amp;#xe0ad;', '&amp;#xe0ae;', '&amp;#xe0af;', '&amp;#xe0b0;', '&amp;#xe0b1;', '&amp;#xe0b2;', '&amp;#xe0b3;', '&amp;#xe0b4;',
	'&amp;#xe0b5;', '&amp;#xe0b6;', '&amp;#xe0b7;', '&amp;#xe0b8;', '&amp;#xe0b9;', '&amp;#xe0ba;', '&amp;#xe0bb;', '&amp;#xe0bc;', '&amp;#xe0bd;', '&amp;#xe0be;',
	'&amp;#xe0bf;', '&amp;#xe0c0;', '&amp;#xe0c1;', '&amp;#xe0c2;', '&amp;#xe0c3;', '&amp;#xe0c4;', '&amp;#xe0c5;', '&amp;#xe0c6;', '&amp;#xe0c7;', '&amp;#xe0c8;',
	'&amp;#xe0c9;', '&amp;#xe0ca;', '&amp;#xe0cb;', '&amp;#xe0cc;', '&amp;#xe0cd;', '&amp;#xe0ce;', '&amp;#xe0cf;', '&amp;#xe0d0;', '&amp;#xe0d1;', '&amp;#xe0d2;',
	'&amp;#xe0d3;', '&amp;#xe0d4;', '&amp;#xe0d5;', '&amp;#xe0d6;', '&amp;#xe0d7;', '&amp;#xe600;', '&amp;#xe601;', '&amp;#xe602;', '&amp;#xe603;', '&amp;#xe604;',
	'&amp;#xe605;', '&amp;#xe606;', '&amp;#xe607;', '&amp;#xe608;', '&amp;#xe609;', '&amp;#xe60a;', '&amp;#xe60b;', '&amp;#xe60c;', '&amp;#xe60d;', '&amp;#xe60e;',
	'&amp;#xe60f;', '&amp;#xe610;', '&amp;#xe611;', '&amp;#xe612;', '&amp;#xe008;',
];


// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_acceptable_css_string_values 4.27.6 (no filters)
const ACCEPTABLE_CSS_STRING_VALUES: Record<string, string[]> = {
	width: ['auto', 'inherit', 'initial', 'unset', ''], 'max-width': ['none', 'inherit', 'initial', 'unset'], margin: ['auto', 'inherit', 'initial', 'unset'],
	padding: ['inherit', 'initial', 'unset'], height: ['auto', 'inherit', 'initial', 'unset', ''], 'min-height': ['auto', 'inherit', 'initial', 'unset'],
	'max-height': ['none', 'inherit', 'initial', 'unset'], 'z-index': ['auto'], 'line-height': [''],
	'font-size': ['%', 'em', 'rem', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw'], 'background-size': ['auto', ''],
};

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_responsive_status 4.27.6
export function et_pb_get_responsive_status(last_edited: unknown): boolean {
	const parsed_last_edited = typeof last_edited === 'string' ? last_edited.split('|') : ['off', 'desktop'];
	return parsed_last_edited[0] !== undefined ? parsed_last_edited[0] === 'on' : false;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_generate_responsive_css 4.27.6
export function et_pb_generate_responsive_css(wp: WP, values_array: Record<string, string | Record<string, string>>, css_selector: string, css_property: string,
	function_name: string, additional_css = '') {
	for (const [device, current_value] of Object.entries(values_array ?? {})) {
		if (current_value === '') continue;
		let declaration = '';
		// value can be provided as a string or array in following format - array( 'property_1' => 'value_1', 'property_2' => 'property_2', ... , 'property_n' => 'value_n' ).
		if (typeof current_value === 'object' && Object.keys(current_value).length) {
			for (const [this_property, this_value] of Object.entries(current_value)) {
				if (this_value === '') continue;
				declaration += `${this_property}: ${esc_html(et_builder_process_range_value(this_value, this_property))}${additional_css !== '' ? additional_css : ';'}`;
			}
		} else if (typeof current_value === 'string') {
			declaration = `${css_property}: ${esc_html(et_builder_process_range_value(current_value, css_property))}${additional_css !== '' ? additional_css : ';'}`;
		}
		if (declaration === '') continue;
		const style: { selector: string; declaration: string; media_query?: string } = { selector: css_selector, declaration };
		if (device === 'desktop_only') style.media_query = get_media_query('min_width_981') as string;
		else if (device !== 'desktop') style.media_query = get_media_query(device === 'tablet' ? 'max_width_980' : 'max_width_767') as string;
		set_style(wp, function_name, style);
	}
}

// A float as PHP prints it (precision 14: 0.99, not 0.9900000000000001; whole numbers without a decimal point).
export const php_float_string = (n: number) => (!Number.isFinite(n) ? '0' : Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(14))));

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

// ---- Fonts ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_set_element_font_style 4.27.6
function et_builder_set_element_font_style(property: string, is_default: boolean, value: boolean, property_default: string, property_value: string, use_important: boolean): string {
	if (value && !is_default) return `${esc_html(property)}: ${property_value}${use_important ? ' !important' : ''}; `;
	if (!value && is_default) return `${esc_html(property)}: ${property_default}${use_important ? ' !important' : ''}; `;
	return '';
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_set_element_font 4.27.6
// A font setting ("family|weight|italic|uppercase|underline|small caps|line through|line color|line style") as its
// declarations, against the default's; a family other than the default is queued (et_builder_enqueue_font).
export async function et_builder_set_element_font(wp: WP, font: string, use_important = false, default_value: string | false = false): Promise<string> {
	if (font === '') return '';
	const font_values = font.split('|');
	const font_values_default = (!default_value ? '||||||||' : default_value).split('|');
	// backward compatibility with old version of theme.
	if (font_values[1] !== undefined) font_values[1] = font_values[1] === 'on' ? '700' : font_values[1];
	const trim = (v: string) => v.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	const v = font_values.map(trim);
	const on = (a: string[], i: number) => a[i] === 'on';
	const font_name = v[0];
	let font_weight = v[1] ?? '';
	const font_line_color = v[7] ?? '', font_line_style = v[8] ?? '';
	const d = font_values_default;
	const font_name_default = d[0], font_weight_default = d[1] ?? '';
	const font_line_color_default = d[7] ?? '', font_line_style_default = d[8] ?? '';
	let style = '';
	if (font_name !== '' && font_name_default !== font_name && font_name !== 'Default') {
		const cache = (builder_state(wp).globals.font_family_cache ??= new Map<string, string>()) as Map<string, string>;
		let font_family = cache.get(font_name) ?? '';
		if (!font_family) {
			await et_builder_enqueue_font(wp, font_name);
			font_family = await et_builder_get_font_family(wp, font_name);
			cache.set(font_name, font_family);
		}
		if (use_important) font_family = `${font_family.replace(/;+$/, '')} !important;`;
		style += `${font_family} `;
	}
	// Parse global font weight value.
	if (font_weight === '--et_global_heading_font_weight' || font_weight === '--et_global_body_font_weight') {
		font_weight = String(await et_get_option(wp, font_weight === '--et_global_heading_font_weight' ? 'heading_font_weight' : 'body_font_weight', ''));
	}
	style += et_builder_set_element_font_style('font-weight', font_weight_default !== '' && (font_weight === '' || font_weight_default === font_weight), font_weight !== '', 'normal', font_weight, use_important);
	style += et_builder_set_element_font_style('font-style', on(d, 2), on(v, 2), 'normal', 'italic', use_important);
	style += et_builder_set_element_font_style('text-transform', on(d, 3), on(v, 3), 'none', 'uppercase', use_important);
	style += et_builder_set_element_font_style('text-decoration', on(d, 4), on(v, 4), 'none', 'underline', use_important);
	style += et_builder_set_element_font_style('font-variant', on(d, 5), on(v, 5), 'none', 'small-caps', use_important);
	style += et_builder_set_element_font_style('text-decoration', on(d, 6), on(v, 6), 'none', 'line-through', use_important);
	style += et_builder_set_element_font_style('text-decoration-style', font_line_style_default !== '', font_line_style !== '', 'solid', font_line_style, use_important);
	style += et_builder_set_element_font_style('-webkit-text-decoration-color', font_line_color_default !== '', font_line_color !== '', '', font_line_color, use_important);
	style += et_builder_set_element_font_style('text-decoration-color', font_line_color_default !== '', font_line_color !== '', '', font_line_color, use_important);
	return style.replace(/[ \t\n\r\0\x0B]+$/, '');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_set_reset_font_style 4.27.6
export function et_builder_set_reset_font_style(current_value: unknown, compared_value: unknown, use_important = false): string {
	if (typeof current_value !== 'string' || typeof compared_value !== 'string') return '';
	const c = current_value.split('|'), p = compared_value.split('|');
	const on = (a: string[], i: number) => a[i] === 'on';
	const important = use_important ? ' !important' : '';
	let style = '';
	if (!on(c, 2) && on(p, 2)) style += `font-style: normal${important};`;
	if (!on(c, 3) && on(p, 3)) style += `text-transform: none${important};`;
	if (!on(c, 5) && on(p, 5)) style += `font-variant: none${important};`;
	if (!on(c, 4) && on(p, 4)) style += `text-decoration: ${on(c, 6) || on(p, 6) ? 'line-through' : 'none'}${important};`;
	if (!on(c, 6) && on(p, 6)) style += `text-decoration: ${on(c, 4) || on(p, 4) ? 'underline' : 'none'}${important};`;
	return style;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-google-fonts-feature.php ET_Builder_Google_Fonts_Feature::get_google_fonts_url 4.27.6
// (add_query_arg() leaves the values as they are; esc_url_raw() keeps their characters; no et_builder_google_fonts_get_url filters)
const et_builder_google_fonts_url = (family: string, subset: string) => `https://fonts.googleapis.com/css?family=${family}&subset=${subset}&display=swap`;

// global $et_fonts_queue: the Google Fonts the page's settings name, by their et-gf-<name> slug.
type FontQueue = Record<string, { font: string; subset: string }>;
const fonts_queue = (wp: WP): FontQueue => (builder_state(wp).globals.et_fonts_queue ??= {}) as FontQueue;

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_enqueue_font 4.27.6 (no uploaded fonts: they throw; no
// et_builder_set_styles / et_builder_set_character_set filters)
export async function et_builder_enqueue_font(wp: WP, font_name: string) {
	const fonts = await et_builder_get_fonts(wp);
	const websafe_fonts = et_builder_get_websafe_fonts();
	const user_fonts = await et_builder_get_custom_fonts(wp);
	const removed_fonts_mapping = et_builder_old_fonts_mapping();
	if (user_fonts && typeof user_fonts === 'object' && font_name in user_fonts) throw new Error("BINA's uploaded fonts (et_uploaded_fonts) are not ported yet.");
	// Skip enqueueing if font name is not found. Possibly happen if support for particular font need to be dropped.
	if (!fonts[font_name] && !removed_fonts_mapping[font_name]) return;
	// Skip enqueueing for websafe fonts.
	if (websafe_fonts[font_name]) return;
	if (removed_fonts_mapping[font_name]) font_name = removed_fonts_mapping[font_name].parent_font;
	let font_character_set = fonts[font_name].character_set;
	// Force enabled subsets for existing sites once.
	if (php_empty(await et_get_option(wp, 'divi_skip_font_subset_force', false))) {
		await et_update_option(wp, 'divi_gf_enable_all_character_sets', 'on');
		await et_update_option(wp, 'divi_skip_font_subset_force', true);
	}
	// By default, only latin and latin-ext subsets are loaded, all available subsets can be enabled in ePanel.
	if ((await et_get_option(wp, 'divi_gf_enable_all_character_sets', 'false')) === 'false') {
		font_character_set = `latin${fonts[font_name].character_set.includes('latin-ext') ? ',latin-ext' : ''}`;
	}
	fonts_queue(wp)[`et-gf-${font_name.replaceAll(' ', '-').toLowerCase()}`] = { font: `${font_name.replaceAll(' ', '+')}:${fonts[font_name].styles}`, subset: font_character_set };
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_print_font 4.27.6
// The page's queued Google Fonts, in one request (inline from the Google Fonts cache), unless the post's cache of them (its
// et_enqueued_post_fonts meta, printed in the head by et_builder_preprint_font) already has them all; that meta is written
// at shutdown (et_builder_update_fonts_cache).
add_action('wp_footer', 'et_builder_print_font', async (wp: WP) => {
	const queue = Object.values(fonts_queue(wp));
	if (!queue.length) return '';
	const fonts = queue.map(q => q.font);
	const unique_subsets = [...new Set(queue.map(q => q.subset).join(',').split(','))];
	const post_id = wp.globals.wp_query?.is_singular ? wp.globals.post?.ID ?? 0 : 0;
	let post_fonts_data = (post_id ? await get_post_meta(wp, post_id, 'et_enqueued_post_fonts') : '') as PhpValue;
	const as_list = (x: PhpValue) => (x && typeof x === 'object' ? Object.values(x as Record<string, PhpValue>).map(String) : null);
	if (!post_fonts_data || typeof post_fonts_data !== 'object' || !as_list((post_fonts_data as Record<string, PhpValue>).family) || !as_list((post_fonts_data as Record<string, PhpValue>).subset)) {
		post_fonts_data = { family: [], subset: [] };
	}
	const data = post_fonts_data as Record<string, PhpValue>;
	const feature = await google_fonts_feature(wp);
	const cache_key = await feature.get_cache_index();
	const cached_fonts = as_list(data.family)!, cached_subsets = as_list(data.subset)!;
	const unique_cached_subsets = [...new Set(cached_subsets.join(',').split(','))];
	const cached_cache_key = data.cache_key ? String(data.cache_key) : cache_key;
	const fonts_diff = fonts.filter(f => !cached_fonts.includes(f));
	const subsets_diff = unique_subsets.filter(x => !unique_cached_subsets.includes(x));
	if (!fonts_diff.length && !subsets_diff.length) {
		if (fonts.length !== cached_fonts.length || cached_cache_key !== cache_key) builder_state(wp).globals.et_fonts_cache = { family: fonts, subset: unique_subsets };
		return '';
	}
	let out = '';
	if (await et_core_use_google_fonts(wp)) {
		const google_fonts_url = et_builder_google_fonts_url(fonts.join('|'), unique_subsets.join(','));
		const contents = await feature.is_option_enabled('google_fonts_inline')
			? await feature.get('google-fonts', async () => feature.fetch(google_fonts_url), sanitize_text_field(google_fonts_url)) : false;
		if (contents === false) { wp_register_style(wp, 'et-builder-googlefonts', google_fonts_url, [], null); wp_enqueue_style(wp, 'et-builder-googlefonts'); }
		else out = `<style id="et-builder-googlefonts-inline">${String(contents)}</style>`;
	}
	builder_state(wp).globals.et_fonts_cache = { family: [...new Set([...fonts, ...cached_fonts])], subset: [...new Set([...unique_subsets, ...cached_subsets])], cache_key };
	return out;
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_update_fonts_cache 4.27.6
add_action('shutdown', 'et_builder_update_fonts_cache', async (wp: WP) => {
	const cache = builder_state(wp).globals.et_fonts_cache as Record<string, PhpValue> | undefined;
	if (!cache) return;
	const post_id = wp.globals.wp_query?.is_singular ? wp.globals.post?.ID ?? 0 : 0;
	if (post_id) await update_post_meta(wp, post_id, 'et_enqueued_post_fonts', cache);
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_preprint_font 4.27.6
add_action('wp_enqueue_scripts', 'et_builder_preprint_font', async (wp: WP) => {
	if (!wp.globals.wp_query?.is_singular || !(await et_core_use_google_fonts(wp))) return '';
	const data = await get_post_meta(wp, wp.globals.post?.ID ?? 0, 'et_enqueued_post_fonts') as PhpValue;
	if (!data || typeof data !== 'object') return '';
	const { family, subset } = data as Record<string, PhpValue>;
	if (!family || typeof family !== 'object' || !subset || typeof subset !== 'object') return '';
	const unique_subsets = Object.values(subset as Record<string, PhpValue>).map(String).filter(x => x !== '' && x !== '0');
	const feature = await google_fonts_feature(wp);
	const google_fonts_url = et_builder_google_fonts_url(Object.values(family as Record<string, PhpValue>).map(String).join('|'), unique_subsets.join(','));
	if (await feature.is_option_enabled('google_fonts_inline')) {
		const contents = await feature.get('google-fonts', async () => feature.fetch(google_fonts_url), sanitize_text_field(google_fonts_url));
		if (contents !== false) return `<style id="et-builder-googlefonts-cached-inline">${String(contents)}</style>`;
	}
	wp_register_style(wp, 'et-builder-googlefonts-cached', google_fonts_url, [], null);
	wp_enqueue_style(wp, 'et-builder-googlefonts-cached');
	return '';
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_sanitize_input_unit 4.27.6
export function et_sanitize_input_unit(value: string = '', auto_important = false, default_unit: string | false = false): string {
	value = String(value);
	const important = '!important';
	let has_important = false;
	if (value.endsWith(important)) {
		has_important = true;
		value = value.slice(0, value.length - important.length).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
	}
	const float = php_float_string(Number.parseFloat(value) || 0); // floatval() printed as PHP prints it
	const with_unit = (unit: string) => `${float}${unit}${has_important && !auto_important ? ` ${important}` : ''}`;
	if (['deg', 'rem'].includes(value.slice(-3))) return with_unit(value.slice(-3));
	if (['em', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw', 'ms'].includes(value.slice(-2))) return with_unit(value.slice(-2));
	if (['%', 'x'].includes(value.slice(-1))) return with_unit(value.slice(-1));
	if (default_unit === 'no_default_unit') return float;
	return `${float}${default_unit || 'px'}`;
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

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_builder_shortcodes 4.27.6 (the_content and et_builder_render_layout)
async function et_pb_fix_builder_shortcodes(wp: WP, content: string): Promise<string> {
	if (is_admin(wp)) return content;
	const post = wp.globals.post;
	const is_singular = !!wp.globals.wp_query?.is_singular && !!post && (await get_post_meta(wp, post.ID, '_et_pb_use_builder')) === 'on';
	return is_theme_builder_layout(wp) || is_singular ? et_pb_fix_shortcodes(content) : content;
}
add_filter('the_content', 'et_pb_fix_builder_shortcodes', et_pb_fix_builder_shortcodes, 10, BUILDER_FRAMEWORK);
add_filter('et_builder_render_layout', 'et_pb_fix_builder_shortcodes', et_pb_fix_builder_shortcodes, 10, BUILDER_FRAMEWORK);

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
export async function et_pb_get_comments_popup_link(wp: WP, post: Post, zero: string | false = false, one: string | false = false, more: string | false = false): Promise<string> {
	const number = await get_comments_number(wp, post);
	if (number === 0 && !comments_open(wp, post) && post.ping_status !== 'open') return ''; // pings_open()
	let output: string;
	if (number > 1) output = (more === false ? '% Comments' : more).replaceAll('%', number_format_i18n(number));
	else if (number === 0) output = zero === false ? 'No Comments' : zero;
	else output = one === false ? '1 Comment' : one;
	return `<span class="comments-number"><a href="${esc_url(`${get_permalink(wp, post)}#respond`)}">${esc_html(output)}</a></span>`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_postinfo_meta 4.27.6
export async function et_pb_postinfo_meta(wp: WP, post: Post, postinfo: string[], date_format: string, comment_zero: string, comment_one: string, comment_more: string): Promise<string> {
	const postinfo_meta: string[] = [];
	if (postinfo.includes('author')) postinfo_meta.push(` ${esc_html('by')} <span class="author vcard">${await et_pb_get_the_author_posts_link(wp, post)}</span>`);
	if (postinfo.includes('date')) postinfo_meta.push(`<span class="published">${esc_html(get_the_time(wp, date_format, post))}</span>`);
	if (postinfo.includes('categories')) {
		const categories_list = await get_the_category_list(wp, post.ID, ', ');
		// do not output anything if no categories retrieved.
		if (categories_list !== '') postinfo_meta.push(categories_list);
	}
	if (postinfo.includes('comments')) postinfo_meta.push(await et_pb_get_comments_popup_link(wp, post, comment_zero, comment_one, comment_more));
	return postinfo_meta.filter(Boolean).join(' | ');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_category_taxonomy 4.27.6 (no static cache: the guess
// is the same every time in a request)
function et_builder_get_category_taxonomy(wp: WP, post_type: string): string | false {
	// Address common cases.
	switch (post_type) {
		case 'page': return false;
		case 'post': return 'category';
		case 'project': return 'project_category';
		case 'product': return 'product_cat';
	}
	// Unknown post_type, guess the taxonomy.
	const taxonomies = get_object_taxonomies(wp, post_type);
	for (const pattern of ['category', 'cat']) {
		const matches = taxonomies.filter(t => new RegExp(`${pattern}$`).test(t));
		if (matches.length) return matches[0];
	}
	// Tough luck.
	return false;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_the_term_list 4.27.6
export async function et_builder_get_the_term_list(wp: WP, post: Post, separator = ''): Promise<string> {
	const taxonomy = et_builder_get_category_taxonomy(wp, post.post_type);
	return taxonomy ? get_the_term_list(wp, post.ID, taxonomy, '', separator) : '';
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_delete_post_first_video 4.27.6
// A video post's content without its URLs on lines of their own, when it has a first video (shown on its own).
export async function et_delete_post_first_video(wp: WP, content: string): Promise<string> {
	if ((await et_pb_post_format(wp)) !== 'video') return content;
	const first_video = await et_get_first_video(wp);
	if (first_video !== false) {
		// |^\s*https?:\/\/[^\s"]+\s*|im (PCRE's ^ at \n only, its ASCII white space)
		const urls = [...content.matchAll(/(?:^|(?<=\n))[ \t\n\x0B\f\r]*https?:\/\/[^ \t\n\x0B\f\r"]+[ \t\n\x0B\f\r]*/gi)].map(m => m[0]);
		for (const url of urls) content = content.replaceAll(url, ''); // str_replace( $urls[0], '', $content )
	}
	return content;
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

// ---- Post formats (single.php, index.php) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_post_format 4.27.6
// Get post format with filterable output: the format, or false for the standard one.
export async function et_pb_post_format(wp: WP): Promise<string | false> {
	const post = wp.globals.post ?? null;
	return apply_filters(wp, 'et_pb_post_format', await get_post_format(wp, post), post?.ID ?? 0);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_post_format_in_pagebuilder 4.27.6
// Return post format into false when using pagebuilder.
add_filter('et_pb_post_format', 'et_pb_post_format_in_pagebuilder', async (wp: WP, post_format: string | false, post_id: number) =>
	((await et_pb_is_pagebuilder_used(wp, post_id)) ? false : post_format), 10, BUILDER_FRAMEWORK);

// What setup_postdata() set up for the loop's post (its page and pages, $more), for get_the_content() as these helpers call it.
const postdata = (wp: WP) => generate_postdata(wp, wp.globals.wp_query!, wp.globals.post!);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_get_first_audio_block 4.27.6
// Return the first audio block from the post content.
async function et_get_first_audio_block(wp: WP): Promise<string> {
	const content = await get_the_content(wp, wp.globals.post!, null, false, await postdata(wp));
	// It is assumed that audio module figures will not contain other figures.
	const matches = /<figure\s+[^>]*?class=(['"])[^'"]*?wp-block-audio[^'"]*?\1[^>]*?>.*?<\/figure>/.exec(content);
	return matches ? matches[0] : '';
}

// global $_et_pbgap_audio_to_remove: the audio et_pb_get_audio_player() showed, which et_delete_post_audio takes out of the
// content; et_pb_get_audio_player() adds that filter (here added once, at the end of the_content's priority 10, and on from
// the request's first player).
const audio_to_remove = new WeakMap<WP, string>();
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_audio_player 4.27.6
// Return audio player.
export async function et_pb_get_audio_player(wp: WP): Promise<string | false> {
	let shortcode_audio = '';
	const regex = new RegExp(get_shortcode_regex(wp, ['audio']), 'gs');
	const content = await get_the_content(wp, wp.globals.post!, null, false, await postdata(wp));
	for (const match of content.matchAll(regex)) {
		// Remove audio shortcode if its contains first attached audio file URL
		// first attached audio file is automatically appended on post's format content.
		if (match[2] === 'audio') {
			audio_to_remove.set(wp, content.match(regex)![0]); // $matches[0][0]
			shortcode_audio = await do_shortcode(wp, audio_to_remove.get(wp)!);
			break;
		}
	}
	if (shortcode_audio === '') {
		audio_to_remove.set(wp, await et_get_first_audio_block(wp));
		shortcode_audio = audio_to_remove.get(wp)!;
	}
	if (shortcode_audio === '') return false;
	const output = `<div class="et_audio_container">
			    ${shortcode_audio}
		    </div>`;
	delete_post_audio_on.add(wp); // add_filter( 'the_content', 'et_delete_post_audio' )
	return output;
}
const delete_post_audio_on = new WeakSet<WP>();

// @ports wp-content/themes/Divi/includes/builder/functions.php et_delete_post_audio 4.27.6
// Removes the audio shortcode of the first attached (NOT embedded) audio from content on single pages since it is displayed at
// the top of the page. This will also remove the audio shortcode url from archive pages content.
add_filter('the_content', 'et_delete_post_audio', async (wp: WP, content: string) => {
	if (!delete_post_audio_on.has(wp)) return content;
	const to_remove = audio_to_remove.get(wp) ?? '';
	if ((await has_post_format(wp, 'audio', wp.globals.post ?? null)) && to_remove) content = content.replaceAll(to_remove, '');
	return content;
}, 10, THEME, true);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_divi_post_format_content 4.27.6
// Displays post audio, quote and link post formats content.
export async function et_divi_post_format_content(wp: WP): Promise<string> {
	const post_format = await et_pb_post_format(wp);
	const text_color_class = await et_divi_get_post_text_color(wp);
	const inline_style = await et_divi_get_post_bg_inline_style(wp);
	const post = wp.globals.post!;
	if (post_password_required(wp, post)) return '';
	switch (post_format) {
		case 'audio':
			return `<div class="et_audio_content${esc_attr(text_color_class)}"${inline_style}>
                        <h2><a href="${esc_url(get_permalink(wp, post))}">${esc_html(get_the_title(post))}</a></h2>
                        ${strval(await et_pb_get_audio_player(wp))}
				    </div>`;
		case 'quote':
			return `<div class="et_quote_content${esc_attr(text_color_class)}"${inline_style}>
                        ${strval(await et_get_blockquote_in_content(wp))}
                        <a href="${esc_url(get_permalink(wp, post))}" class="et_quote_main_link">${esc_html('Read more')}</a>
				    </div>`;
		case 'link':
			return `<div class="et_link_content${esc_attr(text_color_class)}"${inline_style}>
                        <h2><a href="${esc_url(get_permalink(wp, post))}">${esc_html(get_the_title(post))}</a></h2>
                        <a href="${esc_url(await et_get_link_url(wp))}" class="et_link_main_url">${esc_html(await et_get_link_url(wp))}</a>
				    </div>`;
	}
	return '';
}

// remove_filter( 'the_content', 'et_remove_blockquote_from_content' ) while et_get_blockquote_in_content() runs the_content.
const keep_blockquote = new WeakSet<WP>();
// @ports wp-content/themes/Divi/includes/builder/functions.php et_get_blockquote_in_content 4.27.6
// Extract and return the first blockquote from content.
export async function et_get_blockquote_in_content(wp: WP): Promise<string | false> {
	// $more = 1: Disable `$more` flag to get the blockquote that may exist after <!--more--> tag.
	const elements = { ...(await postdata(wp)), more: true };
	keep_blockquote.add(wp);
	let content: string;
	try {
		content = await apply_the_content(wp, await get_the_content(wp, wp.globals.post!, null, false, elements));
	} finally {
		keep_blockquote.delete(wp);
	}
	const matches = /<blockquote(.+?)<\/blockquote>/is.exec(content);
	return matches ? matches[0] : false;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_get_link_url 4.27.6
// Return link from the post content.
export async function et_get_link_url(wp: WP): Promise<string> {
	const post = wp.globals.post!;
	const link_url = strval(await get_post_meta(wp, post.ID, '_format_link_url'));
	if (link_url !== '') return link_url;
	const content = await get_the_content(wp, post, null, false, await postdata(wp));
	const has_url = get_url_in_content(content);
	return has_url ? has_url : strval(await apply_filters(wp, 'the_permalink', get_permalink(wp, post)));
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_get_first_video 4.27.6
// Fix the issue with thumbnail video player, not working, when video url is added to content without shortcode: the post's
// first video (a URL on its own line, embedded with oEmbed; else its first [video] shortcode or video block), or false.
export async function et_get_first_video(wp: WP): Promise<string | false> {
	let first_url: string | false = '';
	let first_video = '';
	const video_width = Math.trunc(Number(await apply_filters(wp, 'et_blog_video_width', 1080))) || 0;
	const video_height = Math.trunc(Number(await apply_filters(wp, 'et_blog_video_height', 630))) || 0;
	let i = 0;
	let content = await get_the_content(wp, wp.globals.post!, null, false, await postdata(wp));
	// |^\s*https?://[^\s"]+\s*$|im (PCRE's ^ and $ at \n only, its ASCII white space)
	const urls = [...content.matchAll(/(?:^|(?<=\n))[ \t\n\x0B\f\r]*https?:\/\/[^ \t\n\x0B\f\r"]+[ \t\n\x0B\f\r]*(?=\n|$)/gi)].map(m => m[0]);
	for (const url of urls) {
		i++;
		if (i === 1) first_url = url.trim();
		const oembed = await wp_oembed_get(wp, esc_url(url));
		if (!oembed) continue;
		first_video = oembed;
		first_video = first_video.replace(/<embed /g, '<embed wmode="transparent" ');
		first_video = first_video.replace(/<\/object>/g, '<param name="wmode" value="transparent" /></object>');
		// If the url comes from a GB embed block.
		if (new RegExp(`wp-block-embed.+?${url.replace(/[.\\+*?[^\]$(){}=!<>|:\-#]/g, '\\$&')}`, 's').test(content)) {
			// We need to remove some useless markup later.
			delete_post_video_on.add(wp); // add_filter( 'the_content', 'et_delete_post_video' )
		}
		break;
	}
	let gb_video: RegExpExecArray | null = null;
	if (first_video === '') {
		// Gutenberg compatibility.
		if (!has_shortcode(wp, content, 'video') && php_empty(first_url)) {
			gb_video = /<!-- wp:video[^\]]+?class="wp-block-video"><video[^\]]+?src="([^\]]+?)"[^\]]+?<!-- \/wp:video -->/.exec(content);
			first_url = gb_video?.[1] !== undefined ? gb_video[1] : false;
		}
		if (!has_shortcode(wp, content, 'video') && !php_empty(first_url)) {
			const video_shortcode = `[video src="${esc_attr(strval(first_url))}" /]`;
			if (gb_video) content = content.replaceAll(gb_video[0], video_shortcode);
			else content = content.replaceAll(strval(first_url), video_shortcode);
		}
		if (has_shortcode(wp, content, 'video')) {
			// (the first shortcode of the content, whichever it is)
			const match = new RegExp(get_shortcode_regex(wp), 's').exec(content)!;
			first_video = match[0].replace(/width="[0-9]*"/g, `width="${video_width}"`);
			first_video = first_video.replace(/height="[0-9]*"/g, `height="${video_height}"`);
			delete_post_video_on.add(wp); // add_filter( 'the_content', 'et_delete_post_video' )
			first_video = await do_shortcode(wp, et_pb_fix_shortcodes(first_video));
		}
	}
	return first_video !== '' ? first_video : false;
}
const delete_post_video_on = new WeakSet<WP>();

// @ports wp-content/themes/Divi/includes/builder/functions.php et_delete_post_video 4.27.6
// Removes the first video shortcode from content on single pages since it is displayed at the top of the page. This will also
// remove the video shortcode url from archive pages content. (Added by et_get_first_video(): here once, at the end of the_content's
// priority 10, and on from the request's first video.)
add_filter('the_content', 'et_delete_post_video', async (wp: WP, content: string) => {
	if (!delete_post_video_on.has(wp)) return content;
	if (await has_post_format(wp, 'video', wp.globals.post ?? null)) {
		if (has_shortcode(wp, content, 'video')) {
			const regex = new RegExp(get_shortcode_regex(wp), 'gs');
			// $matches[2] holds an array of shortcodes names in the post
			for (const match of [...content.matchAll(regex)]) {
				if (match[2] === 'video') {
					content = content.replaceAll(match[0], '');
					if (wp.globals.wp_query?.is_single) break; // is_single() && is_main_query(): the main query, in a template
				}
			}
		} else {
			// Gutenberg compatibility.
			const gb_video = /<figure class="wp-block-video"[^\]]+?<video[^\]]+?src="([^\]]+?)"[^\]]+?<\/figure>/.exec(content);
			if (gb_video?.[0]) content = content.replaceAll(gb_video[0], '');
			// Remove GB embed caption for the first video.
			else content = content.replace(/<figure class="wp-block-embed.+?><div.+?>\s*?<\/div>.+?<\/figure>/, '');
		}
	}
	return content;
}, 10, THEME, true);

// @ports wp-includes/formatting.php sanitize_sql_orderby 7.2
// Ensures a string is a valid SQL 'order by' clause (false: it is not).
const sanitize_sql_orderby = (orderby: string): string | false =>
	(/^\s*(([a-z0-9_]+|`[a-z0-9_]+`)(\s+(ASC|DESC))?\s*(,\s*(?=[a-z0-9_`])|$))+$/i.test(orderby) || /^\s*RAND\(\s*\)\s*$/i.test(orderby) ? orderby : false);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_get_gallery_attachments 4.27.6 (no shortcode_atts_gallery filters)
// Fetch the gallery attachments: a gallery shortcode's images, as gallery_shortcode() finds them.
export async function et_get_gallery_attachments(wp: WP, attr: ShortcodeAtts): Promise<Post[]> {
	attr = new Map(attr);
	// We're trusting author input, so let's at least make sure it looks like a valid orderby statement.
	if (attr.has('orderby')) {
		const orderby = sanitize_sql_orderby(attr.get('orderby')!);
		if (!orderby) attr.delete('orderby');
		else attr.set('orderby', orderby);
	}
	const html5 = false; // current_theme_supports( 'html5', 'gallery' ): not Divi
	const id = get_the_ID(wp);
	const atts = shortcode_atts({
		order: 'ASC', orderby: 'menu_order ID', id: String(id ? id : 0), itemtag: html5 ? 'figure' : 'dl', icontag: html5 ? 'div' : 'dt',
		captiontag: html5 ? 'figcaption' : 'dd', columns: '3', size: 'thumbnail', include: '', exclude: '', link: '',
	}, attr);
	const parent = Math.trunc(Number(atts.id)) || 0;
	if (atts.order === 'RAND') atts.orderby = 'none';
	if (!php_empty(atts.include)) return get_attachments(wp, { include: atts.include, post_status: 'inherit', post_mime_type: 'image', order: atts.order, orderby: atts.orderby });
	return get_attachments(wp, { post_parent: parent, exclude: atts.exclude, post_status: 'inherit', post_mime_type: 'image', order: atts.order, orderby: atts.orderby });
}

// add_filter( 'et_gallery_layout_enable', 'et_gallery_layout_turn_on' ) / remove_filter( … ) on this request.
const gallery_layout_turned_on = new WeakSet<WP>();
// @ports wp-content/themes/Divi/includes/builder/functions.php et_gallery_layout_turn_on 4.27.6
// Used to always use divi gallery on et_pb_gallery_images.
add_filter('et_gallery_layout_enable', 'et_gallery_layout_turn_on', (wp: WP, enable: boolean) => (gallery_layout_turned_on.has(wp) ? true : enable), 10, THEME, true);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_gallery_layout 4.27.6 (the theme: never the builder plugin)
// Generate the HTML for custom gallery layouts: a slider of the images on an archive, a list of them on a single post ('':
// WordPress's own gallery, when Divi's is off or the gallery has a type).
async function et_gallery_layout(wp: WP, val: string, attr: ShortcodeAtts): Promise<string> {
	// check to see if the gallery output is already rewritten.
	if (!php_empty(val)) return val;
	if (!(await apply_filters(wp, 'et_gallery_layout_enable', false))) return val;
	let output = '';
	const q = wp.globals.wp_query;
	const preview = q?.query_vars.et_pb_preview === 'true' && wp.url.searchParams.has('et_pb_preview_nonce'); // is_et_pb_preview()
	if (!q?.is_singular && !(await et_pb_is_pagebuilder_used(wp, get_the_ID(wp))) && !preview) {
		const attachments = await et_get_gallery_attachments(wp, attr);
		let gallery_output = '';
		for (const attachment of attachments) {
			const attachment_image = (await wp_get_attachment_url(wp, attachment)) || ''; // ( $attachment->ID, 'et-pb-post-main-image-fullwidth' ): the file
			gallery_output += `<div class="et_pb_slide" style="background: url(${esc_attr(attachment_image)});"></div>`;
		}
		output = `<div class="et_pb_slider et_pb_slider_fullwidth_off et_pb_gallery_post_type">
				<div class="et_pb_slides">
					${gallery_output}
				</div>
			</div>`;
	} else if (!attr.has('type') || !['rectangular', 'square', 'circle', 'rectangle'].includes(attr.get('type')!)) {
		const attachments = await et_get_gallery_attachments(wp, attr);
		let gallery_output = '';
		for (const attachment of attachments) {
			gallery_output += `<li class="et_gallery_item et_pb_gallery_image">
						<a href="${esc_url((await wp_get_attachment_url(wp, attachment)) || '')}" title="${esc_attr(attachment.post_title)}">
							<span class="et_portfolio_image">
								${await wp_get_attachment_image(wp, attachment, 'et-pb-portfolio-image')}
								<span class="et_overlay"></span>
							</span>
						</a>
						${!php_empty(attachment.post_excerpt) ? `<p class="et_pb_gallery_caption">${esc_html(attachment.post_excerpt)}</p>` : ''}
					</li>`;
		}
		output = `<ul class="et_post_gallery clearfix">
					${gallery_output}
				</ul>`;
	}
	return output;
}
add_filter('post_gallery', 'et_gallery_layout', (wp: WP, val: string, attr: ShortcodeAtts) => et_gallery_layout(wp, val, attr), 1000, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_gallery_images 4.27.6
// Display image gallery: the post's first gallery, in Divi's layout; or, as a slider (the Blog module's), its listed images.
export async function et_pb_gallery_images(wp: WP, force_gallery_layout = ''): Promise<string> {
	if (force_gallery_layout === 'slider') {
		// Get the post content.
		const found = await get_post(wp, get_the_ID(wp));
		if (!found) return '';
		// We want to include GB galleries in results so need to convert them to shortcodes because `get_post_gallery` won't
		// find them otherwise.
		const post: Post = { ...found, post_content: await apply_filters(wp, 'et_gb_galleries_to_shortcodes', found.post_content) };
		const attachments = await get_post_gallery(wp, post, false);
		let gallery_output = '';
		const output = '';
		const ids = attachments && typeof attachments === 'object' ? attachments.ids : undefined;
		const images_array = !php_empty(ids) ? String(ids).split(',') : [];
		if (!images_array.length) return output;
		for (const attachment of images_array) {
			const found_image = await get_post(wp, Number(attachment) || 0);
			const image_src = (found_image && (await wp_get_attachment_url(wp, found_image))) || ''; // ( $attachment, 'et-pb-post-main-image-fullwidth' ): the file
			gallery_output += `<div class="et_pb_slide" style="background: url(${esc_url(image_src)});"></div>`;
		}
		return `<div class="et_pb_slider et_pb_slider_fullwidth_off et_pb_gallery_post_type">
                    <div class="et_pb_slides">
                        ${gallery_output}
                    </div>
			    </div>`;
	}
	gallery_layout_turned_on.add(wp);
	try {
		// printf( do_shortcode( '%1$s' ), get_post_gallery() )
		const gallery = await get_post_gallery(wp, wp.globals.post ?? null);
		return typeof gallery === 'string' ? gallery : '';
	} finally {
		gallery_layout_turned_on.delete(wp);
	}
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_divi_get_post_text_color 4.27.6
// Return text color css class.
export async function et_divi_get_post_text_color(wp: WP): Promise<string> {
	let text_color_class = '';
	const post_format = await et_pb_post_format(wp);
	if (post_format && ['audio', 'link', 'quote'].includes(post_format)) {
		const text_color = strval(await get_post_meta(wp, wp.globals.post!.ID, '_et_post_bg_layout'));
		text_color_class = text_color ? text_color : 'light';
		text_color_class = ` et_pb_text_color_${text_color_class}`;
	}
	return text_color_class;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_divi_get_post_bg_inline_style 4.27.6
// Return css style attribute that hold background color inline style.
export async function et_divi_get_post_bg_inline_style(wp: WP): Promise<string> {
	let inline_style = '';
	const post_id = wp.globals.post!.ID;
	const post_use_bg_color = !php_empty(await get_post_meta(wp, post_id, '_et_post_use_bg_color'));
	const bg_color = strval(await get_post_meta(wp, post_id, '_et_post_bg_color'));
	const post_bg_color = bg_color && bg_color !== '' ? bg_color : '#ffffff';
	if (post_use_bg_color) inline_style = ` style="background-color: ${esc_html(post_bg_color)};"`;
	return inline_style;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_remove_blockquote_from_content 4.27.6 (no Theme Builder body
// layout yet)
// Remove the blockquote from post content.
add_filter('the_content', 'et_remove_blockquote_from_content', async (wp: WP, content: string) => {
	if (keep_blockquote.has(wp) || (await et_pb_post_format(wp)) !== 'quote') return content;
	return content.replace(/<blockquote(.+?)<\/blockquote>/is, '');
}, 10, BUILDER_FRAMEWORK);

// ---- Video modules' helpers (Video, Video Slider) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_check_oembed_provider 4.27.6
// (_wp_oembed_get_object()->get_provider( esc_url( $url ), array( 'discover' => false ) ))
export const et_pb_check_oembed_provider = (wp: WP, url: string): string | false => get_provider(wp, esc_url(url), { discover: false });

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_youtube_url_regex 4.27.6
const et_pb_get_youtube_url_regex = () => /^(?:https?:\/\/)?(?:m\.|www\.)?(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))((\w|-){11})(?:\S+)?$/i;

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_validate_youtube_url 4.27.6
export const et_pb_validate_youtube_url = (url: string) => et_pb_get_youtube_url_regex().test(url);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_normalize_youtube_url 4.27.6
// Normalizes a YouTube URL of any known format to https://www.youtube.com/watch?v=XXXX.
export function et_pb_normalize_youtube_url(url: string): string {
	const youtube_embed_video = et_pb_get_youtube_url_regex().exec(esc_url(url));
	return `https://www.youtube.com/watch?v=${youtube_embed_video?.[1] ?? ''}`;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_video_oembed_data_parse 4.27.6
// Returns the thumbnail URL of an oEmbed answer, without its scheme, instead of its HTML.
function et_pb_video_oembed_data_parse(_wp: WP, _return: string | false, data: Record<string, unknown>, _url: string): string | false {
	if (data.thumbnail_url !== undefined && data.thumbnail_url !== null) return esc_url(String(data.thumbnail_url).replaceAll('https://', '//').replaceAll('http://', '//'), ['http']);
	return false;
}
// A module adds it around et_builder_get_oembed( $src, 'image' ) and removes it after (add_filter / remove_filter while it
// renders): the callback is on the hook for every request, and works only while this request has it on.
add_filter('oembed_dataparse', 'et_pb_video_oembed_data_parse', (wp: WP, ret: string | false, data: Record<string, unknown>, url: string) =>
	(builder_state(wp).globals.et_pb_video_oembed_data_parse ? et_pb_video_oembed_data_parse(wp, ret, data, url) : ret), 10, THEME, true);
// add_filter( 'oembed_dataparse', 'et_pb_video_oembed_data_parse', 10, 3 ) / remove_filter( … ) on this request.
export const add_et_pb_video_oembed_data_parse = (wp: WP) => { builder_state(wp).globals.et_pb_video_oembed_data_parse = true; };
export const remove_et_pb_video_oembed_data_parse = (wp: WP) => { builder_state(wp).globals.et_pb_video_oembed_data_parse = false; };

// wp_cache_get() / wp_cache_set(): WordPress's object cache without a persistent backend lasts the request.
const object_cache = new WeakMap<WP, Map<string, string | false>>();

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_get_oembed 4.27.6 (wp_oembed_get() asks the provider each
// time in PHP; here what it answers is also kept in the shown post's meta the way WP_Embed keeps it, wp_embed_cached_html(), so
// a URL seen once renders without the network: the HTML under the key WordPress itself uses for the URL, a thumbnail, which
// the 'image' group asks for with et_pb_video_oembed_data_parse on, under the key of the URL with `group` added to the embed
// arguments)
// Get cached embedded item on page load. Use the item source as the key, so some modules with the same item can share it.
export async function et_builder_get_oembed(wp: WP, url: string, group = 'video', is_cache = true): Promise<string | false> {
	const item_src = esc_url(url);
	// Temporarily save embedded item on page load only. Use the item source as the key, so some modules with the same item
	// can share it.
	if (!object_cache.has(wp)) object_cache.set(wp, new Map());
	const cache = object_cache.get(wp)!;
	let item_embed = is_cache ? (cache.get(`${group}:${item_src}`) ?? false) : false;
	if (!item_embed) {
		item_embed = await wp_embed_cached_html(wp, get_the_ID(wp), item_src, group === 'video' ? {} : { group }, () => wp_oembed_get(wp, item_src));
		if (is_cache) cache.set(`${group}:${item_src}`, item_embed);
	}
	return apply_filters(wp, 'et_builder_get_oembed', item_embed, url, group, is_cache);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_set_video_oembed_thumbnail_resolution 4.27.6 (the answer of
// the high resolution image's check is kept in a transient per image URL, so a thumbnail seen once renders without the
// network; PHP asks each time)
// Replace YouTube video thumbnails to high resolution if the high resolution image exists.
export async function et_pb_set_video_oembed_thumbnail_resolution(wp: WP, image_src: string, resolution = 'default'): Promise<string> {
	if (resolution === 'high' && image_src.includes('hqdefault.jpg')) {
		const high_res_image_src = image_src.replaceAll('hqdefault.jpg', 'maxresdefault.jpg');
		const protocol = wp.url.protocol === 'https:' ? 'https://' : 'http://'; // is_ssl()
		const processed_image_url = esc_url(high_res_image_src.replaceAll('//', protocol), ['http', 'https']);
		const transient = `et_pb_maxres_${createHash('md5').update(processed_image_url).digest('hex')}`;
		let code = await get_transient(wp, transient);
		if (code === false) {
			const response = await wp_remote_get(wp, processed_image_url, { timeout: 30 });
			code = is_error(response) ? 0 : wp_remote_retrieve_response_code(response) || 0;
			await set_transient(wp, transient, code);
		}
		// Youtube doesn't guarantee that high res image exists for any video, so we need to check whether it exists and fallback to
		// default image in case of error.
		if (Number(code) !== 200) return image_src;
		return high_res_image_src;
	}
	return image_src;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php {closure} 4.27.6 (on oembed_dataparse: Vimeo's extra div; adding
// the class re-serializes the HTML through DOMDocument, not ported: throws)
// Adds `fitvidsignore` class to vimeo videos parent tags which have unusual aspect ratios.
add_filter('oembed_dataparse', 'et_builder_vimeo_fitvidsignore', (_wp: WP, html: string | false, data: Record<string, unknown>) => {
	if (data.provider_name !== 'Vimeo') return html;
	if (html === false || html === '') throw new Error("BINA's Vimeo oEmbed answers without HTML (DOMDocument::loadHTML of an empty string) are not ported yet.");
	if (!/<div[\s>/]/i.test(html)) return html; // $doc->getElementsByTagName( 'div' ) is empty
	throw new Error("BINA's Vimeo oEmbed HTML with a wrapping div (the fitvidsignore class set through DOMDocument) is not ported yet.");
}, 10, BUILDER_FRAMEWORK);

// ---- One-time rewrite flushes (init 9) ----

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_maybe_flush_rewrite_rules 4.27.6 (flush_rewrite_rules: our
// rewrite rules are made on each request from the permalink settings and the registered types, so only the flag is written)
async function et_builder_maybe_flush_rewrite_rules(wp: WP, setting_name: string, value = 'done') {
	const saved_value = await et_get_option(wp, setting_name);
	if (saved_value && saved_value === value) return;
	await et_update_option(wp, setting_name, value);
}
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_maybe_flush_rewrite_rules 4.27.6 (init 9)
add_action('init', 'et_pb_maybe_flush_rewrite_rules', async (wp: WP) => { await et_builder_maybe_flush_rewrite_rules(wp, '2_5_flush_rewrite_rules'); }, 9, BUILDER_FRAMEWORK);
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_maybe_flush_rewrite_rules_library 4.27.6 (init 9; post_type_exists(
// 'et_pb_layout') is true in PHP, the Library registering it at init: the type comes here with the Library's screens)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_maybe_remove_flush_rewrite_rules_library_flag 4.27.6 (nothing
// writes rewrite_rules here, so it never runs)
add_action('init', 'et_pb_maybe_flush_rewrite_rules_library', async (wp: WP) => { await et_builder_maybe_flush_rewrite_rules(wp, 'et_flush_rewrite_rules_library', ET_CORE_VERSION); }, 9, BUILDER_FRAMEWORK);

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
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_load_export_section 4.27.6 (its all_admin_notices action is
// added on the load- hook: a late callback below)
add_action('load-edit.php', 'et_pb_load_export_section', async (wp: WP) => {
	if (!is_library_list(wp)) return;
	if (!(await et_pb_is_allowed(wp, 'divi_library')) || !(await et_pb_is_allowed(wp, 'add_library')) || !(await et_pb_is_allowed(wp, 'save_library'))) {
		throw new Error("Divi's Library screen for a user without the Divi Library capabilities (wp_die) is not ported yet.");
	}
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_export_layouts_interface 4.27.6
add_action('all_admin_notices', 'et_pb_export_layouts_interface', async (wp: WP) => {
	if (!is_library_list(wp)) return '';
	if (!(await current_user_can(wp, 'export'))) throw new Error("Divi's Library screen for a user who cannot export (wp_die) is not ported yet.");
	return `		<a href="${admin_url(wp, 'edit-tags.php?taxonomy=layout_category')}" id="et_load_category_page">Manage Categories</a>
		<a href="${admin_url(wp, 'edit-tags.php?taxonomy=layout_tag')}" id="et_load_category_page">Manage Tags</a>

		${await et_builder_portability_link(wp, 'et_builder_layouts', true, { class: 'et-pb-portability-button' })}`;
}, 10, BUILDER_FRAMEWORK, true);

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
}, 10, BUILDER_FRAMEWORK);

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
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php exclude_premade_layouts_library_count 4.27.6 ($_GET['author']
// is a string, compared with the user's id, an int: never the same, so Mine is never current and always counted)
add_filter('views_edit-et_pb_layout', 'exclude_premade_layouts_library_count', async (wp: WP, views: Record<string, string>) => {
	if (views.mine === undefined) return views;
	const uid = wp.user!.ID;
	const url = add_query_arg({ post_type: 'et_pb_layout', author: uid }, 'edit.php');
	return { ...views, mine: `<a href="${esc_url(url)}" class="">Mine <span class="count">(${await library_layouts_count(wp, uid)})</span></a>` };
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_fix_count_library_items 4.27.6
add_filter('wp_count_posts', 'et_pb_fix_count_library_items', async (wp: WP, counts: Record<string, number>) => {
	if (!is_library_list(wp)) return counts;
	return { ...counts, publish: await library_layouts_count(wp) };
}, 10, BUILDER_FRAMEWORK);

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
	add_action(`wp_ajax_${action}`, action, () => { throw new Error(`Divi's ${action} needs the builder data as shortcodes (et_fb_process_to_shortcode, 10h2): not ported yet.`); }, 10, BUILDER_FRAMEWORK);
}
// ---- The Visual Builder's shortcode object ----

// global $fb_processing_counter: et_fb_process_shortcode() calls running (they nest: a section's builder data processes its rows).
const fb_counters = new WeakMap<WP, number>();

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_process_shortcode 4.27.6 (no global modules)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_reset_shortcode_object_processing 4.27.6
// The content's shortcodes as the builder's data, each through its callback while the shortcode object is being built.
export async function et_fb_process_shortcode(wp: WP, content: string, parent_address = '', parent_type = '', theme_builder_area = ''): Promise<BuilderData[] | string> {
	if (!content.includes('[')) return content;
	fb_counters.set(wp, (fb_counters.get(wp) ?? 0) + 1);
	const unique_matches = [...new Set([...content.matchAll(/\[([^<>&/\[\]\x00-\x20=]+)/g)].map(m => m[1]))];
	const matches = [...content.matchAll(new RegExp(get_shortcode_regex(wp, unique_matches), 'g'))];
	const out: BuilderData[] = [];
	let index = 0;
	for (const match of matches) {
		const tag = match[2];
		const attr = shortcode_parse_atts(match[3]);
		const i = index++;
		const address = parent_address !== '' ? `${parent_address}.${i}` : String(i);
		// As responsive content attributes value might be has been encoded before saving to database,
		// so we need to decode it before passing back to builder.
		for (const key of ['content__hover', 'content_tablet', 'content_phone', 'raw_content__hover', 'raw_content_tablet', 'raw_content_phone']) {
			const value = attr.get(key);
			if (value !== undefined) attr.set(key, value.replaceAll('%22', '"').replaceAll('%92', '\\').replaceAll('%91', '&#91;').replaceAll('%93', '&#93;'));
		}
		attr.set('_i', String(i));
		attr.set('_address', address);
		const callback = shortcode_callback(wp, tag);
		if (!callback) {
			// A shortcode that is not registered (a third-party module turned off): a placeholder the builder shows as removed.
			out.push({ _i: i, _order: i, address, vb_support: 'off', component_path: 'et-fb-removed-component', type: tag, attrs: { ...Object.fromEntries(attr), _i: i } });
			continue;
		}
		set_fb_processing(wp, { parent_address, parent_type, theme_builder_area });
		const output = await callback(wp, attr, match[5] ?? '', tag) as unknown as BuilderData;
		out.push(await et_fb_add_additional_attrs(wp, attr, output));
	}
	const left = fb_counters.get(wp)! - 1;
	fb_counters.set(wp, left);
	if (left === 0) set_fb_processing(wp, null);
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_add_additional_attrs 4.27.6
// Allowlist any additional attributes: a hover value with a global color, the color itself.
async function et_fb_add_additional_attrs(wp: WP, processed_attrs: Map<string, string>, output: BuilderData): Promise<BuilderData> {
	if (!output || typeof output !== 'object' || !output.attrs || !Object.keys(output.attrs as object).length) return output;
	const allowed_attrs: Record<string, string> = {};
	for (const [attr, raw] of processed_attrs) {
		let value = raw;
		if (!/_hover(_enabled)?$/.test(attr)) continue;
		// if color value includes `gcid-`, check for associated Global Color value.
		if (php_empty(value) || !value.includes('gcid-')) continue;
		const global_color_info = await et_builder_get_all_global_colors(wp, true);
		// If there are no matching Global Colors, return null.
		if (!global_color_info) continue;
		// Match substring (needed for attrs like gradient stops).
		for (const [gcid, details] of Object.entries(global_color_info)) if (value.includes(gcid)) value = value.replaceAll(gcid, details?.color ?? '');
		// (PHP escapes the output when the colors hold a 'color' key: none does)
		allowed_attrs[attr] = value;
	}
	// Extra conversion for the case with the `font_icon__hover` option.
	if (!php_empty(allowed_attrs.font_icon__hover) && await et_pb_maybe_old_divi_font_icon(wp, allowed_attrs.font_icon__hover)) {
		allowed_attrs.font_icon__hover = await et_pb_build_extended_font_icon_value(wp, allowed_attrs.font_icon__hover, null, null, true);
	}
	if (Object.keys(allowed_attrs).length) output.attrs = { ...(output.attrs as Record<string, unknown>), ...allowed_attrs };
	return output;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_get_builder_shortcode_object 4.27.6 (a page or post, a Divi
// Library item (its layout type: a module or a row wrapped in a section) or a Theme Builder layout; no et_fb_load_raw_post_content
// filters; a newer autosave throws). In the Visual Builder of a page with Theme Builder layouts the object is the areas' (header,
// the body with the post in its Post Content module, footer).
// What et_fb_get_builder_shortcode_object returns, in its keys' order (the user's newer autosave's data first, when there is one).
export type ShortcodeObjectFields = { autosave_shortcode_object?: BuilderData[] | string; has_newer_autosave?: boolean; shortcode_object: BuilderData[] | string };
export async function et_fb_get_builder_shortcode_object(wp: WP, post: Post, layout_type = ''): Promise<ShortcodeObjectFields> {
	if (fb_processing(wp)) throw new Error('et_fb_get_builder_shortcode_object while a shortcode object is being built.');
	const { et_builder_tb_enabled } = await import('./frontend-builder/init');
	const { et_builder_bfb_enabled } = await import('./core');
	const { et_theme_builder_get_template_layouts } = await import('./frontend-builder/theme-builder/theme-builder');
	const is_theme_builder = await et_builder_tb_enabled(wp);
	const is_backend_builder = await et_builder_bfb_enabled(wp);
	const theme_builder_layouts = await et_theme_builder_get_template_layouts(wp);
	// Get the content for all theme builder posts.
	const area_content: Record<string, string> = {};
	for (const key of ['et_header_layout', 'et_body_layout', 'et_footer_layout'] as const) {
		const layout = theme_builder_layouts?.[key];
		if (layout && layout.id !== 0 && layout.enabled && layout.override) area_content[key] = (await get_post(wp, layout.id))?.post_content ?? '';
	}
	// if autosave exists here, return it with the real content, autosave.js and getServerSavedPostData() will look for it.
	// (gmdate( 'U', strtotime( post_modified ) ): the times compared to the second)
	const fields_data = {} as ShortcodeObjectFields; // (shortcode_object set last: its key after the autosave's, as in PHP)
	const autosave = await wp_get_post_autosave(wp, post.ID, wp.user?.ID ?? 0);
	if (autosave) {
		const seconds = (mysql: string) => Math.floor(Date.parse(mysql.replace(' ', 'T') + 'Z') / 1000);
		if (seconds(autosave.post_modified) > seconds(post.post_modified)) {
			fields_data.autosave_shortcode_object = await et_fb_process_shortcode(wp, autosave.post_content);
			fields_data.has_newer_autosave = true;
		} else fields_data.has_newer_autosave = false;
		// Delete the autosave, becuase we will present the option to use the autosave to the user, and they will use it or not
		// we need to delete the db copy now.
		await wp_delete_post_revision(wp, autosave.ID);
	}
	let post_content = post.post_content;
	switch (layout_type) {
		case 'module': {
			const use_fullwidth_section = post_content.includes('[et_pb_fullwidth_');
			// Remove module placeholders.
			if (post_content.includes('et_pb_fullwidth_module_placeholder') || post_content.includes('et_pb_module_placeholder')) post_content = '';
			if (!use_fullwidth_section) post_content = `[et_pb_row][et_pb_column type="4_4"]${post_content}[/et_pb_column][/et_pb_row]`;
			post_content = `[et_pb_section${use_fullwidth_section ? ' fullwidth="on"' : ''}]${post_content}[/et_pb_section]`;
			break;
		}
		case 'row':
			post_content = `[et_pb_section]${post_content}[/et_pb_section]`;
			break;
	}
	post_content = await et_fb_maybe_get_bfb_initial_content(wp, post_content, post.ID);
	// Process main post content fields data.
	const post_fields_data = await et_fb_process_shortcode(wp, post_content);
	// In Visual Builder get All Theme Builder Areas.
	if (!(await et_pb_is_allowed(wp, 'theme_builder')) || is_theme_builder || is_backend_builder || !theme_builder_layouts) {
		// In Theme Builder and Backend Builder show only main post.
		fields_data.shortcode_object = post_fields_data;
		return fields_data;
	}
	const q = wp.globals.wp_query!;
	const processed_fields_data: (BuilderData[] | string)[] = [];
	// Process Theme Builder Header area fields data.
	if ('et_header_layout' in area_content) processed_fields_data.push(await et_fb_process_shortcode(wp, area_content.et_header_layout, '', '', 'et_header_layout'));
	// Process Theme Builder Body area.
	if ('et_body_layout' in area_content) {
		const tb_body_fields_data = await et_fb_process_shortcode(wp, area_content.et_body_layout, '', '', 'et_body_layout');
		if (typeof tb_body_fields_data === 'string') throw new Error("BINA's Theme Builder body layout without shortcodes in the Visual Builder (a PHP TypeError) is not ported.");
		const theme_builder_post_content_selector = et_fb_generate_post_content_module_selector(wp, tb_body_fields_data, 'theme_builder_content');
		if (theme_builder_post_content_selector && !q.is_home && !q.is_archive && !q.is_404) {
			// If Theme Builder Body contains Post Content Module, replace it with real post content.
			const post_content_fields_data = await et_fb_process_shortcode(wp, post_content, '', '', 'post_content');
			processed_fields_data.push(et_fb_generate_tb_body_area_with_post_content(tb_body_fields_data, theme_builder_post_content_selector, post_content_fields_data));
		} else {
			// if not, just add Theme Builder Body area content.
			processed_fields_data.push(tb_body_fields_data);
			// Add Post content too, so it can be loaded when post content module is added.
			if (!q.is_home && !q.is_archive && !q.is_404) processed_fields_data.push(await et_fb_process_shortcode(wp, post_content, '', '', 'initial_post_content'));
		}
	} else if (!q.is_home && await et_pb_is_pagebuilder_used(wp, post.ID)) {
		// If there is no Theme Builder Body, load post content.
		processed_fields_data.push(post_fields_data);
	}
	// Process Theme Builder Header area fields data.
	if ('et_footer_layout' in area_content) processed_fields_data.push(await et_fb_process_shortcode(wp, area_content.et_footer_layout, '', '', 'et_footer_layout'));
	// Build the shortcode_object from Theme Builder Areas.
	const shortcode_object: BuilderData[] = [];
	for (const processed_field_data of processed_fields_data) if (Array.isArray(processed_field_data)) shortcode_object.push(...processed_field_data);
	fields_data.shortcode_object = shortcode_object;
	return fields_data;
}

// The globals et_fb_generate_post_content_module_selector() keeps its place in (they outlive the call, as in PHP).
type SelectorState = { section?: number; row?: number; row_inner?: number; column?: number; column_inner?: number; module?: number; selector?: Record<string, number | undefined> };
const selector_states = new WeakMap<WP, SelectorState>();
// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_generate_post_content_module_selector 4.27.6
function et_fb_generate_post_content_module_selector(wp: WP, array: BuilderData[], element_type: string): Record<string, number | undefined> | undefined {
	let g = selector_states.get(wp);
	if (!g) selector_states.set(wp, g = {});
	const children = (v: BuilderData) => (Array.isArray(v.content) ? v.content as BuilderData[] : null);
	if (element_type === 'theme_builder_content') {
		// Loop through Theme Builder Area sections.
		for (const [key, value] of array.entries()) {
			const content = children(value);
			if (content) { g.section = key; et_fb_generate_post_content_module_selector(wp, content, String(value.type)); }
		}
	} else if (element_type === 'et_pb_section') {
		// Loop through rows.
		for (const [key, value] of array.entries()) {
			const content = children(value);
			if (value.type === 'et_pb_fullwidth_post_content') et_fb_generate_post_content_module_selector(wp, array, 'et_pb_column');
			else if (content) { g.row = key; et_fb_generate_post_content_module_selector(wp, content, String(value.type)); }
		}
	} else if (element_type === 'et_pb_row') {
		// Loop through columns.
		for (const [key, value] of array.entries()) {
			const content = children(value);
			if (content) { g.column = key; et_fb_generate_post_content_module_selector(wp, content, String(value.type)); }
		}
	} else if (element_type === 'et_pb_row_inner') {
		// Loop through columns.
		for (const [key, value] of array.entries()) {
			const content = children(value);
			if (content) { g.column_inner = key; et_fb_generate_post_content_module_selector(wp, content, String(value.type)); }
		}
	} else if (element_type === 'et_pb_column' || element_type === 'et_pb_column_inner') {
		// Loop through modules.
		for (const [key, value] of array.entries()) {
			if (value.type === 'et_pb_row_inner') {
				for (const [inner_key, inner] of array.entries()) {
					const content = children(inner);
					if (content) { g.row_inner = inner_key; et_fb_generate_post_content_module_selector(wp, content, String(inner.type)); }
				}
			} else if (value.type === 'et_pb_post_content') {
				// If Post Content Module is Found build the selector from current Section, Row, and Column.
				g.module = key;
				g.selector = value.parent_slug === 'et_pb_column_inner'
					? { section: g.section, row_inner: g.row_inner, column: g.row, column_inner: g.column_inner, module: g.module }
					: { section: g.section, row: g.row, column: g.column, module: g.module };
			} else if (value.type === 'et_pb_fullwidth_post_content') {
				// If Post Content Module is FullWidth create selector with section and module id.
				g.module = key;
				g.selector = { section: g.section, module: g.module };
			}
		}
	}
	return g.selector;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_generate_tb_body_area_with_post_content 4.27.6 (the column's
// selector: the regular case; a fullwidth section's or an inner column's throws)
function et_fb_generate_tb_body_area_with_post_content(theme_builder_body_fields: BuilderData[], selector: Record<string, number | undefined>, post_content_fields: BuilderData[] | string): BuilderData[] {
	if (!('row' in selector) || 'row_inner' in selector || selector.column === undefined) throw new Error("BINA's Theme Builder body layout with a fullwidth or inner-column Post Content module in the Visual Builder is not ported yet.");
	const at = (v: BuilderData, i: number) => (v.content as BuilderData[])[i];
	const column = at(at(theme_builder_body_fields[selector.section!], selector.row!), selector.column);
	const original_post_content_module = at(column, selector.module!);
	column.attrs = { ...(column.attrs as Record<string, unknown>), post_content_module_attrs: original_post_content_module.attrs };
	original_post_content_module.content = post_content_fields;
	return theme_builder_body_fields;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_maybe_get_bfb_initial_content 4.27.6 (no
// et_builder_skip_content_activation filters: WooCommerce's)
async function et_fb_maybe_get_bfb_initial_content(wp: WP, content: string, post_id: number): Promise<string> {
	const from_post = sanitize_text_field(wp.url.searchParams.get('from_post') ?? '');
	if (from_post !== '' && from_post !== '0' && from_post !== 'empty') {
		// (get_post() of a number, or of nothing: a missing post's content is null)
		const copy_content_from = /^\d+$/.test(from_post) ? await get_post(wp, Number(from_post)) : null;
		const existing_content = copy_content_from?.post_content;
		if (existing_content !== undefined && existing_content !== '' && has_shortcode(wp, existing_content, 'et_pb_section')) return existing_content;
	}
	// process the content only for BFB.
	const { et_builder_bfb_enabled } = await import('./core');
	if (!(await et_builder_bfb_enabled(wp))) return content;
	// If content already has a section, it means builder is active and activation has to be
	// skipped to avoid nested and unwanted builder structure.
	if (has_shortcode(wp, content, 'et_pb_section')) return content;
	// Save old content. (update_post_meta() unslashes the value, and answers false when it is the one stored)
	const saved_old_content = strval(await get_post_meta(wp, post_id, '_et_pb_old_content'));
	let save_old_content = false;
	if (content !== '') {
		const value = stripslashes(content);
		save_old_content = saved_old_content !== value;
		if (save_old_content) await update_post_meta(wp, post_id, '_et_pb_old_content', value);
	}
	if (save_old_content !== true && saved_old_content !== content && content !== '') return content;
	const text_module = content !== '' ? `[et_pb_text admin_label="Text"]${content}[/et_pb_text]` : '';
	// Re-format content.
	return `[et_pb_section admin_label="section"]
			[et_pb_row admin_label="row"]
				[et_pb_column type="4_4"]${text_module}[/et_pb_column]
			[/et_pb_row]
		[/et_pb_section]`;
}

// ---- The Visual Builder's ajax: render, save, load (10h2) ----

type Item = Record<string, PhpValue>;
const rec = (v: PhpValue | undefined): Item => (v && typeof v === 'object' && !Array.isArray(v) ? v : Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [String(i), x])) : {});
const items_of = (v: PhpValue | undefined): Item[] => Object.values(rec(v)).map(x => rec(x));
const str_of = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? '1' : '') : '');
// PHP's empty() of a value.
const php_empty_value = (v: PhpValue | undefined) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0 || (Array.isArray(v) && !v.length) || (typeof v === 'object' && v !== null && !Array.isArray(v) && !Object.keys(v).length);
// PHP's stripslashes().
const stripslashes = (s: string) => s.replace(/\\([\s\S]?)/g, (_m, c: string) => (c === '0' ? '\0' : c));
// absint()
const absint = (v: PhpValue | undefined) => Math.abs(parseInt(str_of(v), 10) || 0);
// wp_send_json_success() / wp_send_json_error(), then die.
function send_json(r: ThemeAjaxRequest, success: boolean, data?: unknown): string {
	r.died = { status: 200, json: true };
	return wp_json_encode(data === undefined ? { success } : { success, data });
}
// ET_Core_Data_Utils::sanitize_text_fields(): every string in the array through sanitize_text_field.
const sanitize_text_fields = (v: PhpValue): PhpValue => (typeof v === 'string' ? sanitize_text_field(v) : Array.isArray(v) ? v.map(sanitize_text_fields)
	: v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sanitize_text_fields(x)])) : v);

// ET_Builder_Element::get_structure_module_slugs()
const STRUCTURE_SLUGS = ['et_pb_section', 'et_pb_row', 'et_pb_row_inner', 'et_pb_column', 'et_pb_column_inner'];
// The attributes et_fb_process_to_shortcode() encodes backslashes in.
const JSON_ATTRIBUTES = ['checkbox_options', 'radio_options', 'select_options', 'conditional_logic_rules'];
const CUSTOM_DATE_ATTRIBUTES: Record<string, string> = { et_pb_blog: 'meta_date', et_pb_fullwidth_post_title: 'date_format', et_pb_post_title: 'date_format' };

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_process_to_shortcode 4.27.6 (global presets applied throw;
// not the builder plugin's wpautop)
// The builder's data back into shortcodes.
export async function et_fb_process_to_shortcode(wp: WP, object: PhpValue, options: Item = {}, library_item_type = '', escape_content_slashes = true, inject_responsive_hover = false): Promise<string> {
	const opts: Item = { force_valid_slugs: false, post_type: false, apply_global_presets: false, ...options };
	if (php_empty_value(object)) return '';
	let font_icon_fields: Record<string, Record<string, unknown>> | false = false;
	if (!php_empty_value(opts.post_type)) {
		// (a Divi Library item's are the page's: visual-builder-library.json's dump checks)
		font_icon_fields = vb_dump().font_icon_fields[str_of(opts.post_type) === 'et_pb_layout' ? 'page' : str_of(opts.post_type)] ?? false;
		if (!font_icon_fields) throw new Error(`BINA's font icon fields for the post type "${str_of(opts.post_type)}" are not ported yet (not in the dump).`);
	}
	let items = items_of(object);
	if (library_item_type === 'module' || library_item_type === 'row') {
		const excluded = library_item_type === 'module' ? ['et_pb_section', 'et_pb_row', 'et_pb_column'] : ['et_pb_section'];
		items = items.filter(item => !php_empty_value(item)).map(item => {
			while (excluded.includes(str_of(item.type))) item = items_of(item.content)[0] ?? {};
			return item;
		});
	}
	// get_module_slugs_by_post_type( 'page' ): every builder shortcode.
	const valid_slugs = opts.force_valid_slugs && !php_empty_value(opts.force_valid_slugs) ? module_slugs : null;
	if (!php_empty_value(opts.apply_global_presets)) throw new Error("BINA's global presets (et_fb_process_to_shortcode apply_global_presets) are not ported yet.");
	let output = '';
	for (const item of items) {
		if (php_empty_value(item)) continue;
		let attributes = '';
		let content = '';
		const type = esc_attr(sanitize_text_field(str_of(item.type)));
		if (valid_slugs && !valid_slugs.includes(type)) continue;
		if (!php_empty_value(item.raw_child_content)) content = stripslashes(str_of(item.raw_child_content));
		const attrs = { ...rec(item.attrs) };
		// Responsive and hover values that are on but missing (reset in the builder) inherit the desktop value.
		if (inject_responsive_hover) {
			for (const [attribute, value] of Object.entries(attrs)) {
				if (attribute.endsWith('_last_edited') && str_of(value).startsWith('on')) {
					const base = attribute.slice(0, -'_last_edited'.length);
					const [tablet, phone] = [`${base}_tablet`, `${base}_phone`];
					const is_content = base === 'content' && typeof item.content === 'string';
					if (!(tablet in attrs)) {
						if (is_content) attrs[tablet] = item.content!;
						else if (base in attrs) attrs[tablet] = attrs[base];
					}
					if (!(phone in attrs)) {
						if (tablet in attrs) attrs[phone] = attrs[tablet];
						else if (is_content) attrs[phone] = content; // (as PHP: the raw child content, or '')
					}
				}
				if (attribute.endsWith('__hover_enabled') && str_of(value).startsWith('on')) {
					const base = attribute.slice(0, -'__hover_enabled'.length);
					const hover = `${base}__hover`;
					if (!(hover in attrs)) {
						if (base === 'content' && typeof item.content === 'string') attrs[hover] = item.content;
						else if (base in attrs) attrs[hover] = attrs[base];
					}
				}
			}
		}
		// et_pb_hover_options()->is_enabled() / et_pb_responsive_options()->is_enabled() of an attribute's base.
		const hover_on = (attribute: string) => {
			const base = attribute.replace(/(.*)(__hover|__hover_enabled)$/, '$1');
			if (base === attribute) return false;
			const name = base === 'background_color' || base === 'background_image' ? 'background' : base;
			return str_of(attrs[`${name}__hover_enabled`]).startsWith('on');
		};
		const responsive_on = (attribute: string) => {
			const base = attribute.replace(/(.*)(_tablet|_phone)$/, '$1');
			return base !== attribute && str_of(attrs[`${base}_last_edited`]).split('|')[0] === 'on'; // et_pb_get_responsive_status()
		};
		// (in PHP's order: a positional attribute's integer key where the shortcode had it, et_pb_parse_shortcode_to_array)
		const order = attrs_order.get(rec(item.attrs));
		const entries = order ? [...order.filter(k => k in attrs), ...Object.keys(attrs).filter(k => !order.includes(k))].map(k => [k, attrs[k]] as const) : Object.entries(attrs);
		for (const [raw_attribute, raw_value] of entries) {
			if (raw_attribute.startsWith('__')) continue; // computed fields
			if (raw_attribute === 'post_content_module_attrs') continue;
			const attribute = sanitize_text_field(raw_attribute);
			let value = str_of(raw_value);
			if (font_icon_fields && font_icon_fields[str_of(item.type)]?.[attribute] !== undefined) value = esc_attr(value);
			if (attribute === 'content' || attribute === 'raw_content') {
				if (php_empty_value(item.raw_child_content)) {
					content = value.trim();
					if (!php_empty_value(content) && attribute === 'content') content = `\n\n${content}\n\n`;
				}
				continue;
			}
			value = value.replaceAll(' target=', ' data-et-target-link=');
			if (value === '' && !hover_on(attribute) && !responsive_on(attribute)) continue;
			value = value.replaceAll('"', '%22');
			if (attribute === 'breadcrumb_separator') value = value.replaceAll('\\', '%5c');
			if (attribute.startsWith('custom_css_') || JSON_ATTRIBUTES.includes(attribute)) value = value.replaceAll('\\', '%92');
			else if (et_builder_parse_dynamic_content(value).is_dynamic()) value = value.replaceAll('\\', '%92');
			if (CUSTOM_DATE_ATTRIBUTES[type] === attribute) value = value.replaceAll('\\', '%92');
			attributes += ` ${esc_attr(attribute)}="${value}"`;
		}
		attributes = attributes.replaceAll('[', '%91').replaceAll(']', '%93');
		if (type === 'et_pb_section') attributes = ` fb_built="1"${attributes}`;
		output += `[${type}${attributes}`;
		const has_content = item.content !== undefined && item.content !== null; // isset( $item['content'] )
		const open_tag_only = php_empty_value(content) && !has_content && !STRUCTURE_SLUGS.includes(type);
		output += open_tag_only ? ' /]' : ']';
		if (open_tag_only) continue;
		const is_array_content = has_content && typeof item.content === 'object';
		if (type === 'et_pb_section' && 'fullwidth' in attrs && attrs.fullwidth !== 'on' && 'specialty' in attrs && attrs.specialty !== 'on' && !is_array_content) {
			output += '[et_pb_row admin_label="Row"][/et_pb_row]'; // an empty regular section gets an empty row
		} else if (is_array_content) {
			output += await et_fb_process_to_shortcode(wp, item.content, opts, '', escape_content_slashes, inject_responsive_hover);
		} else if (!php_empty_value(content)) {
			output += content; // (the builder plugin's wpautop: not the theme)
		} else if (has_content) {
			let _content = str_of(item.content);
			if (escape_content_slashes) _content = _content.replaceAll('\\', '\\\\');
			output += _content;
		}
		output += `[/${type}]`;
	}
	return output;
}

// The keys of an attributes array in PHP's order, where a JavaScript object would not keep it (a positional attribute's integer
// key first): et_fb_process_to_shortcode writes them in this order.
const attrs_order = new WeakMap<object, string[]>();

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_parse_shortcode_to_array 4.27.6
export function et_pb_parse_shortcode_to_array(wp: WP, content: string): Item[] | string {
	if (!content.includes('[')) return content;
	const names = [...content.matchAll(/\[([^<>&/\[\]\x00-\x20=]+)/g)].map(m => m[1]);
	const out: Item[] = [];
	for (const match of content.matchAll(new RegExp(get_shortcode_regex(wp, names), 'g'))) {
		const attr = shortcode_parse_atts(match[3]);
		const attrs = Object.fromEntries(attr) as Item;
		if ([...attr.keys()].some(k => /^\d+$/.test(k))) attrs_order.set(attrs, [...attr.keys()]);
		const data: Item = { type: match[2], attrs };
		if (!php_empty_value(match[5])) data.content = et_pb_parse_shortcode_to_array(wp, match[5]);
		out.push(data);
	}
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_sanitize_shortcode 4.27.6
export async function et_pb_sanitize_shortcode(wp: WP, content: string, force_valid_builder_slugs = false): Promise<string> {
	if (!content.includes('[')) return content;
	return et_fb_process_to_shortcode(wp, et_pb_parse_shortcode_to_array(wp, content) as PhpValue, { force_valid_slugs: force_valid_builder_slugs });
}

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_strip_non_builder_shortcodes_tagnames 4.27.6 (no
// et_pb_valid_builder_shortcodes filters)
const et_pb_strip_non_builder_shortcodes_tagnames = (tags_to_remove: string[]) => tags_to_remove.filter(t => !module_slugs.includes(t));

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_enforce_builder_shortcode 4.27.6
async function et_pb_enforce_builder_shortcode(wp: WP, content: string): Promise<string> {
	content = await strip_shortcodes(wp, content, et_pb_strip_non_builder_shortcodes_tagnames);
	return et_pb_sanitize_shortcode(wp, content, true);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_ajax_render_shortcode 4.27.6 (no predefined module index)
add_action('wp_ajax_et_fb_ajax_render_shortcode', 'et_fb_ajax_render_shortcode', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!wp_verify_nonce(wp, sanitize_text_field(str_of(r.post.et_pb_render_shortcode_nonce)) || null, 'et_pb_render_shortcode_nonce')) return send_json(r, false);
	if (!(await current_user_can(wp, 'edit_posts'))) return send_json(r, false);
	const index = str_of(r.post.et_fb_module_index);
	if (index !== '' && index !== 'default') throw new Error("BINA's predefined module index ($et_pb_predefined_module_index) is not ported yet.");
	const options = rec(sanitize_text_fields(r.post.options ?? {}));
	options.force_valid_slugs = true;
	const shortcode = await et_pb_enforce_builder_shortcode(wp, await et_fb_process_to_shortcode(wp, r.post.object ?? [], options));
	let output = await do_shortcode(wp, shortcode);
	const styles = get_style(wp);
	if (styles) output += `<style type="text/css" class="et-builder-advanced-style">\n\t\t\t\t${styles}\n\t\t\t</style>`;
	return send_json(r, true, output);
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_current_user_can_save 4.27.6 (no Theme Builder layouts yet)
export async function et_fb_current_user_can_save(wp: WP, post_id: number, status = ''): Promise<boolean> {
	const post = post_id ? await get_post(wp, post_id) : null;
	const can = (cap: string) => current_user_can(wp, cap);
	const kinds = post?.post_type === 'page' ? 'pages' : 'posts';
	if (!(await can(`edit_${kinds}`))) return false;
	if (!(await can(`publish_${kinds}`)) && status === 'publish') return false;
	if (!(await can(`edit_published_${kinds}`)) && post?.post_status === 'publish') return false;
	if (!(await can(`edit_others_${kinds}`)) && !(post && await can_post(wp, post, 'edit'))) return false; // current_user_can( 'edit_page' | 'edit_post', $post_id )
	return true;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_ajax_drop_autosave 4.27.6
add_action('wp_ajax_et_fb_ajax_drop_autosave', 'et_fb_ajax_drop_autosave', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!wp_verify_nonce(wp, sanitize_text_field(str_of(r.post.et_fb_drop_autosave_nonce)) || null, 'et_fb_drop_autosave_nonce')) return send_json(r, false);
	const post_id = absint(r.post.post_id);
	if (!(await et_fb_current_user_can_save(wp, post_id))) return send_json(r, false);
	const post_author = wp.user?.ID ?? 0;
	const autosave = await wp_get_post_autosave(wp, post_id, post_author);
	await delete_post_meta(wp, post_id, `_et_builder_settings_autosave_${post_author}`);
	if (autosave) {
		await wp_delete_post_revision(wp, autosave.ID);
		return send_json(r, !(await wp_get_post_autosave(wp, post_id, post_author)));
	}
	return send_json(r, true);
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_disable_product_tour 4.27.6 (et_core_security_check_passed:
// the capability, no nonce)
// The product tour turned off for the user, on the Visual Builder's launch (frontend-builder/helpers.ts): no ajax action
// calls it (functions.php adds no wp_ajax_ hook for it).
export async function et_fb_disable_product_tour(wp: WP): Promise<void> {
	await do_action(wp, 'et_fb_disable_product_tour');
	if (!(await current_user_can(wp, 'edit_posts'))) return;
	const status = await et_get_option(wp, 'product_tour_status', []);
	const all = status && typeof status === 'object' ? { ...(status as Record<string, PhpValue>) } : {};
	all[String(wp.user?.ID ?? 0)] = 'off';
	await et_update_option(wp, 'product_tour_status', all);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_update_settings 4.27.6 (a post's page settings from the
// Visual Builder; their fields from the dump; terms for this post's type, A/B testing turned on and an excerpt with text throw)
export async function et_builder_update_settings(wp: WP, settings: Item, post_id: number) {
	const fields = new Map(vb_dump().page_settings_fields);
	const update: Record<string, string> = {};
	for (const [setting_key, raw] of Object.entries(settings)) {
		const field = fields.get(setting_key);
		if (!field?.type) continue;
		if (setting_key === 'et_pb_enable_ab_testing' && str_of(raw) === 'on') throw new Error("BINA's A/B testing (turned on from the builder) is not ported yet.");
		const raw_setting_value = str_of(raw);
		// Auto-formatting subjects' value format.
		let setting_value: PhpValue = setting_key === 'et_pb_ab_subjects' && raw && typeof raw === 'object' ? Object.values(raw).map(v => str_of(v as PhpValue)).join(',') : raw_setting_value;
		switch (field.type) {
			case 'colorpalette':
			case 'color-alpha': {
				// (imported here: the Customizer's module adds its sanitize callbacks when it loads)
				const { sanitize_setting } = await import('../../../../../wp-includes/class-wp-customize-manager');
				const alpha = (v: string) => sanitize_setting(wp, ['', {}, '', '', 'et_sanitize_alpha_color'] as never, v);
				setting_value = field.type === 'color-alpha' ? await alpha(raw_setting_value)
					: (await Promise.all(raw_setting_value.split('|').map(alpha))).map(v => str_of(v)).join('|');
				break;
			}
			case 'range': {
				if (setting_key === 'et_pb_page_z_index') break;
				const n = absint(raw_setting_value);
				const min = field.range_settings?.min !== undefined ? absint(field.range_settings.min as PhpValue) : -1;
				const max = field.range_settings?.max !== undefined ? absint(field.range_settings.max as PhpValue) : -1;
				if (n < min || max < n) continue;
				setting_value = n;
				break;
			}
			case 'codemirror':
			case 'textarea':
				// Allow HTML content on Excerpt field.
				if (setting_key === 'et_pb_post_settings_excerpt') setting_value = wp_kses_post(raw_setting_value);
				else setting_value = sanitize_textarea_field(raw_setting_value);
				break;
			case 'categories':
				setting_value = raw_setting_value.split(',').map(v => Math.trunc(Number.parseInt(v, 10)) || 0);
				break;
			default:
				setting_value = sanitize_text_field(str_of(setting_value));
		}
		const is_default = field.default !== undefined && setting_value === field.default;
		// Auto-formatting AB Testing status' meta key.
		const meta_setting_key = setting_key === 'et_pb_enable_ab_testing' ? 'et_pb_use_ab_testing' : setting_key;
		// do_action( 'et_builder_settings_update_option' ): ET_Builder_Settings::update_option_cb returns during et_fb_ajax_save.
		if (field.post_field) { update[field.post_field] = raw_setting_value; continue; }
		if (field.taxonomy_name) {
			// Only update if the post type matches (wp_set_object_terms: not ported here).
			if ((await get_post(wp, post_id))?.post_type === field.post_type) throw new Error(`BINA's page setting ${setting_key} (terms) is not ported yet.`);
			continue;
		}
		const meta_key = field.meta_key || `_${meta_setting_key}`;
		if (is_default) await delete_post_meta(wp, post_id, meta_key);
		else await update_post_meta(wp, post_id, meta_key, setting_value);
		await delete_post_meta(wp, post_id, `${meta_key}_draft`);
	}
	await delete_post_meta(wp, post_id, `_et_builder_settings_autosave_${wp.user?.ID ?? 0}`);
	if (Object.keys(update).length) {
		const allowed = ['post_title', 'post_excerpt', 'post_status', 'post_name', 'post_password', 'comment_status', 'ping_status'];
		const bad = Object.keys(update).find(k => !allowed.includes(k));
		if (bad) throw new Error(`BINA's page setting for the post's ${bad} is not ported yet.`);
		const post = await get_post(wp, post_id);
		// sanitize_post( …, 'db' ) in wp_insert_post: title_save_pre (trim, then wp_filter_kses for a user without unfiltered_html),
		// excerpt_save_pre (convert_invalid_entities, wp_filter_post_kses without unfiltered_html, balanceTags).
		const unfiltered = await current_user_can(wp, 'unfiltered_html');
		if ('post_title' in update) {
			update.post_title = update.post_title.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
			if (!unfiltered) update.post_title = wp_filter_kses(update.post_title);
		}
		if ('post_excerpt' in update) {
			let excerpt = convert_invalid_entities(update.post_excerpt);
			if (!unfiltered) excerpt = wp_filter_post_kses(excerpt);
			update.post_excerpt = balanceTags(wp.options.get('use_balanceTags'), excerpt);
		}
		// wp_update_post() only when something changes here (each update is a revision in WordPress too).
		if (post && Object.entries(update).some(([k, v]) => String((post as unknown as Record<string, unknown>)[k]) !== v)) await wp_update_post(wp, post_id, update);
	}
}

// PHP's addslashes().
const addslashes = (s: string) => s.replace(/[\\'"\0]/g, c => (c === '\0' ? '\\0' : `\\${c}`));

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_sanitize_dynamic_content_fields 4.27.6
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_dynamic_contents 4.27.6
// (wp_insert_post_data: the content given and returned unslashed here) A user without unfiltered_html: each dynamic content item
// with HTML turned on saved with it off.
async function et_builder_sanitize_dynamic_content_fields(wp: WP, post_content_being_saved: string): Promise<string> {
	const dynamic_content_items = post_content_being_saved.match(/@ET-DC@(.*?)@/g) ?? []; // ET_THEME_BUILDER_DYNAMIC_CONTENT_REGEX
	if (!dynamic_content_items.length) return post_content_being_saved;
	if (await current_user_can(wp, 'unfiltered_html')) return post_content_being_saved;
	for (const dynamic_content_item of dynamic_content_items) {
		const dynamic_content_item_parsed = et_builder_parse_dynamic_content(dynamic_content_item);
		if (dynamic_content_item_parsed.get_settings('enable_html') !== '') {
			dynamic_content_item_parsed.set_settings('enable_html', 'off');
			post_content_being_saved = post_content_being_saved.replaceAll(dynamic_content_item, dynamic_content_item_parsed.serialize());
		}
	}
	return post_content_being_saved;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_ajax_save 4.27.6 (a post, page, Divi Library item or Theme
// Builder layout (its et_save_post callback clears caching plugins' caches: none here); not a layout block preview or A/B stats
// clearing, which throw)
// @ports wp-content/themes/Divi/functions.php et_divi_save_post 4.27.6 (et_save_post)
add_action('wp_ajax_et_fb_ajax_save', 'et_fb_ajax_save', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!wp_verify_nonce(wp, sanitize_text_field(str_of(r.post.et_fb_save_nonce)) || null, 'et_fb_save_nonce')) return send_json(r, false);
	const post_id = absint(r.post.post_id);
	const options = rec(r.post.options);
	const layout_type = sanitize_text_field(str_of(r.post.layout_type));
	const status = sanitize_text_field(str_of(options.status));
	if (!(await et_fb_current_user_can_save(wp, post_id, status))) return send_json(r, false);
	let update: number | false = false;
	let sanitized_content = '';
	if (!('skip_post_update' in r.post)) {
		if (str_of(rec(options.conditional_tags).is_layout_block)) throw new Error("BINA's layout block previews are not ported yet.");
		// (the posted values are unslashed here: stripslashes( $_POST['modules'] ) already)
		const shortcode_data = 'modules' in r.post ? JSON.parse(str_of(r.post.modules)) as PhpValue : [];
		if (!(await get_post_meta(wp, post_id, '_et_pb_built_for_post_type'))) await update_post_meta(wp, post_id, '_et_pb_built_for_post_type', 'page');
		let post_content: string;
		// The default editor's content not edited in the builder (the backend builder sends this when its page was left as it
		// was, rest_sanitize_boolean): the default editor back on, the content it had before the builder.
		if ('return_to_default_editor' in r.post && ['1', 'true', 'on', 'yes'].includes(str_of(r.post.return_to_default_editor).toLowerCase())) {
			await update_post_meta(wp, post_id, '_et_pb_use_builder', 'off');
			await update_post_meta(wp, post_id, '_et_pb_show_page_creation', 'on');
			post_content = strval(await get_post_meta(wp, post_id, '_et_pb_old_content'));
		} else {
			await update_post_meta(wp, post_id, '_et_pb_use_builder', 'on');
			post_content = await et_fb_process_to_shortcode(wp, shortcode_data, options, layout_type, true, true);
		}
		// sanitize_post_field( 'post_content', …, 'db' ) of the slashed content: content_save_pre (and for a user without
		// unfiltered_html kses_init_filters' wp_filter_post_kses, which unslashes, filters and slashes again; wp_filter_global_styles_post
		// before it leaves what is not a global styles' JSON as it is).
		const unfiltered = await current_user_can(wp, 'unfiltered_html');
		const use_balance_tags = wp.options.get('use_balanceTags');
		const save_pre = (slashed: boolean, c: string) => {
			c = convert_invalid_entities(c);
			if (!unfiltered) c = slashed ? addslashes(wp_filter_post_kses(stripslashes(c))) : wp_filter_post_kses(c);
			return balanceTags(use_balance_tags, c);
		};
		sanitized_content = save_pre(true, post_content);
		// wp_update_post() unslashes what it is given (wp_insert_post: the backslashes et_fb_process_to_shortcode doubled), after
		// sanitize_post() ran content_save_pre on it; then wp_insert_post_data (et_builder_sanitize_dynamic_content_fields).
		const saved_content = await et_builder_sanitize_dynamic_content_fields(wp, stripslashes(save_pre(true, post_content)));
		update = (await wp_update_post(wp, post_id, { post_content: saved_content, ...(status ? { post_status: status } : {}) })) ? post_id : false;
	}
	// A global module of the Divi Library: its unsynced options (selective sync). (stripslashes(): r.post is unslashed already)
	if (layout_type === 'module' && 'unsyncedGlobalSettings' in r.post && str_of(r.post.unsyncedGlobalSettings) !== 'none') {
		await update_post_meta(wp, post_id, '_et_pb_excluded_global_options', sanitize_text_field(str_of(r.post.unsyncedGlobalSettings)));
	}
	const post_author = wp.user?.ID ?? 0;
	const autosave = await wp_get_post_autosave(wp, post_id, post_author);
	if (autosave) await wp_delete_post_revision(wp, autosave.ID);
	if (r.post.settings && typeof r.post.settings === 'object') await et_builder_update_settings(wp, rec(r.post.settings), post_id);
	// (not a Theme Builder layout's save)
	const is_theme_builder_layout = ['et_header_layout', 'et_body_layout', 'et_footer_layout'].includes((await get_post(wp, post_id))?.post_type ?? '');
	if (r.post.preferences && typeof r.post.preferences === 'object' && !is_theme_builder_layout) {
		const limited_prefix = str_of(r.post.et_builder_mode) === 'limited' ? 'limited_' : '';
		const prefs = rec(r.post.preferences);
		const { unsynced_preferences } = vb_dump();
		// et_fb_app_preferences_settings(): the view mode's default is the wireframe where the backend builder is on (admin-ajax.php
		// once it is activated)
		const bfb = await (await import('./core')).et_builder_bfb_enabled(wp);
		for (const [key, data] of vb_dump().app_preferences) {
			const posted = rec(prefs[key]);
			const default_value = key === 'view_mode' ? (bfb ? 'wireframe' : 'desktop') : data.default as PhpValue;
			let value: PhpValue = 'value' in posted ? posted.value : default_value;
			if (data.type === 'int') value = absint(value);
			else if (data.type === 'bool') value = value === 'true' ? 'true' : 'false';
			else value = sanitize_text_field(str_of(value));
			if (!php_empty_value(value) && typeof data.max_length === 'number' && data.max_length > 0) value = String(value).slice(0, data.max_length);
			await et_update_option(wp, `et_fb_pref_${unsynced_preferences.includes(key) ? limited_prefix : ''}${key}`, value);
		}
	}
	if (rec(r.post.ab_testing).is_clear_stats === 'true') throw new Error("BINA's A/B testing stats are not ported yet.");
	// do_action( 'et_save_post' ): et_divi_save_post unsets the post's caches.
	await update_post_meta(wp, post_id, '_et_pb_first_image', '');
	await update_post_meta(wp, post_id, '_et_pb_truncate_post', '');
	await update_post_meta(wp, post_id, '_et_pb_truncate_post_date', '');
	if (update) {
		if (!php_empty_value(r.post.et_builder_version)) await update_post_meta(wp, post_id, '_et_builder_version', sanitize_text_field(str_of(r.post.et_builder_version)));
		const saved = (await get_post(wp, update))!;
		const builder_post_content = stripslashes(sanitized_content);
		const rendered = sanitize_text_field(str_of(rec(options).return_rendered_content) || 'false') === 'true' ? await do_shortcode(wp, saved.post_content) : '';
		const saved_verification = saved.post_content === builder_post_content;
		if (saved_verification) {
			const cleaned = saved.post_content.replace(/[\x00-\x1F\x7F]/gu, '');
			const m = [...cleaned.matchAll(/\[et_pb_section(.*?)?\]\[et_pb_row(.*?)?\]\[et_pb_column(.*?)?\](.+?)\[\/et_pb_column\]\[\/et_pb_row\]\[\/et_pb_section\]/gm)];
			if (m.length) await update_post_meta(wp, post_id, '_et_pb_show_page_creation', 'off');
			else await delete_post_meta(wp, post_id, '_et_pb_show_page_creation');
		}
		// do_action( 'et_update_post' ): WooCommerce's only.
		return send_json(r, true, { status: saved.post_status, save_verification: saved_verification, rendered_content: rendered });
	}
	return 'skip_post_update' in r.post ? send_json(r, true) : send_json(r, false);
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/functions.php et_fb_retrieve_builder_data 4.27.6 (the definitions as the dump's
// cached file holds them, with this site's URL; no zlib)
add_action('wp_ajax_et_fb_retrieve_builder_data', 'et_fb_retrieve_builder_data', async (wp: WP, r: ThemeAjaxRequest) => {
	const die = (body: string) => { r.died = { status: 200 }; return body; };
	if (!wp_verify_nonce(wp, str_of(r.post.et_fb_helper_nonce) || null, 'et_fb_load_helper_assets_nonce')) return die('-1');
	const post_id = sanitize_text_field(str_of(r.post.et_post_id));
	const post = /^\d+$/.test(post_id) ? await get_post(wp, Number(post_id)) : null;
	if (!(await current_user_can(wp, 'edit_posts')) || !post || !(await can_post(wp, post, 'edit'))) return die('-1');
	const post_type = str_of(r.post.et_post_type) ? sanitize_text_field(str_of(r.post.et_post_type)) : 'post';
	const layout_type = sanitize_text_field(str_of(r.post.et_layout_type));
	// (a Divi Library item's definitions are the page's: visual-builder-library.json's dump checks)
	const file = vb_dump().files[post_type === 'et_pb_layout' ? 'page' : post_type]?.definitions;
	if (!file) throw new Error(`BINA's Visual Builder definitions for the post type "${post_type}" are not ported yet (not in the dump).`);
	// et_fb_get_builder_definitions( $post_type ) as JSON: the cached file's object, the site URL with its protocol again.
	const definitions = file.slice('window.ETBuilderBackend=jQuery.extend(true,'.length, -',window.ETBuilderBackend)'.length)
		.replaceAll('{{siteurl_noproto}}', wp.siteurl.replaceAll('/', '\\/'));
	// (array_merge: the fields' keys after the definitions', in their order)
	const fields = Object.entries(await et_fb_get_builder_shortcode_object(wp, post, layout_type)).map(([k, v]) => `,${JSON.stringify(k)}:${wp_json_encode(v as PhpValue)}`).join('');
	return die(`${definitions.slice(0, -1)}${fields}}`);
}, 10, BUILDER_FRAMEWORK);

// The computed fields' callbacks (by the name the dump gives them), each its own port; another one throws. A callback gets the
// settings its field depends on, the page's conditional tags and its current page (all strings, as the app posts them).
type ComputedCallback = (wp: WP, depends_on: Item, conditional_tags: Item, current_page: Item) => Promise<unknown>;
const COMPUTED_CALLBACKS: Record<string, ComputedCallback> = {
	'ET_Builder_Column::get_column_video_background': async (wp, depends_on) => (await import('./class-et-builder-element')).get_column_video_background(wp, depends_on),
	'ET_Builder_Module_Audio::get_audio': async (wp, depends_on) => (await import('./module/Audio')).get_audio(wp, depends_on),
	'ET_Builder_Module_Blog::get_blog_posts': async (wp, ...args) => (await import('./module/Blog')).get_blog_posts(wp, ...args),
	'ET_Builder_Module_Helper_ResponsiveOptions::get_video_background': async (wp, depends_on) => (await import('./module/helpers/ResponsiveOptions')).get_video_background(wp, depends_on),
	'ET_Builder_Module_Filterable_Portfolio::get_portfolio_terms': async (wp, depends_on) => (await import('./module/Portfolio')).get_portfolio_terms(wp, depends_on),
	'ET_Builder_Module_Filterable_Portfolio::get_portfolio_item': async (wp, depends_on) => (await import('./module/Portfolio')).filterable_get_portfolio_item_computed(wp, depends_on),
	'ET_Builder_Module_Fullwidth_Menu::get_fullwidth_menu': async (wp, depends_on) => (await import('./module/Menu')).get_fullwidth_menu_computed(wp, 'et_pb_fullwidth_menu', depends_on),
	'ET_Builder_Module_Fullwidth_Portfolio::get_portfolio_item': async (wp, depends_on) => (await import('./module/FullwidthPortfolio')).get_portfolio_item_computed(wp, depends_on),
	'ET_Builder_Module_Fullwidth_Post_Slider::get_blog_posts': async (wp, ...args) => (await import('./module/PostSlider')).get_blog_posts_computed(wp, true, ...args),
	'ET_Builder_Module_Gallery::get_gallery': async (wp, depends_on) => (await import('./module/Gallery')).get_gallery_computed(wp, depends_on),
	'ET_Builder_Module_Menu::get_fullwidth_menu': async (wp, depends_on) => (await import('./module/Menu')).get_fullwidth_menu_computed(wp, 'et_pb_menu', depends_on),
	'ET_Builder_Module_Portfolio::get_portfolio_item': async (wp, ...args) => (await import('./module/Portfolio')).get_portfolio_item_computed(wp, ...args),
	'ET_Builder_Module_Post_Slider::get_blog_posts': async (wp, ...args) => (await import('./module/PostSlider')).get_blog_posts_computed(wp, false, ...args),
	'ET_Builder_Module_Posts_Navigation::get_posts_navigation': async (wp, ...args) => (await import('./module/PostsNavigation')).get_posts_navigation_computed(wp, ...args),
	'ET_Builder_Module_Sidebar::get_sidebar': async (wp, depends_on) => (await import('./module/Sidebar')).get_sidebar(wp, depends_on),
	'ET_Builder_Module_Slider_Item::get_video_embed': async (wp, depends_on) => (await import('./module/SliderItem')).get_video_embed(wp, depends_on),
	'ET_Builder_Module_Video::get_video': async (wp, depends_on) => (await import('./module/Video')).get_video(wp, { src: '', src_webm: '', ...depends_on } as { src: string; src_webm: string }),
	'ET_Builder_Module_Video::get_video_cover_src': async (wp, depends_on, _tags, current_page) => (await import('./module/Video')).get_video_cover_src(wp, depends_on, {}, current_page),
	'ET_Builder_Module_Video_Slider_Item::get_oembed_thumbnail': async (wp, depends_on, _tags, current_page) => (await import('./module/VideoSlider')).get_oembed_thumbnail(wp, depends_on, {}, current_page),
	'ET_Builder_Module_Video_Slider_Item::is_oembed': async (wp, depends_on) => (await import('./module/VideoSlider')).is_oembed(wp, depends_on),
	'ET_Builder_Module_Video_Slider_Item::get_oembed': async (wp, depends_on) => (await import('./module/VideoSlider')).get_oembed(wp, depends_on),
};

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_process_computed_property 4.27.6 (the callbacks of
// COMPUTED_CALLBACKS)
add_action('wp_ajax_et_pb_process_computed_property', 'et_pb_process_computed_property', async (wp: WP, r: ThemeAjaxRequest) => {
	const die = (body: string) => { r.died = { status: 200 }; return body; };
	if (!wp_verify_nonce(wp, sanitize_text_field(str_of(r.post.et_pb_process_computed_property_nonce)) || null, 'et_pb_process_computed_property_nonce')) return die('-1');
	if (!(await current_user_can(wp, 'edit_posts'))) return die('-1');
	// Shouldn't even be a possibility, but... (the answer is JSON, as computing `__page` can exit here too)
	if (!('depends_on' in r.post) || !('conditional_tags' in r.post) || !('current_page' in r.post)) return die(wp_json_encode(null));
	// allowlist keys (et_fb_conditional_tag_params(), et_fb_current_page_params(): the dump's keys), then sanitize values.
	const dynamic = vb_dump().dynamic as { conditionalTags: Item; currentPage: Item };
	const allowlist = (posted: Item, keys: Item) => Object.fromEntries(Object.entries(posted).filter(([k]) => k in keys));
	const conditional_tags = rec(sanitize_text_fields(allowlist(rec(r.post.conditional_tags), dynamic.conditionalTags)));
	const current_page = rec(sanitize_text_fields(allowlist(rec(r.post.current_page), dynamic.currentPage)));
	const module_slug = sanitize_text_field(str_of(r.post.module_type));
	const request_type = sanitize_text_field(str_of(r.post.request_type));
	if (['404', 'archive', 'home'].includes(request_type)) {
		// On non-singular page, we do not have $current_page id, so we will check if user has theme_builder capability.
		if (!(await et_pb_is_allowed(wp, 'theme_builder'))) return die('-1');
	} else {
		// For other pages, we will check if user can edit specific post.
		const page = absint(current_page.id) ? await get_post(wp, absint(current_page.id)) : null;
		if (!page || !(await can_post(wp, page, 'edit'))) return die('-1');
	}
	// Check if there is page id.
	if (php_empty_value(current_page.id) && request_type !== '404') return die('-1');
	// $_POST['depends_on'] is a single dimensional assoc array created by jQuery.ajax data param, sanitize each key and value.
	const depends_on: Item = {};
	for (const [key, value] of Object.entries(rec(r.post.depends_on))) {
		let sanitized_value: string;
		if (typeof value === 'string' && value.includes('%')) {
			// `sanitize_text_fields` removes octets `%[a-f0-9]{2}` and would zap icon values / `%date`
			// so we prefix octets with `_` to protected them and remove the prefix after sanitization.
			sanitized_value = sanitize_text_field(value.replace(/%([a-f0-9]{2})/g, '%_$1')).replace(/%_([a-f0-9]{2})/g, '%$1');
		} else sanitized_value = typeof value === 'object' && value !== null ? '' : sanitize_text_field(str_of(value));
		depends_on[sanitize_text_field(key)] = sanitized_value;
	}
	// Since VB performance, a single ajax request can compute several properties: computed_property can be an array.
	const many = r.post.computed_property !== null && typeof r.post.computed_property === 'object';
	const computed_property = many ? Object.values(rec(r.post.computed_property)).map(v => sanitize_text_field(str_of(v))) : sanitize_text_field(str_of(r.post.computed_property));
	// get all fields for module (the dump's, ET_Builder_Element::get_module_fields()), and only valid fields passed through.
	const module = vb_dump().modules[module_slug];
	const fields = module?.fields ?? {};
	for (const key of Object.keys(depends_on)) if (!(key in fields)) delete depends_on[key];
	const callback = (property: string): ComputedCallback | null => {
		const name = module?.computed[property];
		if (!name) return null;
		const ported = COMPUTED_CALLBACKS[name];
		if (!ported) throw new Error(`BINA's computed property ${property} (${name}) is not ported yet.`);
		return ported;
	};
	// et_fb_is_computed_callback_ajax(): what the callbacks read while they run.
	computed_ajax.add(wp);
	if (Array.isArray(computed_property)) {
		const results: Record<string, unknown> = {};
		for (const property of computed_property) {
			const cb = property in fields ? callback(property) : null;
			if (cb) results[property] = await cb(wp, depends_on, conditional_tags, current_page);
		}
		if (!Object.keys(results).length) return die('-1');
		return die(wp_json_encode(results));
	}
	// computed property field.
	const cb = callback(computed_property);
	return die(cb ? wp_json_encode(await cb(wp, depends_on, conditional_tags, current_page)) : '-1');
}, 10, BUILDER_FRAMEWORK);

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_is_computed_callback_ajax 4.27.6
// The requests et_pb_process_computed_property() answers: et_fb_is_computed_callback_ajax() (admin-ajax.php's $_REQUEST['action'],
// which the request does not keep: the handler marks its request).
const computed_ajax = new WeakSet<WP>();
export const et_fb_is_computed_callback_ajax = (wp: WP) => wp_doing_ajax(wp) && computed_ajax.has(wp);

// @ports wp-content/themes/Divi/includes/builder/core.php et_fb_conditional_tag 4.27.6 (WordPress's own tags: those the callbacks
// read; another one throws)
// A conditional tag the app passes the computed callbacks ('true' / 'false' strings), else WordPress's own.
export function et_fb_conditional_tag(wp: WP, name: string, conditional_tags: Record<string, unknown>): boolean {
	if (wp_doing_ajax(wp) && name in conditional_tags) return conditional_tags[name] === 'true';
	const q = wp.globals.wp_query;
	if (name === 'is_front_page') return !!q?.is_front_page;
	if (name === 'is_single') return !!q?.is_single;
	if (name === 'is_search') return !!q?.is_search;
	if (name === 'et_is_builder_plugin_active') return false; // et_is_builder_plugin_active(): the theme, not the plugin
	throw new Error(`BINA's conditional tag ${name} for the computed settings is not ported yet.`);
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_set_parallax_bg_wrap_border_radius 4.27.6
// The module's border radius on its parallax image's wrapper, per device and on hover.
export function et_set_parallax_bg_wrap_border_radius(wp: WP, props: Record<string, string>, module: string, order_class: string) {
	const border_radius_values: Record<string, string> = get_property_values(props, 'border_radii');
	const has_value = (v: string | undefined) => v !== undefined && v !== null && v !== ''; // et_builder_has_value()
	const border_radius_hover_enabled = has_value(props.border_radii__hover_enabled) ? props.border_radii__hover_enabled : ''; // et_builder_module_prop()
	const border_radius_hover_values = has_value(props.border_radii__hover) ? props.border_radii__hover : '';
	for (const device of ['desktop', 'tablet', 'phone']) {
		if (border_radius_values[device] === 'on||||') {
			border_radius_values[device] = '';
			continue;
		}
		border_radius_values[device] = et_format_parallax_bg_wrap_radius_values(border_radius_values[device]);
	}
	generate_responsive_css(wp, border_radius_values, `${order_class} .et_parallax_bg_wrap`, 'border-radius', module, '', 'border');
	const radius_hover_values = border_radius_hover_enabled === 'on|hover' ? et_format_parallax_bg_wrap_radius_values(border_radius_hover_values) : border_radius_values.desktop;
	if (radius_hover_values && radius_hover_values !== '0') {
		set_style(wp, module, { selector: `${order_class}:hover .et_parallax_bg_wrap`, declaration: esc_html(`border-radius: ${radius_hover_values};`) });
	}
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_format_parallax_bg_wrap_radius_values 4.27.6
export function et_format_parallax_bg_wrap_radius_values(border_radius_values: string): string {
	const radius_array = border_radius_values.split('|');
	const radius_values: string[] = [];
	for (let i = 1; i < radius_array.length; i++) radius_values.push(radius_array[i] && radius_array[i] !== '0' ? radius_array[i] : '0');
	return radius_values.join(' ').trim();
}
