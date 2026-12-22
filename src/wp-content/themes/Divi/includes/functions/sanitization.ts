// ← wp-content/themes/Divi/includes/functions/sanitization.php and choices.php: the sanitize callbacks of Divi's Customizer
// settings (et_divi[…]), checked against the choices each control offers.
import type { PhpValue } from '../../../../../php';
import { php_floatval, php_intval, register_sanitize_callback } from '../../../../../wp-includes/class-wp-customize-manager';
import { et_builder_get_custom_fonts, et_builder_get_font_weight_list, et_builder_get_google_fonts, et_builder_get_websafe_fonts } from '../builder/core';
import { et_core_use_google_fonts, ksort } from '../../core/functions';
import type { WP } from '../../../../../wp-settings';

// The choices' keys (choices.php; their labels are the controls').
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_font_style_choices 4.27.6
const FONT_STYLE = ['bold', 'italic', 'uppercase', 'underline'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_global_font_style_choices 4.27.6
const GLOBAL_FONT_STYLE = ['italic', 'uppercase', 'underline'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_color_scheme_choices 4.27.6
const COLOR_SCHEME = ['none', 'green', 'orange', 'pink', 'red'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_header_style_choices 4.27.6
const HEADER_STYLE = ['left', 'centered', 'split', 'slide', 'fullscreen'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_dropdown_animation_choices 4.27.6
const DROPDOWN_ANIMATION = ['fade', 'expand', 'slide', 'flip'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_footer_column_choices 4.27.6
const FOOTER_COLUMN = ['4', '3', '2', '1', '_1_4__3_4', '_3_4__1_4', '_1_3__2_3', '_2_3__1_3', '_1_4__1_2', '_1_2__1_4', '_1_5__3_5', '_3_5__1_5', '5',
	'_3_5__2_5', '_2_5__3_5', '6', '_1_2__1_6', '_1_6__1_2', '_1_4_1_2_1_4', '_1_5_3_5_1_5'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_yes_no_choices 4.27.6
const YES_NO = ['yes', 'no'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_left_right_choices 4.27.6
const LEFT_RIGHT = ['right', 'left'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_background_repeat_choices 4.27.6
const BACKGROUND_REPEAT = ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'];
// @ports wp-content/themes/Divi/includes/functions/choices.php et_divi_background_attachment_choices 4.27.6
const BACKGROUND_ATTACHMENT = ['scroll', 'fixed'];

// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_key_based_option 4.27.6 (isset( $options[ $choosen ] ))
const et_sanitize_key_based_option = (choosen: PhpValue, options: string[], fallback: PhpValue = false): PhpValue =>
	(choosen !== null && typeof choosen !== 'object' && options.includes(typeof choosen === 'boolean' ? (choosen ? '1' : '') : String(choosen)) ? choosen : fallback);

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_fonts 4.27.6 (websafe fonts first)
async function et_builder_get_fonts(wp: WP) {
	if (!(await et_core_use_google_fonts(wp))) return et_builder_get_websafe_fonts();
	return ksort({ ...et_builder_get_websafe_fonts(), ...(await et_builder_get_google_fonts(wp)) });
}

// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_float_number 4.27.6
register_sanitize_callback('et_sanitize_float_number', (_wp, v) => php_floatval(v));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_int_number 4.27.6
register_sanitize_callback('et_sanitize_int_number', (_wp, v) => php_intval(v));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_font_style 4.27.6 (array_intersect: the allowed
// styles' order)
register_sanitize_callback('et_sanitize_font_style', (_wp, v) => {
	const styles = String(v ?? '').split('|');
	return FONT_STYLE.filter(s => styles.includes(s)).join('|');
});
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_font_choices 4.27.6
register_sanitize_callback('et_sanitize_font_choices', async (wp, v) => {
	const user_fonts = await et_builder_get_custom_fonts(wp);
	const all = [...Object.keys(user_fonts && typeof user_fonts === 'object' ? user_fonts : {}), ...Object.keys(await et_builder_get_fonts(wp))];
	return et_sanitize_key_based_option(v, all);
});
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_color_scheme 4.27.6
register_sanitize_callback('et_sanitize_color_scheme', (_wp, v) => et_sanitize_key_based_option(v, COLOR_SCHEME));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_header_style 4.27.6
register_sanitize_callback('et_sanitize_header_style', (_wp, v) => et_sanitize_key_based_option(v, HEADER_STYLE));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_dropdown_animation 4.27.6
register_sanitize_callback('et_sanitize_dropdown_animation', (_wp, v) => et_sanitize_key_based_option(v, DROPDOWN_ANIMATION));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_footer_column 4.27.6
register_sanitize_callback('et_sanitize_footer_column', (_wp, v) => et_sanitize_key_based_option(v, FOOTER_COLUMN));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_yes_no 4.27.6
register_sanitize_callback('et_sanitize_yes_no', (_wp, v) => et_sanitize_key_based_option(v, YES_NO));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_left_right 4.27.6
register_sanitize_callback('et_sanitize_left_right', (_wp, v) => et_sanitize_key_based_option(v, LEFT_RIGHT));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_background_repeat 4.27.6
register_sanitize_callback('et_sanitize_background_repeat', (_wp, v) => et_sanitize_key_based_option(v, BACKGROUND_REPEAT, 'repeat'));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_background_attachment 4.27.6
register_sanitize_callback('et_sanitize_background_attachment', (_wp, v) => et_sanitize_key_based_option(v, BACKGROUND_ATTACHMENT, 'scroll'));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_global_font_weight 4.27.6
register_sanitize_callback('et_sanitize_global_font_weight', (_wp, v) => et_sanitize_key_based_option(v, Object.keys(et_builder_get_font_weight_list())));
// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_divi_global_font_style 4.27.6
register_sanitize_callback('et_divi_global_font_style', (_wp, v) => et_sanitize_key_based_option(v, GLOBAL_FONT_STYLE));

// @ports wp-content/themes/Divi/includes/functions/sanitization.php et_sanitize_alpha_color 4.27.6 (sscanf's %d and %f: a number
// read from the start, 0 when there is none)
register_sanitize_callback('et_sanitize_alpha_color', (_wp, v) => {
	const color = String(v ?? '').replaceAll(' ', '');
	if (/^#([A-Fa-f0-9]{3}){1,2}$/.test(color)) return color;
	const scan = (s: string, n: number, float_last: boolean) => {
		const parts = s.split(',');
		if (parts.length < n) return null; // sscanf stops: the variables it did not reach stay null
		return parts.slice(0, n).map((p, i) => (float_last && i === n - 1 ? php_floatval(p) : php_intval(p)));
	};
	const ok = (x: number) => x >= 0 && x <= 255;
	if (color.startsWith('rgb(')) {
		const c = scan(color.slice(4), 3, false);
		if (c && c.every(ok)) return `rgb(${c[0]},${c[1]},${c[2]})`;
	} else if (color.startsWith('rgba(')) {
		const c = scan(color.slice(5), 4, true);
		if (c && c.slice(0, 3).every(ok) && c[3] >= 0 && c[3] <= 1) return `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`;
	} else if (color.startsWith('gcid-')) return color;
	return false;
});
