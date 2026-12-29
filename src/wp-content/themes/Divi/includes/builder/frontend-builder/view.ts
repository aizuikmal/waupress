// ← wp-content/themes/Divi/includes/builder/frontend-builder/view.php: what the Visual Builder changes on the page it opens
// on: the app's mount point in place of the content, the body class, the preboot script in the head, and the app's assets
// in the footer (assets.ts). Added by et_builder_load_frontend_builder() (init.ts); each callback checks ET_FB_ENABLED.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_action, add_filter } from '../../../../../../wp-includes/plugin';
import { force_balance_tags } from '../../../../../../wp-includes/formatting';
import { add_sidebar_buffer } from '../../../../../../wp-includes/widgets';
import { BUILDER_FRAMEWORK } from '../../../theme';
import { et_builder_load_on_ajax, et_pb_is_pagebuilder_used } from '../core';
import { et_fb_enqueue_assets } from './assets';
import { ET_FB_ENABLED, et_builder_bfb_enabled, et_builder_tb_enabled, not_ported_builder_types } from './init';
import { et_theme_builder_is_layout_post_type } from './theme-builder/theme-builder';

// et_fb_app_boot()'s static $instances.
const instances = new WeakMap<WP, number>();

export function register_view_hooks() {
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_fb_app_boot 4.27.6 (not ?is_new_page; the main
	// query's content; no et_fb_app_preloader_class filters but the backend builder's; on the_content and et_builder_render_layout)
	const et_fb_app_boot = async (wp: WP, content: string) => {
		if (!(await ET_FB_ENABLED(wp))) return content;
		if (wp.url.searchParams.get('is_new_page') === '1') throw new Error("BINA's Visual Builder on a new page (?is_new_page) is not ported yet.");
		// Prevent boot if we are rendering a TB layout and not the real WP Query post (ET_Post_Stack::get_main_post(): the
		// queried post, while a layout stands in as the global post).
		const { is_theme_builder_layout } = await import('../class-et-builder-element');
		const main_query_post_type = wp.globals.wp_query?.is_singular ? (wp.globals.wp_query.posts?.[0]?.post_type ?? '') : '';
		if (is_theme_builder_layout(wp) && !et_theme_builder_is_layout_post_type(main_query_post_type) && wp.globals.wp_query?.is_singular) return content;
		const post = wp.globals.post;
		if (!post || !(await et_pb_is_pagebuilder_used(wp, post.ID))) return content;
		// et_bfb_app_preloader_class: no class in the backend builder's frame.
		const preloader = (await et_builder_bfb_enabled(wp)) ? '' : 'et-fb-page-preloading';
		const klass = preloader !== '' ? ` class="${esc_attr(preloader)}"` : '';
		// is_main_query(): the main loop's content (Divi's modules that loop their own posts do not run the_content here).
		const n = (instances.get(wp) ?? 0) + 1;
		instances.set(wp, n);
		if (n > 1) throw new Error("BINA's Visual Builder with more than one app on the page (et_fb_fallback_content) is not ported yet.");
		return `<div id="et-fb-app"${klass}></div>`;
	};
	add_filter('the_content', 'et_fb_app_boot', et_fb_app_boot, 1, BUILDER_FRAMEWORK);
	add_filter('et_builder_render_layout', 'et_fb_app_boot', et_fb_app_boot, 1, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_fb_dynamic_sidebar_ob_start 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_fb_dynamic_sidebar_after_ob_get_clean 4.27.6
	// Each widget's output (from its dynamic_sidebar action to the next one, the last until dynamic_sidebar_after) with its tags
	// balanced, where view.php is loaded: the Visual Builder, and the builder's ajax requests (ET_BUILDER_LOAD_ON_AJAX).
	add_sidebar_buffer(async (wp, html) => (await ET_FB_ENABLED(wp) || await et_builder_load_on_ajax(wp) ? force_balance_tags(html) : html));

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_fb_add_body_class 4.27.6 (no RTL; not a Cloud item)
	add_filter('body_class', 'et_fb_add_body_class', async (wp: WP, classes: string[]) => {
		if (!(await ET_FB_ENABLED(wp))) return classes;
		await not_ported_builder_types(wp);
		if (wp.url.searchParams.has('cloudItem')) throw new Error("BINA's Divi Cloud item editor is not ported yet.");
		return [...classes, 'et-fb', ...((await et_builder_bfb_enabled(wp)) ? ['et-bfb'] : []), ...(await et_builder_tb_enabled(wp) ? ['et-tb'] : [])];
	}, 10, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_builder_inject_preboot_script 4.27.6 (no ET_DEBUG,
	// no extension being debugged; build/preboot.js as the theme ships it)
	add_action('wp_head', 'et_builder_inject_preboot_script', async (wp: WP) => {
		if (!(await ET_FB_ENABLED(wp))) return '';
		await not_ported_builder_types(wp);
		const res = await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/Divi/includes/builder/frontend-builder/build/preboot.js`));
		if (!res.ok) throw new Error("Divi's frontend-builder/build/preboot.js is missing (npm run upstream theme vendor/Divi.zip).");
		const preboot = JSON.stringify({ debug: false, is_BFB: await et_builder_bfb_enabled(wp), is_TB: await et_builder_tb_enabled(wp) });
		return `
		<script id='et-builder-preboot'>
			var et_fb_preboot = ${preboot};

			// Disable Google Tag Manager
			window.dataLayer = [{'gtm.blacklist': ['google', 'nonGoogleScripts', 'customScripts', 'customPixels', 'nonGooglePixels']}];

			${await res.text()}
		</script>
	`;
	}, 0, BUILDER_FRAMEWORK);

	// @ports wp-content/themes/Divi/includes/builder/frontend-builder/view.php et_fb_wp_footer 4.27.6 (the audio shortcode filters
	// it removes are not added here)
	add_action('wp_footer', 'et_fb_wp_footer', async (wp: WP) => {
		if (!(await ET_FB_ENABLED(wp))) return '';
		await et_fb_enqueue_assets(wp);
		return '';
	}, 10, BUILDER_FRAMEWORK);

	// view.php's other callbacks change nothing on the pages ported so far: et_fb_wp_nav_menu (et_core_fix_unclosed_html_tags: the
	// menus printed here have no unclosed tags), et_fb_dynamic_sidebar_ob_start / _after_ob_get_clean (force_balance_tags on
	// balanced widget output). et_builder_maybe_include_bfb_template: bfb-template.ts.
}
