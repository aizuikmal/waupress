// ← wp-content/themes/Divi/functions.php: what Divi sets up when it is the active theme (et_setup_theme, its widget
// areas, its menus) and the templates that print its pages. Divi itself is the user's own zip (vendor/Divi.zip); this
// is the port of its PHP.
import { get_template_part, register_theme_templates } from '..';
import type { WP } from '../../../wp-settings';
import { esc_attr, esc_html } from '../../../html';
import type { WP_Admin_Bar } from '../../../wp-includes/admin-bar';
import { current_user_can } from '../../../wp-includes/capabilities';
import { is_customize_preview } from '../../../wp-includes/customize-preview';
import { register_nav_menus } from '../../../wp-includes/nav-menu';
import { add_action, add_filter, apply_filters, do_action, remove_action } from '../../../wp-includes/plugin';
import { get_shortcode_regex } from '../../../wp-includes/shortcodes';
import { has_post_format } from '../../../wp-includes/post-formats';
import { ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, et_theme_builder_overrides_layout } from './includes/builder/frontend-builder/theme-builder/theme-builder';
import { esc_url } from '../../../wp-includes/formatting';
import { get_post_meta } from '../../../wp-includes/post';
import { wp_nav_menu } from '../../../wp-includes/nav-menu-template';
import { post_password_required } from '../../../wp-includes/post-template';
import { add_theme_page_templates, add_theme_support } from '../../../wp-includes/theme';
import { add_theme_image_sizes, set_content_width } from '../../../wp-includes/media';
import { maybe_unserialize } from '../../../php';
import { get_locale } from '../../../wp-includes/l10n';
import { is_active_sidebar } from '../../../wp-includes/widgets';
import { et_add_legacy_shortcode_css, et_add_legacy_shortcode_js, et_get_option, et_update_option, php_empty, strval } from './epanel/custom_functions';
import { comments_open } from '../../../wp-includes/comment-template';
import { sanitize_text_field } from '../../../wp-includes/formatting';
import {
	wp_add_inline_style, wp_dequeue, wp_deregister_style, wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style,
} from '../../../wp-includes/class-wp-scripts';
import { et_code_snippets_vb_hooks, et_core_use_google_fonts, ksort } from './core/functions';
import {
	et_builder_get_custom_fonts, et_builder_get_font_weight_list, et_builder_get_google_fonts, et_builder_get_websafe_fonts, et_builder_post_is_of_custom_post_type,
	et_builder_should_wrap_styles, et_pb_is_allowed, et_pb_is_pagebuilder_used,
} from './includes/builder/core';
import { google_fonts_feature } from './includes/builder/class-et-builder-google-fonts-feature';
import { brand_theme, brand_theme_admin_css, brand_theme_on } from '../../../brand';
import { et_use_dynamic_css } from './includes/builder/feature/dynamic-assets/dynamic-assets';
import { et_dynamic_assets_hooks } from './includes/builder/feature/dynamic-assets/class-dynamic-assets';
import { et_builder_get_modules_js_data_hook } from './includes/builder/framework';
import { et_gb_block_editor_integration_hooks } from './includes/builder/feature/BlockEditorIntegration';
import { et_divi_get_row_advanced_options_selector_replacement } from './et-pagebuilder/et-pagebuilder';
import { et_common_wp_head_hooks } from './common/admin'; // et_common_data in the admin head
import './includes/functions/sidebars';
import './includes/widgets'; // includes/widgets.php: the theme's widgets
import './includes/functions/sanitization';
import { footer_php } from './footer';
import { header_php } from './header';
import { navigation_php, no_results_php } from './includes/navigation';
import { social_icons_php } from './includes/social_icons';
import { index_php } from './index';
import { page_php } from './page';
import { page_template_blank_php } from './page-template-blank';
import { single_php } from './single';
import { single_project_php } from './single-project';
import { _404_php } from './404';
import { comments_php } from './comments';
import { sidebar_footer_php, sidebar_php } from './sidebar';
import { theme_after_footer_php, theme_after_header_php, theme_after_wrappers_php, theme_before_wrappers_php, theme_footer_php } from './theme-before-wrappers';
import { et_divi_theme_builder_hooks } from './includes/theme-builder';
import { et_theme_builder_frontend_hooks } from './includes/builder/frontend-builder/theme-builder/frontend';
import { et_theme_builder_register_entities, type TemplateLayouts } from './includes/builder/frontend-builder/theme-builder/theme-builder';
import { et_builder_tbitem_library_register } from './includes/builder/frontend-builder/theme-builder/TBItemLibrary';
import { et_pb_preview_hooks } from './includes/builder/template-preview';
import { theme_header_php } from './theme-header';

import { not_ported, THEME } from './theme';
import { add_menu_page, add_submenu_page } from '../../../wp-admin/includes/plugin';
import { et_divi_version_rollback_enable } from './core/components/VersionRollback';
import { et_add_divi_support_center } from './core/components/SupportCenter';
import { add_admin_submenu_item, onboarding_scripts } from './onboarding/onboarding';
import { et_theme_builder_add_admin_page, et_theme_builder_admin_hooks } from './includes/builder/frontend-builder/theme-builder/admin';
import { et_bfb_frame_hooks } from './includes/builder/frontend-builder/bfb-template';
import { et_builder_enqueue_font, et_divi_role_editor_page, et_pb_admin_hooks, et_pb_post_format, et_pb_postinfo_meta } from './includes/builder/functions';
import './includes/builder/ab-testing'; // the builder loads before the theme's init (et_divi_activate_features)
import './epanel/shortcodes/shortcodes';
import './includes/builder/main-modules'; // on init, after the theme's shortcodes
import { et_divi_options_page } from './epanel/core_functions'; // ePanel's hooks, after everything above has added its own
export { THEME };

// @ports wp-content/themes/Divi/functions.php et_setup_theme 4.27.6 (menus and theme supports)
// @ports wp-content/themes/Divi/functions.php $content_width 4.27.6
set_content_width(THEME, 1080);

// @ports wp-content/themes/Divi/post_thumbnails_divi.php 4.27.6 (no et_theme_image_sizes / et_post_thumbnails_crop filters)
// @ports wp-content/themes/Divi/core/functions.php et_is_responsive_images_enabled 4.27.6 (read here from the raw option: the
// sizes are worked out synchronously)
// @ports wp-content/themes/Divi/includes/builder/functions.php et_screen_sizes 4.27.6 (desktop, tablet, phone)
add_theme_image_sizes(THEME, (wp: WP) => {
	const sizes: [string, { width: number; height: number; crop: boolean }][] = [
		['et-pb-post-main-image', { width: 400, height: 250, crop: true }], ['et-pb-post-main-image-fullwidth', { width: 1080, height: 675, crop: true }],
		['et-pb-portfolio-image', { width: 400, height: 284, crop: true }], ['et-pb-portfolio-module-image', { width: 510, height: 382, crop: true }],
		['et-pb-portfolio-image-single', { width: 1080, height: 9999, crop: false }], ['et-pb-gallery-module-image-portrait', { width: 400, height: 516, crop: true }],
		['et-pb-post-main-image-fullwidth-large', { width: 2880, height: 1800, crop: true }],
	];
	const raw = wp.options.get('et_divi');
	const options = raw ? maybe_unserialize(raw) as Record<string, unknown> : {};
	const set = options && typeof options === 'object' && options.divi_enable_responsive_images !== undefined && options.divi_enable_responsive_images !== null;
	if ((set ? options.divi_enable_responsive_images : 'on') === 'on') { // et_get_option( 'divi_enable_responsive_images', 'on' )
		for (const [breakpoint, width] of [['desktop', 1280], ['tablet', 980], ['phone', 480]] as [string, number][]) sizes.push([`et-pb-image--responsive--${breakpoint}`, { width, height: Math.round(width * 0.5625), crop: true }]);
	}
	return sizes;
});
register_nav_menus(THEME, { 'primary-menu': 'Primary Menu', 'secondary-menu': 'Secondary Menu', 'footer-menu': 'Footer Menu' });
add_theme_support(THEME, 'title-tag');
add_theme_support(THEME, 'post-thumbnails'); // post_thumbnails_divi.php
// The legacy shortcodes' CSS and JS, when one renders (shortcodes.php fires et_do_legacy_shortcode).
add_action('et_do_legacy_shortcode', 'et_add_legacy_shortcode_css', et_add_legacy_shortcode_css, 10, THEME);
add_action('et_do_legacy_shortcode', 'et_add_legacy_shortcode_js', et_add_legacy_shortcode_js, 10, THEME);

// The theme's page templates (their file headers: page-template-blank.php's "Template Name: Blank Page")
add_theme_page_templates(THEME, [{ file: 'page-template-blank.php', name: 'Blank Page' }]);
// epanel/custom_functions.php adds these when it loads.
add_theme_support(THEME, 'custom-background');
add_theme_support(THEME, 'automatic-feed-links');
add_theme_support(THEME, 'post-formats', ['video', 'audio', 'quote', 'gallery', 'link']);
for (const f of ['woocommerce', 'wc-product-gallery-zoom', 'wc-product-gallery-lightbox', 'wc-product-gallery-slider', 'customize-selective-refresh-widgets', 'wp-block-styles']) add_theme_support(THEME, f);

register_theme_templates(THEME, {
	'index.php': index_php, 'page.php': page_php, 'page-template-blank.php': page_template_blank_php, 'single.php': single_php, 'single-project.php': single_project_php, '404.php': _404_php, 'comments.php': comments_php, 'header.php': header_php, 'footer.php': footer_php, 'sidebar.php': sidebar_php, 'sidebar-footer.php': sidebar_footer_php,
	'includes/navigation.php': navigation_php, 'includes/no-results.php': no_results_php, 'includes/social_icons.php': social_icons_php,
	'theme-before-wrappers.php': theme_before_wrappers_php, 'theme-after-header.php': theme_after_header_php, 'theme-footer.php': theme_footer_php,
	'theme-after-footer.php': theme_after_footer_php, 'theme-after-wrappers.php': theme_after_wrappers_php, 'theme-header.php': theme_header_php,
});

// @ports wp-content/themes/Divi/includes/block-editor-integration.php et_divi_block_editor_styles 4.27.6 (in wp-admin)
add_action('enqueue_block_assets', 'et_divi_block_editor_styles', (wp: WP) => {
	wp_register_style(wp, 'divi-block-editor-style', `${wp.siteurl}/wp-content/themes/Divi/css/editor-blocks.css`, [], '4.27.6'); // et_get_theme_version()
	wp_enqueue_style(wp, 'divi-block-editor-style');
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_theme_epanel_reminder 4.27.6 (once, until a logo is set; the message as
// et_get_safe_localization's kses leaves it)
add_action('admin_notices', 'et_theme_epanel_reminder', async (wp: WP) => {
	if ((await et_get_option(wp, 'divi_logo')) !== false || (await et_get_option(wp, 'divi_2_4_documentation_message')) !== false) return '';
	await et_update_option(wp, 'divi_2_4_documentation_message', 'triggered');
	return brand_theme(wp, `<div class="notice is-dismissible" style="background-color: #6C2EB9; color: #fff; border-left: none;">
				<p>Welcome to Divi! Before diving in to your new theme, please visit the <a href="http://www.elegantthemes.com/gallery/divi/readme.html" style="color: #fff;font-weight: bold" target="_blank">Divi Documentation</a> page for access to dozens of in-depth tutorials.</p>
			</div>`);
}, 10, THEME);

// Not Divi's: BINA's marks where Divi draws its glyphs (admin menu icon, Theme Options title), while branding is on
// (src/brand.ts). Last on admin_head, so nothing prints after it.
add_action('admin_head', 'waupress_brand_theme_css', (wp: WP) => (brand_theme_on(wp) ? brand_theme_admin_css() : ''), Number.MAX_SAFE_INTEGER, THEME);
// ---- WooCommerce's image sizes, set once (Divi 1.3) ----

// @ports wp-content/themes/Divi/functions.php et_divi_woocommerce_image_dimensions 4.27.6
async function et_divi_woocommerce_image_dimensions(wp: WP) {
	const { update_option } = await import('../../../wp-includes/option'); // (dynamic: this file's static imports keep the load order)
	await update_option(wp, 'shop_catalog_image_size', { width: '400', height: '400', crop: 1 });
	await update_option(wp, 'shop_single_image_size', { width: '510', height: '9999', crop: 0 });
	await update_option(wp, 'shop_thumbnail_image_size', { width: '157', height: '157', crop: 1 });
}
const activated_page = (wp: WP) => wp.url.pathname === '/wp-admin/themes.php' && wp.url.searchParams.has('activated');
// The file-level block of functions.php on themes.php?activated (where WordPress lands after an activation): the cache notice
// marked as seen for this version (when functions.php loads, before after_setup_theme), and the image sizes on init 1.
add_action('after_setup_theme', 'et_pb_cache_notice', async (wp: WP) => {
	if (!activated_page(wp)) return;
	const { update_option } = await import('../../../wp-includes/option');
	await update_option(wp, 'et_pb_cache_notice', { [et_get_theme_version()]: 'ignore' }); // Prevent Cache Warning From Being Displayed On First Install
}, -1e9, THEME);
add_action('init', 'et_divi_woocommerce_image_dimensions', async (wp: WP) => { if (activated_page(wp)) await et_divi_woocommerce_image_dimensions(wp); }, 1, THEME);
// @ports wp-content/themes/Divi/functions.php et_divi_check_woocommerce_images 4.27.6
add_action('admin_init', 'et_divi_check_woocommerce_images', async (wp: WP) => {
	if ((await et_get_option(wp, 'divi_1_3_images')) === 'checked') return;
	await et_divi_woocommerce_image_dimensions(wp);
	await et_update_option(wp, 'divi_1_3_images', 'checked');
}, 10, THEME);

// ---- The front end's fonts, scripts and stylesheet (wp_enqueue_scripts) ----

const template_directory_uri = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi`;
const et_get_theme_version = () => '4.27.6'; // et_get_theme_version(): Divi's Version header (no child themes here)

// @ports wp-content/themes/Divi/functions.php et_divi_fonts_url 4.27.6 (add_query_arg leaves the values as they are)
async function et_divi_fonts_url(wp: WP): Promise<string> {
	if (!(await et_core_use_google_fonts(wp))) return '';
	const subset = (await et_get_option(wp, 'divi_gf_enable_all_character_sets', 'false')) === 'false' ? 'latin,latin-ext' : 'cyrillic,cyrillic-ext,greek,greek-ext,latin,latin-ext,vietnamese';
	return `https://fonts.googleapis.com/css?family=Open+Sans:300italic,400italic,600italic,700italic,800italic,400,300,600,700,800&subset=${subset}&display=swap`;
}

// @ports wp-content/themes/Divi/functions.php et_divi_load_fonts 4.27.6 (Open Sans, inline from the Google Fonts cache)
add_action('wp_enqueue_scripts', 'et_divi_load_fonts', async (wp: WP) => {
	const url = await et_divi_fonts_url(wp);
	const body_font = sanitize_text_field(strval(await et_get_option(wp, 'body_font', 'none')));
	// (et_fb_enabled(): the Visual Builder, as et_core_is_fb_enabled decides it; imported here, see et_divi_load_scripts_styles)
	const is_et_fb_enabled = async () => (await import('./includes/builder/frontend-builder/init')).et_core_is_fb_enabled(wp);
	// Determine whether current page needs Open Sans or not
	const no_open_sans = !is_customize_preview(wp) && body_font !== 'none' && body_font !== '' && !(await is_et_fb_enabled());
	if (!url || no_open_sans) return '';
	const feature = await google_fonts_feature(wp);
	if (await feature.is_option_enabled('google_fonts_inline')) {
		const contents = await feature.get('google-fonts', async () => feature.fetch(url), sanitize_text_field(url));
		if (contents !== false) return `<style id="et-divi-open-sans-inline-css">${strval(contents)}</style>`;
	}
	wp_register_style(wp, 'et-divi-open-sans', url, [], null);
	wp_enqueue_style(wp, 'et-divi-open-sans');
	return '';
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_get_old_one_font_languages 4.27.6
export const et_get_old_one_font_languages = (): Record<string, { language_name: string; google_font_url: string; font_family: string }> => ({
	he_IL: { language_name: 'Hebrew', google_font_url: '//fonts.googleapis.com/earlyaccess/alefhebrew.css', font_family: 'Alef Hebrew' },
	ar: { language_name: 'Arabic', google_font_url: '//fonts.googleapis.com/earlyaccess/lateef.css', font_family: 'Lateef' },
	th: { language_name: 'Thai', google_font_url: '//fonts.googleapis.com/earlyaccess/notosansthai.css', font_family: 'Noto Sans Thai' },
	ja: { language_name: 'Japanese', google_font_url: '//fonts.googleapis.com/earlyaccess/notosansjapanese.css', font_family: 'Noto Sans Japanese' },
	ko_KR: { language_name: 'Korean', google_font_url: '//fonts.googleapis.com/earlyaccess/hanna.css', font_family: 'Hanna' },
	ml_IN: { language_name: 'Malayalam', google_font_url: '//fonts.googleapis.com/earlyaccess/notosansmalayalam.css', font_family: 'Noto Sans Malayalam' },
	zh_CN: { language_name: 'Chinese', google_font_url: '//fonts.googleapis.com/earlyaccess/cwtexfangsong.css', font_family: 'cwTeXFangSong' },
});

// @ports wp-content/themes/Divi/functions.php et_pb_get_specific_default_font 4.27.6
// Return custom default font-family for the languages which supported one font previously
export function et_pb_get_specific_default_font(font_family: string): string {
	// do nothing if font is not default
	if (font_family !== 'none' && font_family !== '') return font_family;
	// array of the languages which were "one font languages" earlier and have specific defaults
	return et_get_old_one_font_languages()[get_locale()]?.font_family ?? font_family;
}

// @ports wp-content/themes/Divi/functions.php et_divi_load_scripts_styles 4.27.6 (no uploaded fonts: et_builder_enqueue_font throws
// for them, so $et_user_fonts_queue stays empty)
add_action('wp_enqueue_scripts', 'et_divi_load_scripts_styles', async (wp: WP) => {
	const q = wp.globals.wp_query!;
	const post = wp.globals.post;
	const threaded = !php_empty(wp.options.get('thread_comments'));
	const open = !!post && comments_open(wp, post);
	const page_comments = q.is_page && !(post && await et_pb_is_pagebuilder_used(wp, post.ID)) && open && threaded && (await et_get_option(wp, 'divi_show_pagescomments', 'off')) === 'on';
	if ((q.is_single && open && threaded) || page_comments) wp_enqueue_script(wp, 'comment-reply');
	if (q.is_singular && await et_pb_post_format(wp) === 'audio') { wp_enqueue_style(wp, 'wp-mediaelement'); wp_enqueue_script(wp, 'wp-mediaelement'); }
	const header_style = strval(await et_get_option(wp, 'header_style', 'left'));
	const deps = ['jquery', ...(is_customize_preview(wp) || header_style === 'slide' || header_style === 'fullscreen' ? ['jquery-effects-core'] : [])];
	wp_register_script(wp, 'divi-custom-script', `${template_directory_uri(wp)}/js/scripts.min.js`, deps, et_get_theme_version(), true);
	wp_enqueue_script(wp, 'divi-custom-script');
	const divi_data: Record<string, string> = { item_count: '%d Item', items_count: '%d Items' };
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	if (await (await import('./includes/builder/frontend-builder/init')).et_core_is_fb_enabled(wp)) divi_data.row_selector = et_divi_get_row_advanced_options_selector_replacement(wp);
	wp_localize_script(wp, 'divi-custom-script', 'DIVI', divi_data);
	// The fonts set in the Customizer, queued for the footer's Google Fonts request (et_builder_print_font).
	const et_gf_enqueue_fonts: string[] = [];
	for (const name of ['heading_font', 'body_font', 'all_buttons_font', 'primary_nav_font', 'secondary_nav_font', 'slide_nav_font']) {
		const font = sanitize_text_field(et_pb_get_specific_default_font(strval(await et_get_option(wp, name, 'none'))));
		if (font !== 'none') et_gf_enqueue_fonts.push(font);
	}
	if (et_gf_enqueue_fonts.length) {
		const site_domain = get_locale();
		const et_old_one_font_languages = et_get_old_one_font_languages();
		for (const single_font of et_gf_enqueue_fonts) {
			const font_custom_default_data = et_old_one_font_languages[site_domain];
			// enqueue custom default font if needed
			if (font_custom_default_data && single_font === font_custom_default_data.font_family) {
				const et_gf_font_name_slug = font_custom_default_data.language_name.replaceAll(' ', '-').toLowerCase();
				wp_register_style(wp, `et-gf-${et_gf_font_name_slug}`, font_custom_default_data.google_font_url, [], null);
				wp_enqueue_style(wp, `et-gf-${et_gf_font_name_slug}`);
				continue;
			}
			await et_builder_enqueue_font(wp, single_font);
		}
	}
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_enqueue_stylesheet 4.27.6
add_action('wp_enqueue_scripts', 'et_divi_enqueue_stylesheet', (wp: WP) => {
	wp_register_style(wp, 'divi-style', `${template_directory_uri(wp)}/style.css`, [], et_get_theme_version());
	wp_enqueue_style(wp, 'divi-style');
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_replace_parent_stylesheet 4.27.6
// @ports wp-content/themes/Divi/core/functions.php et_core_replace_enqueued_style 4.27.6 (style.css becomes the minified
// stylesheet: the static one when the CSS is not loaded on demand)
add_action('wp_enqueue_scripts', 'et_divi_replace_parent_stylesheet', async (wp: WP) => {
	const cpt = await et_builder_should_wrap_styles(wp) ? '-cpt' : '';
	const dynamic = await et_use_dynamic_css(wp) ? '' : '-static';
	wp_dequeue(wp, 'styles', ['divi-style']);
	wp_deregister_style(wp, 'divi-style');
	wp_register_style(wp, 'divi-style', `${template_directory_uri(wp)}/style${dynamic}${cpt}.min.css`, [], et_get_theme_version());
	wp_enqueue_style(wp, 'divi-style');
}, 99999998, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_print_stylesheet 4.27.6
// @ports wp-content/themes/Divi/functions.php et_divi_dequeue_stylesheet 4.27.6 (at 99999999 in PHP: nothing runs between)
// The minified stylesheet prints inline, its url()s made absolute, in place of the link.
add_action('wp_enqueue_scripts', 'et_divi_print_stylesheet', async (wp: WP) => {
	if ((await et_get_option(wp, 'divi_inline_stylesheet', 'on')) !== 'on' || !(await et_use_dynamic_css(wp))) return;
	const cpt = await et_builder_should_wrap_styles(wp) ? '-cpt' : '';
	const res = await wp.env.ASSETS.fetch(new Request(`${template_directory_uri(wp)}/style${cpt}.min.css`));
	if (!res.ok) return;
	const contents = (await res.text()).replace(/url\(/gi, `url(${template_directory_uri(wp)}/`);
	wp_register_style(wp, 'divi-style-inline', false, [], et_get_theme_version());
	wp_enqueue_style(wp, 'divi-style-inline');
	wp_add_inline_style(wp, 'divi-style-inline', contents);
	wp_dequeue(wp, 'styles', ['divi-style']);
}, 99999998, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_get_top_nav_items 4.27.6
export async function et_divi_get_top_nav_items(wp: WP) {
	const phone_number = strval(await et_get_option(wp, 'phone_number')).trim();
	const email = strval(await et_get_option(wp, 'header_email')).trim();
	const contact_info_defined = !!phone_number || !!email;
	const show_header_social_icons = await et_get_option(wp, 'show_header_social_icons', false);
	const secondary_nav = strval(await wp_nav_menu(wp, { theme_location: 'secondary-menu', container: '', fallback_cb: '', menu_id: 'et-secondary-nav', echo: false }));
	const top_info_defined = contact_info_defined || !!show_header_social_icons || !!secondary_nav;
	const two_info_panels = contact_info_defined && (!!show_header_social_icons || !!secondary_nav);
	return { phone_number, email, contact_info_defined, show_header_social_icons, secondary_nav, top_info_defined, two_info_panels };
}

// @ports wp-content/themes/Divi/functions.php et_divi_footer_active_sidebars 4.27.6
export async function et_divi_footer_active_sidebars(wp: WP): Promise<number[] | false> {
	let any = false;
	for (const n of [2, 3, 4, 5, 6, 7]) if (await is_active_sidebar(wp, n)) { any = true; break; }
	if (!any) return false;
	const columns = strval(await et_get_option(wp, 'footer_columns', '4'));
	if (['1', '2', '3', '4', '5', '6'].includes(columns)) return Array.from({ length: Number(columns) }, (_, i) => i + 2);
	if (['_1_4__3_4', '_3_4__1_4', '_1_3__2_3', '_2_3__1_3', '_3_5__2_5', '_2_5__3_5'].includes(columns)) return [2, 3];
	if (['_1_4__1_2', '_1_2__1_4', '_1_5__3_5', '_3_5__1_5', '_1_4_1_2_1_4', '_1_5_3_5_1_5'].includes(columns)) return [2, 3, 4];
	if (['_1_2__1_6', '_1_6__1_2'].includes(columns)) return [2, 3, 4, 5];
	return [2, 3, 4, 5, 6, 7];
}

// @ports wp-content/themes/Divi/functions.php et_get_footer_credits 4.27.6 (with et_get_safe_localization's allowed tags)
// @ports wp-content/themes/Divi/functions.php et_get_original_footer_credits 4.27.6
// (brand_theme: the maker's credit is ours while branding is on; the Customizer's copy below goes through it too)
const et_get_original_footer_credits = (wp: WP) => brand_theme(wp, 'Designed by <a href="https://www.elegantthemes.com" title="Premium WordPress Themes">Elegant Themes</a> | Powered by <a href="https://www.wordpress.org">WordPress</a>');

export async function et_get_footer_credits(wp: WP): Promise<string> {
	const original = et_get_original_footer_credits(wp);
	if (!php_empty(await et_get_option(wp, 'disable_custom_footer_credits', false))) return '';
	const custom = strval(await et_get_option(wp, 'custom_footer_credits', ''));
	return custom.trim() === '' ? `<p id="footer-info">${original}</p>` : `<div id="footer-info">${custom}</div>`;
}

// @ports wp-content/themes/Divi/functions.php et_divi_post_meta 4.27.6
export async function et_divi_post_meta(wp: WP): Promise<string> {
	const postinfo = await et_get_option(wp, wp.globals.wp_query?.is_single ? 'divi_postinfo2' : 'divi_postinfo1');
	if (php_empty(postinfo) || (typeof postinfo === 'object' && postinfo !== null && !Object.keys(postinfo).length)) return ''; // if ( $postinfo )
	if (typeof postinfo !== 'object' || postinfo === null) throw new Error(`Divi's post info line with a ${typeof postinfo} (in_array() on it) is not ported yet.`);
	let out = '<p class="post-meta">';
	out += await et_pb_postinfo_meta(wp, wp.globals.post!, Object.values(postinfo as object).map(strval), strval(await et_get_option(wp, 'divi_date_format', 'M j, Y')), esc_html('0 comments'), esc_html('1 comment'), `% ${esc_html('comments')}`);
	out += '</p>';
	return out;
}

// static $post_video_num: the videos et_video_embed_html has seen on this request.
const post_video_nums = new WeakMap<WP, number>();
// add_filter( 'embed_oembed_html', 'et_video_embed_html' ), from et_before_content on.
const video_embed_html_on = new WeakSet<WP>();
// @ports wp-content/themes/Divi/functions.php et_video_embed_html 4.27.6
// An embedded video in its own wrapper; the first one of a single video post is hidden (it shows at the top of the page).
async function et_video_embed_html(wp: WP, video: string): Promise<string> {
	if (wp.globals.wp_query?.is_single && (await et_pb_post_format(wp)) === 'video') {
		const post_video_num = (post_video_nums.get(wp) ?? 0) + 1;
		post_video_nums.set(wp, post_video_num);
		// Hide first video in the post content on single video post page
		if (post_video_num === 1) return '';
	}
	return `<div class='et_post_video'>${video}</div>`;
}
add_filter('embed_oembed_html', 'et_video_embed_html', (wp: WP, video: string) => (video_embed_html_on.has(wp) ? et_video_embed_html(wp, video) : video), 10, THEME, true);
// @ports wp-content/themes/Divi/functions.php et_do_video_embed_html 4.27.6
add_action('et_before_content', 'et_do_video_embed_html', (wp: WP) => { video_embed_html_on.add(wp); }, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_delete_post_gallery 4.27.6 (is_main_query(): the_content of the main query's
// post, in a template)
// Removes galleries on single gallery posts, since we display images from all galleries on top of the page.
add_filter('the_content', 'et_delete_post_gallery', async (wp: WP, content: string) => {
	let deleted = false;
	const q = wp.globals.wp_query;
	if ((q?.is_single || q?.is_archive) && (await has_post_format(wp, 'gallery', wp.globals.post ?? null))) {
		// Do not remove galleries when TB has taken over.
		if (await et_theme_builder_overrides_layout(wp, ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE)) return content;
		// $matches[2] holds an array of shortcodes names in the post
		for (const match of content.matchAll(new RegExp(get_shortcode_regex(wp), 'gs'))) {
			if (match[2] === 'gallery') {
				content = content.replaceAll(match[0], '');
				deleted = true;
				break;
			}
		}
		content = await apply_filters(wp, 'et_delete_post_gallery', content, deleted);
	}
	return content;
}, 10, THEME);
// Include GB galleries in `get_post_gallery` (et_gb_gallery_include_in_get_post_gallery, __return_true: see
// BlockEditorIntegration.ts).

// @ports wp-content/themes/Divi/functions.php et_divi_gallery_layout_enable 4.27.6
// Enable Divi gallery override if user activates it.
const et_divi_gallery_layout_enable = async (wp: WP, option: boolean) => ((await et_get_option(wp, 'divi_gallery_layout_enable')) === 'on' ? true : option);
add_filter('et_gallery_layout_enable', 'et_divi_gallery_layout_enable', et_divi_gallery_layout_enable, 10, THEME);
// @ports wp-content/themes/Divi/functions.php et_divi_gb_gallery_to_shortcode 4.27.6
// Enable GB gallery to shortcode conversion.
add_filter('et_gb_gallery_to_shortcode', 'et_divi_gb_gallery_to_shortcode', (wp: WP) => et_divi_gallery_layout_enable(wp, false), 10, THEME);

// Divi's body classes (functions.php, and the builder's at priority 9 and 10), in the order WordPress runs them.
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/frontend.php et_theme_builder_frontend_add_body_classes 4.27.6 (no Theme Builder templates yet)
add_filter('body_class', 'et_theme_builder_frontend_add_body_classes', (_wp, c: string[]) => c, 9, THEME);
// @ports wp-content/themes/Divi/functions.php et_customizer_color_scheme_class 4.27.6
add_filter('body_class', 'et_customizer_color_scheme_class', async (wp, c: string[]) => {
	const scheme = strval(await et_get_option(wp, 'color_schemes', 'none'));
	return scheme !== 'none' ? [...c, `et_color_scheme_${scheme}`] : c;
}, 10, THEME);
// @ports wp-content/themes/Divi/functions.php et_customizer_button_class 4.27.6
add_filter('body_class', 'et_customizer_button_class', async (wp, c: string[]) => {
	if ((await et_get_option(wp, 'all_buttons_icon_placement', 'right')) === 'left') c.push('et_button_left');
	if ((await et_get_option(wp, 'all_buttons_icon_hover', 'yes')) === 'no') c.push('et_button_icon_visible');
	if ((await et_get_option(wp, 'all_buttons_icon', 'yes')) === 'no') c.push('et_button_no_icon');
	if (strval(await et_get_option(wp, 'all_buttons_selected_icon', '5')) !== '5') c.push('et_button_custom_icon');
	return [...c, 'et_pb_button_helper_class'];
}, 10, THEME);
add_filter('body_class', 'et_layout_body_class', (wp, c: string[]) => et_layout_body_class(wp, c), 10, THEME);
add_filter('body_class', 'et_divi_sidebar_class', (wp, c: string[]) => et_divi_sidebar_class(wp, c), 10, THEME);
// @ports wp-content/themes/Divi/functions.php et_divi_customize_preview_class 4.27.6
add_filter('body_class', 'et_divi_customize_preview_class', async (wp, c: string[]) => {
	if (!is_customize_preview(wp)) return c;
	c.push('et_is_customize_preview');
	if (php_empty(await et_get_option(wp, 'show_search_icon', true))) c.push('et_hide_search_icon');
	return c;
}, 10, THEME);
// @ports wp-content/themes/Divi/functions.php et_divi_theme_body_class 4.27.6
add_filter('body_class', 'et_divi_theme_body_class', (_wp, c: string[]) => [...c, 'et_divi_theme'], 10, THEME);
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_add_body_class 4.27.6
add_filter('body_class', 'et_builder_add_body_class', (_wp, c: string[]) => [...c, 'et-db'], 10, THEME);
// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_body_classes 4.27.6
// The builder's preview page (et-pb-preview); a Divi Library item in the Visual Builder: its layout type and scope. (framework.php
// adds it as the builder's framework loads, after the theme's functions.php)
add_filter('body_class', 'et_builder_body_classes', async (wp: WP, classes: string[]) => {
	const { is_et_pb_preview } = await import('./includes/builder/core');
	if (is_et_pb_preview(wp)) classes.push('et-pb-preview');
	const post = wp.globals.post; // et_core_page_resource_get_the_ID()
	const { et_core_is_fb_enabled } = await import('./includes/builder/frontend-builder/init');
	if (post?.post_type === 'et_pb_layout' && (await et_core_is_fb_enabled(wp))) {
		const { get_the_terms } = await import('../../../wp-includes/taxonomy');
		const slug = async (taxonomy: string) => (await get_the_terms(wp, [post.ID], taxonomy)).get(post.ID)?.[0]?.slug ?? ''; // et_fb_get_layout_term_slug()
		classes.push(`et_pb_library_page-${await slug('layout_type')}`, `et_pb_library_page-${await slug('scope')}`);
	}
	return classes;
}, 10, THEME);

const is_page_template_blank = (wp: WP) => wp.globals.classic_template === 'page-template-blank.php';

// @ports wp-content/themes/Divi/functions.php et_layout_body_class 4.27.6 (no side nav, builder layouts or Theme Builder yet)
async function et_layout_body_class(wp: WP, classes: string[]): Promise<string[]> {
	const q = wp.globals.wp_query!;
	const post_id = q.is_singular ? q.queried_object_id : 0;
	const meta = async (key: string) => strval(post_id ? await get_post_meta(wp, post_id, key) : '');
	const blank = is_page_template_blank(wp);
	if (!classes.includes('et-tb-has-header') && !blank) {
		const vertical_nav = await et_get_option(wp, 'vertical_nav', false);
		if (strval(await et_get_option(wp, 'primary_nav_bg', '#ffffff')).slice(0, 4) === 'rgba' && php_empty(vertical_nav)) classes.push('et_transparent_nav');
		if ((await et_get_option(wp, 'nav_fullwidth', false)) === true) classes.push(vertical_nav === true ? 'et_fullwidth_nav_temp' : 'et_fullwidth_nav');
		if ((await et_get_option(wp, 'secondary_nav_fullwidth', false)) === true) classes.push('et_fullwidth_secondary_nav');
		const fixed_nav = await et_get_option(wp, 'divi_fixed_nav', 'on');
		if (vertical_nav === true) {
			classes.push('et_vertical_nav');
			if ((await et_get_option(wp, 'vertical_nav_orientation', 'left')) === 'right') classes.push('et_vertical_right');
		} else classes.push(fixed_nav === 'on' ? 'et_fixed_nav' : 'et_non_fixed_nav');
		if (vertical_nav === true && fixed_nav === 'on') classes.push('et_vertical_fixed');
		if ((await et_get_option(wp, 'hide_nav', false)) === true && (!q.is_singular || (await meta('_et_pb_post_hide_nav')) !== 'no')) classes.push('et_hide_nav');
		else classes.push('et_show_nav');
		if (q.is_singular && (await meta('_et_pb_show_title')) === 'on') classes.push('et_pb_show_title');
		for (const [option, cls] of [['hide_primary_logo', 'et_hide_primary_logo'], ['hide_fixed_logo', 'et_hide_fixed_logo'], ['hide_mobile_logo', 'et_hide_mobile_logo']]) {
			if ((await et_get_option(wp, option, false)) === true) classes.push(cls);
		}
		const items = await et_divi_get_top_nav_items(wp);
		const header_style = strval(await et_get_option(wp, 'header_style', 'left'));
		const not_slide = header_style !== 'slide' && header_style !== 'fullscreen';
		if (items.top_info_defined && not_slide) classes.push('et_secondary_nav_enabled');
		if (items.two_info_panels && not_slide) classes.push('et_secondary_nav_two_panels');
		if (items.secondary_nav && !(items.contact_info_defined || items.show_header_social_icons) && not_slide) classes.push('et_secondary_nav_only_menu');
		classes.push(esc_attr(`et_primary_nav_dropdown_animation_${strval(await et_get_option(wp, 'primary_nav_dropdown_animation', 'fade'))}`));
		classes.push(esc_attr(`et_secondary_nav_dropdown_animation_${strval(await et_get_option(wp, 'secondary_nav_dropdown_animation', 'fade'))}`));
		classes.push(esc_attr(`et_header_style_${header_style}`));
		if (!not_slide) {
			classes.push('et_header_style_left');
			if (header_style === 'fullscreen' && php_empty(await et_get_option(wp, 'slide_nav_show_top_bar', true))) classes.push('et_pb_no_top_bar_fullscreen');
		}
		if (strval(await et_get_option(wp, 'divi_logo', '')).slice(-4) === '.svg') classes.push('et_pb_svg_logo');
	}
	if (!classes.includes('et-tb-has-footer') && !blank) classes.push(esc_attr(`et_pb_footer_columns${strval(await et_get_option(wp, 'footer_columns', '4'))}`));
	if (classes.includes('home') && !classes.includes('page')) classes.push('home-posts');
	if ((await et_get_option(wp, 'boxed_layout', false)) === true) classes.push('et_boxed_layout');
	if ((await et_get_option(wp, 'cover_background', true)) !== false) classes.push('et_cover_background');
	if (php_empty(await et_get_option(wp, 'use_sidebar_width', false))) classes.push('et_pb_gutter');
	// The visitor's system, from the browser's user agent.
	const ua = (wp.req.headers.get('user-agent') ?? '').toLowerCase();
	if (ua.includes('mac')) classes.push('osx');
	else if (ua.includes('linux')) classes.push('linux');
	else if (ua.includes('windows')) classes.push('windows');
	const custom_gutter = await meta('_et_pb_gutter_width');
	classes.push(esc_attr(`et_pb_gutters${custom_gutter && custom_gutter !== '0' && q.is_singular ? custom_gutter : strval(await et_get_option(wp, 'gutter_width', '3'))}`));
	// (et_pb_is_pagebuilder_used( get_the_ID() ): a Divi Library item always uses the builder; no layout block previews)
	if (q.is_singular && post_id && (await et_pb_is_pagebuilder_used(wp, post_id))) classes.push('et_pb_pagebuilder_layout');
	if ((await et_get_option(wp, 'divi_smooth_scroll', false)) === 'on') classes.push('et_smooth_scroll');
	return classes;
}

// @ports wp-content/themes/Divi/functions.php et_layout_post_class 4.27.6
// A single post of another type than a page, built with the builder, outside the theme's own index.php and single.php (which
// add the class themselves): et_pb_post.
add_filter('post_class', 'et_layout_post_class', async (wp: WP, classes: string[]) => {
	const post = wp.globals.post;
	if (!post || post.post_type === 'page') return classes;
	const template = (wp.globals.classic_template ?? '').replace(/^.*\//, '');
	if (['index.php', 'single.php'].includes(template)) return classes;
	if (wp.globals.wp_query?.is_single && (await et_pb_is_pagebuilder_used(wp, post.ID))) classes.push('et_pb_post');
	return classes;
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_sidebar_class 4.27.6 (no WooCommerce, no RTL)
async function et_divi_sidebar_class(wp: WP, classes: string[]): Promise<string[]> {
	if (classes.includes('et-tb-has-body')) return classes;
	const q = wp.globals.wp_query!;
	const post_id = q.queried_object_id;
	let default_sidebar = strval(await et_get_option(wp, 'divi_sidebar'));
	const builder_active = strval(await get_post_meta(wp, post_id, '_et_pb_use_builder')) === 'on' || (await (await import('./includes/builder/frontend-builder/init')).et_core_is_fb_enabled(wp));
	if (!default_sidebar) default_sidebar = 'et_right_sidebar';
	let page_layout = '';
	if (!q.is_singular || (!(page_layout = strval(await get_post_meta(wp, post_id, '_et_pb_page_layout'))) && !builder_active)) page_layout = default_sidebar;
	else if (builder_active && (is_page_template_blank(wp) || !page_layout || q.is_page)) page_layout = 'et_no_sidebar';
	if (page_layout === 'et_no_sidebar' && q.is_singular) {
		const post_type = (q.queried_object as { post_type?: string } | null)?.post_type ?? '';
		classes.push(!['post', 'page', 'project', 'et_pb_layout'].includes(post_type) || builder_active ? 'et_no_sidebar' : 'et_full_width_page');
	} else classes.push(page_layout);
	if (q.is_singular && (q.queried_object as { post_type?: string } | null)?.post_type === 'project' && ['et_full_width_page', 'et_no_sidebar'].includes(page_layout)) classes.push('et_full_width_portfolio_page');
	return classes;
}

// @ports wp-content/themes/Divi/functions.php et_password_form 4.27.6 (a random id, as rand() gives)
add_filter('the_password_form', 'et_password_form', (wp: WP) => {
	const id = esc_attr(`pwbox-${Math.floor(Math.random() * 2147483647)}`);
	const form = `<div class="et_password_protected_form">\n\t\t\t<h1>Password Protected</h1>\n\t\t\t<p>To view this protected post, enter the password below:</p>\n\t\t\t<form action="${esc_url(`${wp.siteurl}/wp-login.php?action=postpass`)}" method="post">\n\t\t\t\t<p><label for="${id}">Password: </label><input name="post_password" id="${id}" type="password" size="20" maxlength="20" /></p>\n\t\t\t\t<p><button type="submit" name="et_divi_submit_button" class="et_submit_button et_pb_button">Submit</button></p>\n\t\t\t</form>\n\t\t</div>`;
	const output = `<div class="et_pb_section et_section_regular">\n\t\t\t<div class="et_pb_row">\n\t\t\t\t<div class="et_pb_column et_pb_column_4_4">\n\t\t\t\t\t${form}\n\t\t\t\t</div>\n\t\t\t</div>\n\t\t</div>`;
	return output.replace(/\t+/g, '');
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_add_mobile_navigation 4.27.6
add_action('et_header_top', 'et_add_mobile_navigation', async (wp: WP) => {
	const style = strval(await et_get_option(wp, 'header_style', 'left'));
	if (!is_customize_preview(wp) && (style === 'slide' || style === 'fullscreen')) return '';
	return `<div id="et_mobile_nav_menu">\n\t\t\t\t<div class="mobile_nav closed">\n\t\t\t\t\t<span class="select_page">Select Page</span>\n\t\t\t\t\t<span class="mobile_menu_bar mobile_menu_bar_toggle"></span>\n\t\t\t\t</div>\n\t\t\t</div>`;
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_add_viewport_meta 4.27.6
add_action('wp_head', 'et_add_viewport_meta', () => '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0" />', 10, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_force_edge_compatibility_mode 4.27.6
add_action('et_head_meta', 'et_force_edge_compatibility_mode', () => '<meta http-equiv="X-UA-Compatible" content="IE=edge">', 10, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_disable_emojis 4.27.6 (on init; on by default: WordPress's emoji script goes)
add_action('init', 'et_disable_emojis', async (wp: WP) => {
	if ((await et_get_option(wp, 'divi_disable_emojis', 'on')) !== 'on') return;
	remove_action(wp, 'wp_head', 'print_emoji_detection_script', 7);
	remove_action(wp, 'wp_print_styles', 'print_emoji_styles');
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php add_divi_customizer_admin_menu 4.27.6 (Divi's Theme Customizer in place of
// WordPress's Customize; the Role Editor's theme_customizer permission is not ported yet: allowed)
add_action('admin_bar_menu', 'add_divi_customizer_admin_menu', async (wp: WP, bar: WP_Admin_Bar) => {
	if (!(await current_user_can(wp, 'customize'))) return;
	const customize_url = `${wp.siteurl}/wp-admin/customize.php?url=${encodeURIComponent(wp.url.href)}`;
	bar.add_menu({ parent: 'appearance', id: 'customize-divi-theme', title: esc_html('Theme Customizer'), href: `${customize_url}&#038;et_customizer_option_set=theme`, meta: { class: 'hide-if-no-customize' } });
	bar.remove_menu('customize');
}, 999, THEME);

// @ports wp-content/themes/Divi/functions.php et_add_wp_version 4.27.6 (admin_body_class: WordPress is after 3.8)
add_filter('admin_body_class', 'et_add_wp_version', (_wp: WP, classes: string) => `${classes} et-wp-after-3_8`.replace(/^\s+/, ''), 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_add_divi_menu 4.27.6 (Theme Options is ePanel's page, whose hooks
// epanel/core_functions.ts adds for that page, with the no-JavaScript save and reset; the Role Editor's is et_pb_display_role_editor
// in includes/builder/functions.ts; the Theme Builder's, et_theme_builder_admin_page in its admin.ts; the other pages come with
// Divi's admin screens)
add_action('admin_menu', 'et_add_divi_menu', async (wp: WP) => {
	await add_menu_page(wp, brand_theme(wp, 'Divi'), brand_theme(wp, 'Divi'), 'edit_theme_options', 'et_divi_options', et_divi_options_page);
	if (await et_pb_is_allowed(wp, 'edit_theme_options')) await add_submenu_page(wp, 'et_divi_options', 'Theme Options', 'Theme Options', 'edit_theme_options', 'et_divi_options');
	await et_theme_builder_add_admin_page(wp, 'et_divi_options');
	if (await et_pb_is_allowed(wp, 'theme_customizer')) await add_submenu_page(wp, 'et_divi_options', 'Theme Customizer', 'Theme Customizer', 'edit_theme_options', 'customize.php?et_customizer_option_set=theme');
	await add_submenu_page(wp, 'et_divi_options', 'Role Editor', 'Role Editor', 'manage_options', 'et_divi_role_editor', et_divi_role_editor_page);
	if (await et_pb_is_allowed(wp, 'divi_library') && await current_user_can(wp, 'export')) await add_submenu_page(wp, 'et_divi_options', brand_theme(wp, 'Divi Library'), brand_theme(wp, 'Divi Library'), 'edit_theme_options', 'edit.php?post_type=et_pb_layout');
	await add_admin_submenu_item(wp);
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_post_admin_scripts_styles 4.27.6
add_action('admin_enqueue_scripts', 'et_divi_post_admin_scripts_styles', (wp: WP, hook: string, typenow = '') => {
	if (hook !== 'post-new.php' && hook !== 'post.php') return;
	if (typenow !== 'post') return;
	wp_enqueue_style(wp, 'wp-color-picker');
	wp_enqueue_script(wp, 'wp-color-picker');
	wp_register_script(wp, 'et-admin-post-script', `${template_directory_uri(wp)}/js/admin_post_settings.js`, ['jquery'], et_get_theme_version());
	wp_enqueue_script(wp, 'et-admin-post-script');
}, 10, THEME);

// ---- The editor's Divi Page Settings box ----

// @ports wp-content/themes/Divi/functions.php et_add_post_meta_box 4.27.6 (posts, pages and projects: Divi's default post
// types, public, builder enabled)
add_action('add_meta_boxes', 'et_add_post_meta_box', async (wp: WP, post_type: string) => {
	if (!(await et_pb_is_allowed(wp, 'page_options')) || !['post', 'page', 'project'].includes(post_type)) return;
	const { add_meta_box } = await import('../../../wp-admin/includes/template'); // (loaded here: this file loads early)
	add_meta_box(wp, 'et_settings_meta_box', esc_html(brand_theme(wp, 'Divi Page Settings')), et_single_settings_meta_box, post_type, 'side', 'high');
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_post_settings_save_details 4.27.6 (save_post from post.php's form: the Page
// Settings box's fields, each written, or deleted when the form did not send it; not during an autosave)
add_action('save_post', 'et_divi_post_settings_save_details', async (wp: WP, post_id: number, post: { post_type: string } | null) => {
	if (wp.url.pathname !== '/wp-admin/post.php' || !post) return;
	const data = wp.globals.post_data ?? {};
	const { can_post } = await import('../../../wp-includes/capabilities'); // (loaded here: this file loads early)
	const { get_post, update_post_meta, delete_post_meta } = await import('../../../wp-includes/post');
	const { wp_verify_nonce } = await import('../../../wp-includes/pluggable');
	const full = await get_post(wp, post_id);
	if (!full || !(await can_post(wp, full, 'edit'))) return;
	if (typeof data.et_settings_nonce !== 'string' || !wp_verify_nonce(wp, data.et_settings_nonce, 'functions.php')) return;
	const field = async (name: string, key: string, value: (v: string) => string | true = v => sanitize_text_field(v)) => {
		if (data[name] !== undefined && data[name] !== null) await update_post_meta(wp, post_id, key, value(String(data[name])));
		else await delete_post_meta(wp, post_id, key);
	};
	await field('et_post_use_bg_color', '_et_post_use_bg_color', () => true);
	await field('et_post_bg_color', '_et_post_bg_color');
	await field('et_post_bg_layout', '_et_post_bg_layout');
	await field('et_single_title', '_et_pb_show_title');
	await field('et_pb_post_hide_nav', '_et_pb_post_hide_nav');
	await field('et_project_nav', '_et_pb_project_nav');
	await field('et_pb_page_layout', '_et_pb_page_layout');
	await field('et_pb_side_nav', '_et_pb_side_nav');
	await field('et_pb_product_page_layout', '_et_pb_product_page_layout');
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_single_settings_meta_box 4.27.6 (no WooCommerce; Theme Builder templates throw)
export async function et_single_settings_meta_box(wp: WP, object: unknown): Promise<string> {
	const post = object as { ID: number; post_type: string };
	const id = post.ID;
	const meta = async (key: string) => strval(await get_post_meta(wp, id, key));
	const { wp_nonce_field } = await import('../../../wp-includes/functions');
	let page_layout = await meta('_et_pb_page_layout');
	const side_nav = await meta('_et_pb_side_nav');
	const project_nav = await meta('_et_pb_project_nav');
	let post_hide_nav = await meta('_et_pb_post_hide_nav');
	post_hide_nav = post_hide_nav && post_hide_nav === 'off' ? 'default' : post_hide_nav;
	const show_title = await meta('_et_pb_show_title');
	const is_builder_active = (await meta('_et_pb_use_builder')) === 'on';
	const page_layouts: [string, string][] = [['et_right_sidebar', 'Right Sidebar'], ['et_left_sidebar', 'Left Sidebar'], ['et_no_sidebar', 'No Sidebar'], ['et_full_width_page', 'Fullwidth']];
	if (page_layout === 'et_full_width_page' && !is_builder_active) page_layout = 'et_no_sidebar';
	const bg_color = await meta('_et_post_bg_color');
	const post_bg_color = bg_color !== '' ? bg_color : '#ffffff';
	const post_use_bg_color = !php_empty(await get_post_meta(wp, id, '_et_post_use_bg_color'));
	const bg_layout = await meta('_et_post_bg_layout');
	const post_bg_layout = bg_layout !== '' ? bg_layout : 'light';
	// et_theme_builder_get_template_layouts(): no templates, no layouts
	const tb = await wp.db.prepare("SELECT COUNT(*) AS n FROM wp_posts WHERE post_type = 'et_template'").first<{ n: number }>();
	if (tb?.n) throw new Error("Divi's Page Settings box with Theme Builder templates is not ported yet.");
	const selected = (a: string, b: string) => (a === b ? " selected='selected'" : ''); // selected( $a, $b, false )
	const T = (n: number) => '\t'.repeat(n);
	const label = (for_id: string, text: string, colon = true, block = true) => `<label for="${for_id}" style="${block ? 'display: block; ' : ''}font-weight: bold; margin-bottom: 5px;">${esc_html(text)}${colon ? ': ' : ''}</label>`;
	const options = (value: string, list: [string, string][]) => list.map(([v, l]) => `${T(4)}<option value="${v}" ${selected(v, value)}>${esc_html(l)}</option>\n`).join('');
	let out = `${wp_nonce_field(wp, 'functions.php', 'et_settings_nonce')}\n${T(1)}<div class="et_pb_page_settings_container">\n`
		+ `${T(2)}<p class="et_pb_page_settings et_pb_page_layout_settings">\n${T(3)}${label('et_pb_page_layout', 'Page Layout')}\n\n${T(3)}<select id="et_pb_page_layout" name="et_pb_page_layout">\n${T(3)}`
		+ page_layouts.map(([v, l]) => `<option value="${esc_attr(v)}"${selected(v, page_layout)}${v === 'et_full_width_page' && !is_builder_active ? ' style="display: none;"' : ''}>${esc_html(l)}</option>`).join('')
		+ `${T(3)}</select>\n${T(2)}</p>\n`
		+ `${T(2)}<p class="et_pb_page_settings et_pb_side_nav_settings" style="display: none;">\n${T(3)}${label('et_pb_side_nav', 'Dot Navigation')}\n\n${T(3)}<select id="et_pb_side_nav" name="et_pb_side_nav">\n${options(side_nav, [['off', 'Off'], ['on', 'On']])}${T(3)}</select>\n${T(2)}</p>\n`
		+ `${T(2)}<p class="et_pb_page_settings et_pb_nav_settings">\n${T(3)}${label('et_pb_post_hide_nav', 'Hide Nav Before Scroll')}\n\n${T(3)}<select id="et_pb_post_hide_nav" name="et_pb_post_hide_nav">\n${options(post_hide_nav, [['default', 'Default'], ['no', 'Off'], ['on', 'On']])}${T(3)}</select>\n${T(2)}</p>\n\n${T(1)}`;
	if (post.post_type === 'post') {
		out += `${T(2)}<p class="et_pb_page_settings et_pb_single_title" style="display: none;">\n${T(3)}${label('et_single_title', 'Post Title')}\n\n${T(3)}<select id="et_single_title" name="et_single_title">\n${options(show_title, [['on', 'Show'], ['off', 'Hide']])}${T(3)}</select>\n${T(2)}</p>\n\n`
			+ `${T(2)}<p class="et_divi_quote_settings et_divi_audio_settings et_divi_link_settings et_divi_format_setting et_pb_page_settings">\n${T(3)}${label('et_post_use_bg_color', 'Use Background Color', false)}\n${T(3)}<input name="et_post_use_bg_color" type="checkbox" id="et_post_use_bg_color" ${post_use_bg_color ? " checked='checked'" : ''} />\n${T(2)}</p>\n\n`
			+ `${T(2)}<p class="et_post_bg_color_setting et_divi_format_setting et_pb_page_settings">\n${T(3)}<input id="et_post_bg_color" name="et_post_bg_color" class="color-picker-hex" type="text" maxlength="7" placeholder="${esc_attr('Hex Value')}" value="${esc_attr(post_bg_color)}" data-default-color="#ffffff" />\n${T(2)}</p>\n\n`
			+ `${T(2)}<p class="et_divi_quote_settings et_divi_audio_settings et_divi_link_settings et_divi_format_setting">\n${T(3)}${label('et_post_bg_layout', 'Text Color', true, false)}\n${T(3)}<select id="et_post_bg_layout" name="et_post_bg_layout">\n${T(2)}`
			+ [['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${esc_attr(v)}"${selected(v, post_bg_layout)}>${esc_html(l)}</option>`).join('')
			+ `${T(3)}</select>\n${T(2)}</p>\n${T(1)}`;
	}
	if (post.post_type === 'project') {
		out += `${T(2)}<p class="et_pb_page_settings et_pb_project_nav" style="display: none;">\n${T(3)}${label('et_project_nav', 'Project Navigation')}\n\n${T(3)}<select id="et_project_nav" name="et_project_nav">\n${options(project_nav, [['off', 'Hide'], ['on', 'Show']])}${T(3)}</select>\n${T(2)}</p>\n${T(1)}`;
		throw new Error("Divi's Page Settings box for a project is not checked yet.");
	}
	return `${out}\n${T(1)}${T(1)}</div>\n    `;
}

// ---- The Customizer's preview ----

// @ports wp-content/themes/Divi/functions.php et_divi_customize_preview_js 4.27.6
add_action('customize_preview_init', 'et_divi_customize_preview_js', async (wp: WP) => {
	const custom_user_fonts = await et_builder_get_custom_fonts(wp);
	const websafe_fonts = et_builder_get_websafe_fonts();
	let google_fonts = websafe_fonts;
	if (await et_core_use_google_fonts(wp)) google_fonts = ksort({ ...websafe_fonts, ...(await et_builder_get_google_fonts(wp)) });
	wp_register_script(wp, 'divi-customizer', `${template_directory_uri(wp)}/js/theme-customizer.js`, ['customize-preview'], et_get_theme_version(), true);
	wp_enqueue_script(wp, 'divi-customizer');
	wp_localize_script(wp, 'divi-customizer', 'et_main_customizer_data', {
		original_footer_credits: et_get_original_footer_credits(wp), google_fonts: { Default: [], ...google_fonts }, custom_fonts: custom_user_fonts,
		supported_options: et_builder_get_font_weight_list(),
	});
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_customize_preview_js_context 4.27.6 (et_theme_builder_get_template_layouts:
// no Theme Builder templates yet, 10h)
add_action('wp_enqueue_scripts', 'et_divi_customize_preview_js_context', (wp: WP) => {
	if (!is_customize_preview(wp)) return; // divi-customizer is only registered in the preview
	wp_localize_script(wp, 'divi-customizer', 'et_theme_builder_customizer_data', { hasHeaderLayout: false, hasFooterLayout: false });
}, 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_divi_customizer_styles 4.27.6
add_action('wp_enqueue_scripts', 'et_divi_customizer_styles', (wp: WP) => {
	if (!is_customize_preview(wp)) return;
	wp_register_style(wp, 'divi-customizer-styles', `${template_directory_uri(wp)}/css/theme-customizer-styles.css`, [], et_get_theme_version());
	wp_enqueue_style(wp, 'divi-customizer-styles');
}, 10, THEME);
// Divi's core's et_code_snippets_vb_enqueue_scripts comes next (core/functions.ts).
et_code_snippets_vb_hooks();

// @ports wp-content/themes/Divi/functions.php et_customizer_preview_footer_action 4.27.6
add_action('wp_footer', 'et_customizer_preview_footer_action', (wp: WP) => (is_customize_preview(wp) ? do_action(wp, 'et_customizer_footer_preview') : ''), 10, THEME);

// @ports wp-content/themes/Divi/functions.php et_load_social_icons 4.27.6 (ET_BUILDER_CSS_PREFIX: .et-db #et-boc .et-l)
add_action('et_customizer_footer_preview', 'et_load_social_icons', async (wp: WP) => {
	const post_id = wp.globals.wp_query?.is_singular ? wp.globals.post?.ID ?? 0 : 0;
	const is_custom_post_type = await et_builder_post_is_of_custom_post_type(wp, post_id);
	return `<div class="et_customizer_social_icons" style="display:none;">${await get_template_part(wp, 'includes/social_icons', 'header')}</div>`
		+ `\t<script type="text/javascript">\n\t\t(function($) {\n\t\t\tvar isCustomPostType = ${JSON.stringify(is_custom_post_type)};\n\n\t\t\t$(function() {\n`
		+ `\t\t\t\t$(document).trigger('et-customizer-preview-load', {\n\t\t\t\t\tisCustomPostType: isCustomPostType,\n\t\t\t\t\tselectorWrapper: ".et-db #et-boc .et-l"\t\t\t\t});\n`
		+ `\t\t\t});\n\t\t}(jQuery));\n\t</script>\n\t`;
}, 10, THEME);

// What et_setup_theme and onboarding_scripts (after_setup_theme), the builder (et_setup_builder, init at the lowest priority:
// its functions.php, then the Theme Builder's admin.php) and et_add_divi_support_center (init) add, in that order.
et_divi_version_rollback_enable();
onboarding_scripts();
et_dynamic_assets_hooks(); // (the builder's framework.php: feature/dynamic-assets/class-dynamic-assets.php)
et_builder_get_modules_js_data_hook(); // (framework.php, after it)
et_gb_block_editor_integration_hooks(); // (the builder's framework.php: feature/BlockEditorIntegration.php, its init_hooks at init)
// (the Theme Builder's admin.php adds its callbacks before the builder's functions.php callbacks run: the reference's order)
et_theme_builder_admin_hooks();
et_builder_tbitem_library_register(); // (TBItemLibrary.php, as theme-builder.php loads)
et_theme_builder_register_entities();
et_theme_builder_frontend_hooks();
et_pb_admin_hooks();
et_bfb_frame_hooks();
et_pb_preview_hooks(); // (the builder's functions.php: et_pb_register_preview_page)
et_add_divi_support_center();
et_common_wp_head_hooks();
// @ports wp-content/themes/Divi/functions.php et_divi_disable_theme_builder_header_footer_on_blank_template 4.27.6
add_filter('et_theme_builder_template_layouts', 'et_divi_disable_theme_builder_header_footer_on_blank_template', (wp: WP, layouts: TemplateLayouts | null) => {
	if (wp.globals.classic_template !== 'page-template-blank.php' || !layouts) return layouts; // is_page_template( 'page-template-blank.php' )
	const off = { id: 0, enabled: false, override: false };
	return { ...layouts, et_header_layout: off, et_footer_layout: off };
}, 10, THEME);
// includes/theme-builder.php (required after et-pagebuilder.php)
et_divi_theme_builder_hooks();
// The Visual Builder's hooks (et_builder_load_frontend_builder on the `wp` action in PHP: after every callback the theme added
// before it). Imported, not statically: its modules would load earlier and move other callbacks (a theme's callbacks run
// in the order they were added; these go last). Each one checks ET_FB_ENABLED for the request.
void import('./includes/builder/frontend-builder/init').then(m => m.et_builder_load_frontend_builder());

// @ports wp-content/themes/Divi/functions.php et_divi_oembed_dataparse_remove_yt_frameborder 4.27.6
// Removes the deprecated frameborder attribute from a YouTube oEmbed iframe (str_replace() on false gives '').
function et_divi_oembed_dataparse_remove_yt_frameborder(_wp: WP, html: string | false, _data: unknown, url: string): string | false {
	// Array of possible matches for known YouTube domain names.
	const matches = ['youtube.com', 'youtu.be', 'youtube-nocookie.com', '.youtube.'];
	for (const match of matches) {
		// If we find a matching domain, strip out any frameborder attr before returning.
		if (url.includes(match)) return String(html === false ? '' : html).replaceAll('frameborder="0"', '');
	}
	// If there's no URL match, return the HTML string without modification.
	return html;
}
add_filter('oembed_dataparse', 'et_divi_oembed_dataparse_remove_yt_frameborder', et_divi_oembed_dataparse_remove_yt_frameborder, 10, THEME);
