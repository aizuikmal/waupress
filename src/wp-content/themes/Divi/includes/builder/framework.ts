// ← wp-content/themes/Divi/includes/builder/framework.php: the data the builder's front-end script reads, localized on
// Divi's combined script (wp_enqueue_scripts 11).
import { is_admin, type WP } from '../../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { esc_url } from '../../../../../wp-includes/formatting';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { add_action, add_filter, apply_filters, hook_group_off } from '../../../../../wp-includes/plugin';
import { et_builder_email_maybe_migrate_accounts, et_builder_framework_returns_early, et_builder_maybe_enable_inline_styles, et_builder_post_is_of_custom_post_type, et_builder_should_load_framework, et_pb_is_pagebuilder_used } from './core';
import { ET_CORE_UPDATED } from '../../core/functions';
import { get_post_meta } from '../../../../../wp-includes/post';
import { get_option } from '../../../../../wp-includes/option';
import { add_query_arg, wp_json_encode } from '../../../../../wp-includes/functions';
import { modules_js_data } from './class-et-builder-element';
import { et_core_is_fb_enabled } from './frontend-builder/init';
import { et_get_option, php_empty } from '../../epanel/custom_functions';
import { BUILDER_FRAMEWORK, THEME } from '../../theme';
// What framework.php loads, in its order (their callbacks run after functions.php's at the same priority).
import './core';
import './functions';
import './feature/dynamic-assets/class-dynamic-assets';
import './feature/JQueryBody';
import './module/field/BoxShadow';
import './feature/BlockEditorIntegration';
import './feature/Library';
import './feature/post-content';
import '../../core/components/Portability';
import '../../core/components/PageResource'; // core's components (loaded by Divi's core in PHP)

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_is_critical_enabled 4.27.6
export const et_builder_is_critical_enabled = async (wp: WP) => apply_filters(wp, 'et_pb_critical_css_enabled', (await et_get_option(wp, 'divi_critical_css', 'on')) === 'on');

export const COMBINED_SCRIPT_HANDLE = 'divi-custom-script'; // et_get_combined_script_handle()
const ET_BUILDER_CSS_CONTAINER_PREFIX = '#et-boc';
const ET_BUILDER_CSS_LAYOUT_PREFIX = `${ET_BUILDER_CSS_CONTAINER_PREFIX} .et-l`;
const builder_uri = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/includes/builder`;

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_global_functions_script 4.27.6 (the public
// site, builder type "fe", or the Visual Builder, "vb"; scrolled in the app)
add_action('wp_enqueue_scripts', 'et_builder_load_global_functions_script', async (wp: WP) => {
	// (imported here: frontend-builder/ loads after this file, so a static import would move other modules' callbacks)
	const { ET_FB_ENABLED, et_builder_bfb_enabled, et_builder_tb_enabled } = await import('./frontend-builder/init');
	// @ports wp-content/themes/Divi/includes/builder/feature/window.php et_builder_get_current_builder_type 4.27.6 (no Layout Block
	// previews)
	const bfb = await et_builder_bfb_enabled(wp);
	const builder_type = (await et_builder_tb_enabled(wp)) ? 'tb' : bfb ? 'bfb' : (await ET_FB_ENABLED(wp)) ? 'vb' : 'fe';
	// @ports wp-content/themes/Divi/includes/builder/feature/window.php et_builder_get_builder_scroll_locations 4.27.6 (fe, vb, bfb, tb)
	// @ports wp-content/themes/Divi/includes/builder/feature/window.php et_builder_get_onload_scroll_locations 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/feature/window.php et_builder_get_onload_scroll_location 4.27.6 (the Visual
	// Builder's view mode preference, its default from et_fb_app_preferences_settings(): the wireframe in the backend builder)
	const scroll_locations: Record<string, string> = builder_type === 'vb' ? { desktop: 'app', tablet: 'top', phone: 'top', zoom: 'top', wireframe: 'app' }
		: builder_type === 'bfb' || builder_type === 'tb' ? { desktop: 'top', tablet: 'top', phone: 'top', zoom: 'top', wireframe: 'top' } : { desktop: 'app', tablet: 'app', phone: 'app' };
	let onload_scroll_location = 'app';
	if (builder_type !== 'fe') {
		const view_mode_default = bfb ? 'wireframe' : 'desktop';
		const view_mode = String(await et_get_option(wp, 'et_fb_pref_view_mode', view_mode_default));
		onload_scroll_location = scroll_locations[view_mode] ?? 'app';
	}
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_builder_utils_params', {
		condition: { diviTheme: true, extraTheme: false },
		scrollLocations: ['app', 'top'],
		builderScrollLocations: scroll_locations,                                 // et_builder_get_onload_scroll_locations()
		onloadScrollLocation: onload_scroll_location,                             // et_builder_get_onload_scroll_location()
		builderType: builder_type,                                                // et_builder_get_current_builder_type()
	});
}, 11, THEME);

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_modules_styles 4.27.6 (no A/B tests, no
// custom post type archives; in the Visual Builder (not the Theme Builder's) the Maps API calls back ETBuilderInitGoogleMaps;
// jquery.visible loads in the Visual Builder; the modules wrapper on a custom post type's page)
// @ports wp-content/themes/Divi/includes/builder/framework.php et_pb_get_google_api_key 4.27.6
add_action('wp_enqueue_scripts', 'et_builder_load_modules_styles', async (wp: WP) => {
	const page_id: number | false = await apply_filters(wp, 'et_is_ab_testing_active_post_id', wp.globals.post?.ID ?? false); // get_the_ID(): false without a post
	const version = '4.27.6';
	wp_register_script(wp, 'salvattore', `${builder_uri(wp)}/feature/dynamic-assets/assets/js/salvattore.js`, [], version, true);
	// The Google Maps API script (et_pb_get_google_api_key(): the site's key, none by default); add_query_arg() leaves an empty
	// key's "=" out.
	const google_api_option = await get_option(wp, 'et_google_api_settings', false) as Record<string, unknown> | false;
	const google_api_key = google_api_option && typeof google_api_option === 'object' ? String(google_api_option.api_key ?? '') : '';
	// (imported here: see et_builder_load_global_functions_script)
	const { ET_FB_ENABLED, et_builder_bfb_enabled, et_builder_tb_enabled } = await import('./frontend-builder/init');
	const is_fb_enabled = await ET_FB_ENABLED(wp);
	const google_maps_api_url_args: Record<string, string | number> = { v: 3, key: google_api_key };
	// (not in the Theme Builder's or the backend builder's frame)
	if (is_fb_enabled && !(await et_builder_tb_enabled(wp)) && !(await et_builder_bfb_enabled(wp))) google_maps_api_url_args.callback = 'ETBuilderInitGoogleMaps';
	const google_maps_api_url = add_query_arg(google_maps_api_url_args, `${wp.url.protocol === 'https:' ? 'https' : 'http'}://maps.googleapis.com/maps/api/js`).replace(/=(&|$)/g, '$1');
	wp_register_script(wp, 'google-maps-api', google_maps_api_url, [], version, true);
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_frontend_scripts', { builderCssContainerPrefix: ET_BUILDER_CSS_CONTAINER_PREFIX, builderCssLayoutPrefix: ET_BUILDER_CSS_LAYOUT_PREFIX });
	// Load modules wrapper on CPT (get_the_ID(): the first post of an archive page).
	if (wp.globals.post && await et_builder_post_is_of_custom_post_type(wp, wp.globals.post.ID)) {
		wp_register_script(wp, 'et-builder-cpt-modules-wrapper', `${builder_uri(wp)}/scripts/cpt-modules-wrapper.js`, ['jquery'], version, true);
		wp_enqueue_script(wp, 'et-builder-cpt-modules-wrapper');
		wp_localize_script(wp, 'et-builder-cpt-modules-wrapper', 'et_modules_wrapper', { builderCssContainerPrefix: ET_BUILDER_CSS_CONTAINER_PREFIX, builderCssLayoutPrefix: ET_BUILDER_CSS_LAYOUT_PREFIX });
	}
	// jquery.visible: A/B tests (not ported) or the Visual Builder.
	if (is_fb_enabled) {
		wp_register_script(wp, 'et-jquery-visible-viewport', `${builder_uri(wp)}/scripts/ext/jquery.visible.min.js`, ['jquery', COMBINED_SCRIPT_HANDLE], version, true);
		wp_enqueue_script(wp, 'et-jquery-visible-viewport');
	}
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
		// (ET_FB_ASSETS_URI: frontend-builder/init.php loads on the wp action, which a REST request never reaches)
		tinymce_uri: wp.globals.rest_page ? '' : `${builder_uri(wp)}/frontend-builder/assets/vendors`,
		accent_color: await apply_filters(wp, 'et_builder_accent_color', await et_get_option(wp, 'accent_color', '#7EBEC5')),
		waypoints_options: await apply_filters(wp, 'et_builder_waypoints_options', []),
	});
	// Only load this during builder preview screen session (its origin: the home URL's scheme, host and port; the theme's
	// style.css is enqueued already: et_builder_has_theme_style_enqueued())
	const { is_et_pb_preview } = await import('./core');
	if (is_et_pb_preview(wp)) {
		const home = new URL(wp.siteurl);
		const preview_origin = `${home.protocol}//${home.host}`;
		wp_register_style(wp, 'et-builder-preview-style', `${builder_uri(wp)}/styles/preview.css`, [], version); // wp_enqueue_style( handle, src, … )
		wp_enqueue_style(wp, 'et-builder-preview-style');
		wp_register_script(wp, 'et-builder-preview-script', `${builder_uri(wp)}/frontend-builder/build/frontend-builder-preview.js`, ['jquery'], version, true);
		wp_enqueue_script(wp, 'et-builder-preview-script');
		wp_localize_script(wp, 'et-builder-preview-script', 'et_preview_params', {
			preview_origin: esc_url(preview_origin),
			alert_origin_not_matched: `Unauthorized access. Preview cannot be accessed outside ${esc_url(wp.siteurl)}.`,
		});
	}
}, 11, THEME);

// @ports wp-content/themes/Divi/includes/builder/framework.php et_pb_content_main_query 4.27.6 (the_content and et_builder_render_layout)
// On the main query of a builder post, or while a Theme Builder layout renders (also a builder post), Divi marks the comments
// printed outside the builder (comment_class, et_pb_add_non_builder_comment_class); when a Comments module is in the post's content
// it hides the post's own on the front end: not ported yet. In the_content a list of posts prints none.
async function et_pb_content_main_query(wp: WP, content: string): Promise<string> {
	const q = wp.globals.wp_query;
	const post = wp.globals.post;
	const { is_theme_builder_layout } = await import('./class-et-builder-element'); // (loaded late: this module loads early)
	const main = is_theme_builder_layout(wp) || (!!q?.is_singular && !q.is_page && !!wp.globals.in_the_loop);
	if (main && post && await et_pb_is_pagebuilder_used(wp, post.ID)) {
		non_builder_comments.add(wp);
		// (on the front end only: not in the Visual Builder)
		const main_post = q?.posts[0];
		const { ET_FB_ENABLED } = await import('./frontend-builder/init');
		if (q?.is_singular && main_post?.post_content.includes('[et_pb_comments') && !(await ET_FB_ENABLED(wp))) throw new Error("BINA's Comments module hiding the post's own comments is not ported yet.");
	}
	return content;
}
add_filter('the_content', 'et_pb_content_main_query', et_pb_content_main_query, 1500, THEME);
add_filter('et_builder_render_layout', 'et_pb_content_main_query', et_pb_content_main_query, 1500, THEME);
// @ports wp-content/themes/Divi/includes/builder/framework.php et_pb_add_non_builder_comment_class 4.27.6 (added for the rest of the
// request by et_pb_content_main_query)
const non_builder_comments = new WeakSet<WP>();
add_filter('comment_class', 'et_pb_add_non_builder_comment_class', (wp: WP, classes: string[]) => (non_builder_comments.has(wp) ? [...classes, 'et-pb-non-builder-comment'] : classes), 10, THEME);

// ---- The builder's one-time migrations (they write et_divi) ----
// The global presets' classes are loaded with dynamic imports when they run: they add no hooks.

// @ports wp-content/themes/Divi/et-pagebuilder/et-pagebuilder.php et_setup_builder 4.27.6 (init 0, et_setup_builder_based_on_priority
// outside WP-CLI. What loading framework.php does that writes: core.php's custom CSS safety check, then Settings.php and
// History.php, whose classes are made as they load, and migrate their storage; then its last line, et_builder_load_framework():
// whether the builder's modules load, core.ts)
add_action('init', 'et_setup_builder', async (wp: WP) => {
	// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_maybe_enable_inline_styles 4.27.6 (the file-level call)
	if (ET_CORE_UPDATED(wp) && php_empty(await et_get_option(wp, 'static_css_custom_css_safety_check_done', false))) await et_builder_maybe_enable_inline_styles(wp);
	const { migrate_presets_storage } = await import('./feature/global-presets/Settings');
	await migrate_presets_storage(wp);
	const { presets_history_instance } = await import('./feature/global-presets/History');
	await presets_history_instance(wp);
	// framework.php's ajax block: on an admin-ajax request for none of the builder's actions it returns before its last line,
	// so neither et_builder_load_framework()'s files (their hooks: BUILDER_FRAMEWORK) nor the builder's modules load.
	const returns_early = await et_builder_framework_returns_early(wp);
	if (returns_early) hook_group_off(wp, BUILDER_FRAMEWORK);
	wp.globals.et_builder_framework_loaded = !returns_early && await et_builder_should_load_framework(wp);
}, 0, THEME);

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_add_main_elements 4.27.6 (what writes: the modules load
// with all their data while Custom Defaults are not migrated (et_builder_framework_loaded's et_builder_should_load_all_module_data),
// so the Email Optin module's get_lists migrates email accounts; then et_builder_ready: the Custom Defaults history (99), the
// Custom Defaults (100); apply_attribute_migrations (101) changes the presets in memory only)
async function et_builder_add_main_elements(wp: WP) {
	const settings = await import('./feature/global-presets/Settings');
	if (!(await settings.are_custom_defaults_migrated(wp))) await et_builder_email_maybe_migrate_accounts(wp);
	const { migrate_custom_defaults_history } = await import('./feature/global-presets/History');
	await migrate_custom_defaults_history(wp);
	await settings.migrate_custom_defaults(wp);
}

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_load_framework 4.27.6 (et_builder_init_global_settings at 9
// and et_builder_add_main_elements at 10 on et_builder_modules_load_hook: wp_loaded in wp-admin, wp on the public site; added only
// where the framework loads)
// @ports wp-content/themes/Divi/includes/builder/class-et-global-settings.php et_builder_init_global_settings 4.27.6
for (const [hook, admin] of [['wp_loaded', true], ['wp', false]] as const) {
	const loads = async (wp: WP) => is_admin(wp) === admin && await et_builder_should_load_framework(wp) && !(await et_builder_framework_returns_early(wp));
	add_action(hook, 'et_builder_init_global_settings', async (wp: WP) => {
		if (!(await loads(wp))) return;
		const { et_builder_init_global_settings } = await import('./feature/global-presets/Settings');
		await et_builder_init_global_settings(wp);
	}, 9, THEME);
	add_action(hook, 'et_builder_add_main_elements', async (wp: WP) => { if (await loads(wp)) await et_builder_add_main_elements(wp); }, 10, THEME);
}

// @ports wp-content/themes/Divi/includes/builder/framework.php et_builder_get_modules_js_data 4.27.6
// (added where framework.php adds it: after the dynamic assets' callbacks (class-dynamic-assets.php, required before), when
// functions.ts calls et_builder_get_modules_js_data_hook())
export const et_builder_get_modules_js_data_hook = () => add_action('wp_footer', 'et_builder_get_modules_js_data', async (wp: WP) => {
	if (await et_core_is_fb_enabled(wp)) return '';
	const { animation, link_options } = modules_js_data(wp);
	if (!animation.length && !link_options.length) return '';
	// (the template's PHP tags eat the line breaks after them)
	return `\t<script type="text/javascript">\n\t\t${animation.length ? `\t\tvar et_animation_data = ${wp_json_encode(animation)};\n\t\t\t` : ''}${link_options.length ? `\t\tvar et_link_options_data = ${wp_json_encode(link_options)};\n\t\t` : ''}\t</script>\n\t`;
}, 10, THEME);
