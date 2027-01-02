// ← wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php: whether a page loads Divi's CSS
// and scripts on demand (by what the page uses) and where those files are.
import type { WP } from '../../../../../../../wp-settings';
import { is_customize_preview } from '../../../../../../../wp-includes/customize-preview';
import { et_get_option } from '../../../../epanel/custom_functions';

const query_of = (wp: WP) => wp.globals.wp_query!;

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_is_dynamic_front_end_request 4.27.6
// (a public page: not a feed (no trackbacks here), the Customizer's preview, a post preview, the Visual Builder or paged blog
// posts in full)
export async function et_is_dynamic_front_end_request(wp: WP): Promise<boolean> {
	// (a REST request: REST_REQUEST; the one that prints the site's head here is the Legacy Widget block's preview)
	if (wp.globals.rest_page) return false;
	const q = query_of(wp);
	if (q.is_feed || is_customize_preview(wp) || q.is_preview) return false;
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	if (await (await import('../../frontend-builder/init')).et_fb_is_enabled(wp)) return false;
	return !(q.is_paged && (await et_get_option(wp, 'divi_blog_style', 'off')) === 'on');
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_preview_page_disable_dynamic_assets 4.27.6 (its filters on `wp`
// for the builder's preview page: et_disable_js_on_demand true, et_use_dynamic_css and et_should_generate_dynamic_assets false,
// Critical CSS off (et_builder_critical_css_enabled), no feature cache, all the modules' data loaded; here each function asks)
// ($wp_query->get( 'et_pb_preview' ): the URL's query var, with a preview nonce: is_et_pb_preview())
export const et_pb_preview_page_disables_dynamic_assets = (wp: WP) =>
	wp.url.searchParams.get('et_pb_preview') === 'true' && wp.url.searchParams.has('et_pb_preview_nonce');

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_should_generate_dynamic_assets 4.27.6
// (et-cache is always writable here)
export const et_should_generate_dynamic_assets = async (wp: WP) => !et_pb_preview_page_disables_dynamic_assets(wp) && await et_is_dynamic_front_end_request(wp);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_use_dynamic_css 4.27.6
export async function et_use_dynamic_css(wp: WP): Promise<boolean> {
	if (et_pb_preview_page_disables_dynamic_assets(wp)) return false;
	return (await et_get_option(wp, 'divi_dynamic_css', 'on')) === 'on' && await et_should_generate_dynamic_assets(wp);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_disable_js_on_demand 4.27.6
export async function et_disable_js_on_demand(wp: WP): Promise<boolean> {
	if (et_pb_preview_page_disables_dynamic_assets(wp)) return true;
	return (await et_get_option(wp, 'divi_dynamic_js_libraries', 'on')) !== 'on' || !(await et_is_dynamic_front_end_request(wp));
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_is_media_embedded_in_content 4.27.6
export const et_is_media_embedded_in_content = (content: string) => !!content && /https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/|vimeo\.com\/)([^\s]+)/i.test(content);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-assets/dynamic-assets.php et_get_dynamic_assets_path 4.27.6
// (the URL: the files are read through it here too)
export const et_get_dynamic_assets_path = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/includes/builder/feature/dynamic-assets/assets`;
