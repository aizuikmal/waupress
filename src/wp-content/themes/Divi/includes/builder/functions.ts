// ← wp-content/themes/Divi/includes/builder/functions.php: the builder's front-end helpers.
import type { WP } from '../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { admin_url } from '../../../../../wp-settings';
import { add_action, apply_filters } from '../../../../../wp-includes/plugin';
import { esc_html } from '../../../../../html';
import type { WP_Admin_Bar } from '../../../../../wp-includes/admin-bar';
import { can_post } from '../../../../../wp-includes/capabilities';
import { esc_url } from '../../../../../wp-includes/formatting';
import { get_permalink } from '../../../../../wp-includes/link-template';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { et_pb_is_pagebuilder_used } from './core';
import { ET_CORE_VERSION, et_core_use_google_fonts } from '../../core/functions';
import { THEME } from '../../theme';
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
}
