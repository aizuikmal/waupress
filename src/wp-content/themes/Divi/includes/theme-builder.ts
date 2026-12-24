// ← wp-content/themes/Divi/includes/theme-builder.php: Divi's wrappers around the Theme Builder's layouts on the site (its
// theme-*.php partials, theme-before-wrappers.ts). No hooks when the module loads: functions.ts calls
// et_divi_theme_builder_hooks() where functions.php requires this file.
import type { WP } from '../../../../wp-settings';
import { add_action } from '../../../../wp-includes/plugin';
import { get_template_part } from '../..';
import { THEME } from '../theme';

// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_before_page_wrappers 4.27.6
// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_before_header 4.27.6
// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_after_header 4.27.6
// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_before_body 4.27.6
// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_after_body 4.27.6
// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_after_footer 4.27.6
// @ports wp-content/themes/Divi/includes/theme-builder.php et_divi_filter_theme_builder_template_after_page_wrappers 4.27.6
export function et_divi_theme_builder_hooks() {
	add_action('et_theme_builder_template_before_page_wrappers', 'et_divi_filter_theme_builder_template_before_page_wrappers', (wp: WP) => get_template_part(wp, 'theme-before-wrappers'), 10, THEME);
	add_action('et_theme_builder_template_before_header', 'et_divi_filter_theme_builder_template_before_header', (wp: WP, layout_id: number, layout_enabled: boolean) =>
		(layout_id === 0 && layout_enabled ? get_template_part(wp, 'theme-header') : ''), 10, THEME);
	add_action('et_theme_builder_template_after_header', 'et_divi_filter_theme_builder_template_after_header', (wp: WP) => get_template_part(wp, 'theme-after-header'), 10, THEME);
	add_action('et_theme_builder_template_before_body', 'et_divi_filter_theme_builder_template_before_body', () => '\n    <div id="main-content">\n    ', 10, THEME);
	add_action('et_theme_builder_template_after_body', 'et_divi_filter_theme_builder_template_after_body', () => '\n    </div>\n    ', 10, THEME);
	add_action('et_theme_builder_template_after_footer', 'et_divi_filter_theme_builder_template_after_footer', async (wp: WP, layout_id: number, layout_enabled: boolean) =>
		(layout_id === 0 && layout_enabled ? await get_template_part(wp, 'theme-footer') : '') + await get_template_part(wp, 'theme-after-footer'), 10, THEME);
	add_action('et_theme_builder_template_after_page_wrappers', 'et_divi_filter_theme_builder_template_after_page_wrappers', (wp: WP) => get_template_part(wp, 'theme-after-wrappers'), 10, THEME);
}
