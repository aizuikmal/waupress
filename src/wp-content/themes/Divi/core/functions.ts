// ← wp-content/themes/Divi/core/functions.php: Elegant Themes' shared core (the common front-end script, the stylesheet
// and Google Fonts switches).
import type { WP } from '../../../../wp-settings';
import { wp_enqueue_script, wp_register_script } from '../../../../wp-includes/class-wp-scripts';
import { get_option } from '../../../../wp-includes/option';
import { add_action } from '../../../../wp-includes/plugin';
import { et_get_option } from '../epanel/custom_functions';
import { THEME } from '../theme';

export const ET_CORE_VERSION = '4.27.6';

// @ports wp-content/themes/Divi/core/functions.php et_core_register_common_assets 4.27.6
add_action('wp_enqueue_scripts', 'et_core_register_common_assets', (wp: WP) => {
	wp_register_script(wp, 'et-core-common', `${wp.siteurl}/wp-content/themes/Divi/core/admin/js/common.js`, ['jquery'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-common');
}, 15, THEME);

// @ports wp-content/themes/Divi/core/functions.php et_core_is_inline_stylesheet_enabled 4.27.6 (Divi, not the builder plugin)
export const et_core_is_inline_stylesheet_enabled = async (wp: WP) => (await et_get_option(wp, 'divi_inline_stylesheet', 'on')) === 'on';

// @ports wp-content/themes/Divi/core/functions.php et_core_use_google_fonts 4.27.6
export async function et_core_use_google_fonts(wp: WP): Promise<boolean> {
	const settings = await get_option(wp, 'et_google_api_settings', false);
	const v = settings && typeof settings === 'object' && !Array.isArray(settings) ? (settings as Record<string, unknown>).use_google_fonts ?? 'on' : 'on';
	return v === 'on';
}
