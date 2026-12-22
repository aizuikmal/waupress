// ← wp-content/themes/Divi/core/functions.php: Elegant Themes' shared core (the common front-end script, the stylesheet
// and Google Fonts switches).
import { admin_url, type WP } from '../../../../wp-settings';
import { WP_VERSION } from '../../../../wp-admin/admin-header';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../wp-includes/class-wp-scripts';
import { get_option } from '../../../../wp-includes/option';
import { add_action } from '../../../../wp-includes/plugin';
import { et_get_option } from '../epanel/custom_functions';
import { THEME } from '../theme';

export const ET_CORE_VERSION = '4.27.6';

// ET_CORE_URL: the core's folder in the theme.
export const ET_CORE_URL = (wp: WP) => `${wp.siteurl}/wp-content/themes/Divi/core/`;

// @ports wp-content/themes/Divi/core/functions.php et_core_register_common_assets 4.27.6
function et_core_register_common_assets(wp: WP) {
	wp_register_script(wp, 'et-core-common', `${ET_CORE_URL(wp)}admin/js/common.js`, ['jquery'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-common');
}
add_action('wp_enqueue_scripts', 'et_core_register_common_assets', et_core_register_common_assets, 15, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_core_register_admin_assets 4.27.6 (each call localizes etCore
// again: the Support Center calls it a second time)
export function et_core_register_admin_assets(wp: WP) {
	wp_register_style(wp, 'et-core-admin', `${ET_CORE_URL(wp)}admin/css/core.css`, [], ET_CORE_VERSION);
	wp_register_script(wp, 'et-core-admin', `${ET_CORE_URL(wp)}admin/js/core.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form'], ET_CORE_VERSION, true);
	wp_localize_script(wp, 'et-core-admin', 'etCore', { ajaxurl: admin_url(wp, 'admin-ajax.php'), wp_version: WP_VERSION, text: { modalTempContentCheck: 'Got it, thanks!' } });
	et_core_register_common_assets(wp);
}
add_action('admin_enqueue_scripts', 'et_core_register_admin_assets', et_core_register_admin_assets, 10, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_core_is_inline_stylesheet_enabled 4.27.6 (Divi, not the builder plugin)
export const et_core_is_inline_stylesheet_enabled = async (wp: WP) => (await et_get_option(wp, 'divi_inline_stylesheet', 'on')) === 'on';

// @ports wp-content/themes/Divi/core/functions.php et_core_use_google_fonts 4.27.6
export async function et_core_use_google_fonts(wp: WP): Promise<boolean> {
	const settings = await get_option(wp, 'et_google_api_settings', false);
	const v = settings && typeof settings === 'object' && !Array.isArray(settings) ? (settings as Record<string, unknown>).use_google_fonts ?? 'on' : 'on';
	return v === 'on';
}

// @ports wp-content/themes/Divi/core/functions.php et_core_get_main_fonts 4.27.6 (in wp-admin: Google's Open Sans)
export const et_core_get_main_fonts = (wp: WP) =>
	`${wp.url.protocol === 'https:' ? 'https' : 'http'}://fonts.googleapis.com/css?family=Open+Sans:300italic,400italic,600italic,700italic,800italic,400,300,600,700,800&subset=latin,latin-ext`;

// @ports wp-content/themes/Divi/core/functions.php et_core_load_main_fonts 4.27.6
export function et_core_load_main_fonts(wp: WP) {
	wp_register_style(wp, 'et-core-main-fonts', et_core_get_main_fonts(wp), [], null);
	wp_enqueue_style(wp, 'et-core-main-fonts');
}
