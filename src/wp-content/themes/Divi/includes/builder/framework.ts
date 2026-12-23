// ← wp-content/themes/Divi/includes/builder/framework.php: the data the builder's front-end script reads, localized on
// Divi's combined script (wp_enqueue_scripts 11).
import type { WP } from '../../../../../wp-settings';
import { wp_localize_script, wp_register_script } from '../../../../../wp-includes/class-wp-scripts';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, add_filter, apply_filters } from '../../../../../wp-includes/plugin';
import { et_pb_is_pagebuilder_used } from './core';
import { get_post_meta } from '../../../../../wp-includes/post';
import { get_option } from '../../../../../wp-includes/option';
import { add_query_arg } from '../../../../../wp-includes/functions';
import { et_get_option } from '../../epanel/custom_functions';
import { THEME } from '../../theme';
// What framework.php loads, in its order (their callbacks run after functions.php's at the same priority).
import './core';
import './functions';
import './feature/dynamic-assets/class-dynamic-assets';
import './feature/JQueryBody';
import './module/field/BoxShadow';
import './feature/BlockEditorIntegration';
import './feature/Library';
import '../../core/components/Portability';
import '../../core/components/PageResource'; // core's components (loaded by Divi's core in PHP)

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_is_critical_enabled 4.27.6
export const et_builder_is_critical_enabled = async (wp: WP) => apply_filters(wp, 'et_pb_critical_css_enabled', (await et_get_option(wp, 'divi_critical_css', 'on')) === 'on');

export const COMBINED_SCRIPT_HANDLE = 'divi-custom-script'; // et_get_combined_script_handle()
const ET_BUILDER_CSS_CONTAINER_PREFIX = '#et-boc';
const ET_BUILDER_CSS_LAYOUT_PREFIX = `${ET_BUILDER_CSS_CONTAINER_PREFIX} .et-l`;
const builder_uri = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/includes/builder`;

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_global_functions_script 4.27.6 (the public
// site: builder type "fe", scrolled in the app)
add_action('wp_enqueue_scripts', 'et_builder_load_global_functions_script', (wp: WP) => {
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_builder_utils_params', {
		condition: { diviTheme: true, extraTheme: false },
		scrollLocations: ['app', 'top'],
		builderScrollLocations: { desktop: 'app', tablet: 'app', phone: 'app' }, // et_builder_get_onload_scroll_locations()
		onloadScrollLocation: 'app',                                              // et_builder_get_onload_scroll_location()
		builderType: 'fe',                                                        // et_builder_get_current_builder_type()
	});
}, 11, THEME);

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_modules_styles 4.27.6 (no A/B tests, no
// custom post types, not the builder)
// @ports wp-content/themes/Divi/includes/builder/framework.php et_pb_get_google_api_key 4.27.6
add_action('wp_enqueue_scripts', 'et_builder_load_modules_styles', async (wp: WP) => {
	const page_id: number | false = await apply_filters(wp, 'et_is_ab_testing_active_post_id', wp.globals.post?.ID ?? false); // get_the_ID(): false without a post
	const version = '4.27.6';
	wp_register_script(wp, 'salvattore', `${builder_uri(wp)}/feature/dynamic-assets/assets/js/salvattore.js`, [], version, true);
	// The Google Maps API script (et_pb_get_google_api_key(): the site's key, none by default); add_query_arg() leaves an empty
	// key's "=" out.
	const google_api_option = await get_option(wp, 'et_google_api_settings', false) as Record<string, unknown> | false;
	const google_api_key = google_api_option && typeof google_api_option === 'object' ? String(google_api_option.api_key ?? '') : '';
	const google_maps_api_url = add_query_arg({ v: 3, key: google_api_key }, `${wp.url.protocol === 'https:' ? 'https' : 'http'}://maps.googleapis.com/maps/api/js`).replace(/=(&|$)/g, '$1');
	wp_register_script(wp, 'google-maps-api', google_maps_api_url, [], version, true);
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_frontend_scripts', { builderCssContainerPrefix: ET_BUILDER_CSS_CONTAINER_PREFIX, builderCssLayoutPrefix: ET_BUILDER_CSS_LAYOUT_PREFIX });
	const meta = async (key: string) => (page_id ? (await get_post_meta(wp, page_id, key)) ?? '' : false); // get_post_meta( false ): false
	const bounce = await meta('_et_pb_ab_bounce_rate_limit');
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_pb_custom', {
		ajaxurl: `${wp.siteurl}/wp-admin/admin-ajax.php`,
		images_uri: `${wp.siteurl}/wp-content/themes/Divi/images`,
		builder_images_uri: `${builder_uri(wp)}/images`,
		et_frontend_nonce: wp_create_nonce(wp, 'et_frontend_nonce'),
		subscription_failed: 'Please, check the fields below to make sure you entered the correct information.',
		et_ab_log_nonce: wp_create_nonce(wp, 'et_ab_testing_log_nonce'),
		fill_message: 'Please, fill in the following fields:',
		contact_error_message: 'Please, fix the following errors:',
		invalid: 'Invalid email',
		captcha: 'Captcha',
		prev: 'Prev',
		previous: 'Previous',
		next: 'Next',
		wrong_captcha: 'You entered the wrong number in captcha.',
		wrong_checkbox: 'Checkbox',
		ignore_waypoints: 'no', // et_is_ignore_waypoints()
		is_divi_theme_used: true,
		widget_search_selector: await apply_filters(wp, 'et_pb_widget_search_selector', '.widget_search'),
		ab_tests: [],
		is_ab_testing_active: false,
		page_id,
		unique_test_id: await meta('_et_pb_ab_testing_id'),
		ab_bounce_rate: bounce !== '' ? bounce : 5,
		is_cache_plugin_active: 'no', // et_pb_detect_cache_plugins()
		is_shortcode_tracking: await meta('_et_pb_enable_shortcode_tracking'),
		tinymce_uri: `${builder_uri(wp)}/frontend-builder/assets/vendors`,
		accent_color: await apply_filters(wp, 'et_builder_accent_color', await et_get_option(wp, 'accent_color', '#7EBEC5')),
		waypoints_options: await apply_filters(wp, 'et_builder_waypoints_options', []),
	});
}, 11, THEME);

// @ports wp-content/themes/Divi/includes/builder/framework.php et_pb_content_main_query 4.27.6
// On a builder post's main query Divi marks the comments printed outside the builder (comment_class) and, when a
// Comments module is in the content, hides the post's own: neither is ported yet. A builder page prints no comments,
// and lists of posts print none either.
add_filter('the_content', 'et_pb_content_main_query', async (wp: WP, content: string) => {
	const q = wp.globals.wp_query;
	const post = wp.globals.post;
	if (q?.is_singular && !q.is_page && post && wp.globals.in_the_loop && await et_pb_is_pagebuilder_used(wp, post.ID)) {
		throw new Error("BINA's comments on a builder post (et_pb_add_non_builder_comment_class) are not ported yet.");
	}
	return content;
}, 1500, THEME);
